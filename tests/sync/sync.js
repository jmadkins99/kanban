// Cloud sync against the Firebase emulators (run via sync.sh). Two browsers
// sign in as the owner's account (the uid firestore.rules allows):
// - the first one's local board goes up to an empty cloud;
// - the second one gets it (as a new revision, so Undo still has its own),
//   and its local History days get imported;
// - board and History changes then show up live on the other browser, the
//   board with the day it last changed, which Auto-submit files it under;
// - a save made on an older board than the cloud's loses, even when it's the
//   later one (a push still batched), but one made on a board with the
//   cloud's content goes up, even after a refusal;
// - a Card editor save made while the cloud's board waited for the edit is
//   applied on top of it, even when the cloud refuses the edit's own write
//   late, and wins over the other device's change to the
//   same Card, unless that device deleted the Card;
// - a board save from a device that hasn't seen the cloud's current board
//   (offline, or queued offline and sent on a later open) is refused, and
//   that device takes the cloud's board;
// - a board with this device's content sorted another way (from a tab on
//   an older version) isn't redrawn or sent back, so the two don't trade
//   sorts without end, and after every scenario the cloud board stops
//   changing;
// - Auto-submit only creates a History day: a device offline across midnight
//   doesn't overwrite the day another device filed, and takes the cloud's;
// - the rules let only the owner in, and only to the documents the app uses.
//
// A shared setup (the sign-ins, the first upload, the History import) runs,
// then the scenarios in order. Each one starts from the demo board (see
// freshBoard), so none depends on what an earlier one left.
// `SYNC_ONLY=<text> bash sync.sh` runs the setup and only the scenarios
// whose name contains <text>; `SYNC_SHARD=i/3` only shard i's scenarios (both
// together: those in shard i whose name contains <text>). `SYNC_LIST=1` just
// prints "shard: name" lines for the selection, with no emulator (check-sync-shards.sh
// calls it, through lint.sh, to check the shards together run each scenario once).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { pinnedSdkFallbacks, openApp, token, moveCard, editCard, clickAway, fakeClock, setClock, wake } = require('../lib');

const OWNER = /userId == '([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '../../firebase/firestore.rules'), 'utf8'))[1];
const DEMO = require('../fixtures/demo-board.json');

const devOptIn = () => localStorage.setItem('nullboard.firebaseDev', 'true');
const traceOptIn = () => localStorage.setItem('nullboard.syncTrace', 'true');

// Each page's [sync] lines (js/sync.js's trace and warnings) go to stdout,
// which sync.sh shows when the suite fails, and are kept for the checks below.
function syncLines(app, name) {
    const lines = [];
    app.page.on('console', (m) => {
        if (! m.text().startsWith('[sync]')) return;
        lines.push(m.text());
        console.log(name + ' ' + m.text());
    });
    return lines;
}

const ready = (page) => page.evaluate(() => cloudSync.ready);

async function signIn(app, uid) {
    await app.page.evaluate((t) => firebase.auth().signInWithCustomToken(t), token(uid));
    await app.reload();
    assert.strictEqual(await ready(app.page), 'signed-in');
}

// Cards are saved as `notes`, Nullboard's name, so old boards, History days and export files load without a migration.
const firstCard = (page) => page.evaluate(() => NB.board.lists[0].notes[0].text);

async function editFirstCard(page, text) {
    await page.evaluate((text) => { setText($('.wrap .board .card .text').first(), text); saveBoard(); }, text);
}

const waitFor = (page, fn, arg) => page.waitForFunction(fn, { timeout: 20000, polling: 200 }, arg);

const cloudBoard = (page) => page.evaluate(() => firebase.firestore()
    .doc('users/' + firebase.auth().currentUser.uid + '/kanban/board').get({ source: 'server' })
    .then((s) => (s.exists ? s.data() : null)));

const deniedRead = (page, path) => page.evaluate((path) => firebase.firestore().doc(path).get({ source: 'server' })
    .then(() => 'allowed', (e) => e.code), path);

const deniedWrite = (page, path) => page.evaluate((path) => firebase.firestore().doc(path).set({ x: 1 })
    .then(() => 'allowed', (e) => e.code), path);

const holdsText = (lists, t) => lists.some((l) => l.notes.some((n) => n.text == t));
const holdsAll = (lists, ...ts) => ts.every((t) => holdsText(lists, t));
const has = (lists, i, t) => lists[i].notes.some((n) => n.text == t);
const boardOf = (page) => page.evaluate(() => NB.board.lists);

// A board's content, as sync.js compares boards.
const content = (board) => JSON.stringify([board.day, board.lists.map((l) => [l.title, l.notes.map((n) =>
    Object.keys(n).sort().filter((k) => k != 'raw' && k != 'min' && n[k] != null).map((k) => [k, n[k]]))])]);
const contentOf = async (page) => content(await page.evaluate(() => ({ day: NB.board.day, lists: NB.board.lists })));

// The two browsers and what they log, set by setup.
let a, b, aTrace, bTrace, oldDay;
const dayRefusalsOnB = [];
const boardRefusalsOnA = [];

async function setup() {
    oldDay = (() => {
        const d = new Date(); d.setDate(d.getDate() - 20);
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    })();

    console.log('setup: opening A');
    a = await openApp([fakeClock(), devOptIn, traceOptIn]);
    console.log('setup: opening B');
    b = await openApp([fakeClock(), traceOptIn, new Function(`
        localStorage.setItem('nullboard.firebaseDev', 'true');
        if (! localStorage.getItem('nullboard.history'))
            localStorage.setItem('nullboard.history', JSON.stringify([{ day: '${oldDay}', title: 'Old', submittedAt: '${oldDay}T12:00:00.000Z',
                lists: [{ title: 'Done', notes: [{ text: 'from B', raw: false, min: false }] }] }]));`)]);
    aTrace = syncLines(a, 'A');
    bTrace = syncLines(b, 'B');
    b.page.on('console', (m) => { if (m.text().includes('day write refused')) dayRefusalsOnB.push(m.text()); });
    a.page.on('console', (m) => { if (m.text().includes('board write refused')) boardRefusalsOnA.push(m.text()); });

    // Signed out: the app stays local and offers sign-in.
    assert.strictEqual(await ready(a.page), 'signed-out');
    assert.ok(await a.page.evaluate(() => $('.config .sync-in').css('display') != 'none'), 'menu offers sign-in');
    assert.ok(await a.page.evaluate(() => $('.config .sync-out').css('display') == 'none'));

    // A's local edit goes up to the empty cloud on first sign-in.
    console.log('setup: signing in A');
    await editFirstCard(a.page, 'from A before sign-in');
    await signIn(a, OWNER);
    assert.ok(await a.page.evaluate(() => $('.config .sync-out').css('display') != 'none'), 'menu offers sign-out');
    assert.strictEqual(await a.page.evaluate(() => $('.firebase-emulator-warning').filter(':visible').length), 0, 'no emulator banner over the XP bar');
    console.log('setup: first upload');
    for (let i = 0; i < 50 && ((await cloudBoard(a.page)) || { lists: [] }).lists[0]?.notes[0]?.text != 'from A before sign-in'; i++)
        await new Promise((r) => setTimeout(r, 200));
    assert.strictEqual((await cloudBoard(a.page)).lists[0].notes[0].text, 'from A before sign-in', 'local board uploaded');

    // B signs in to the same account: gets A's board as a new revision,
    // and its own History day goes up.
    console.log('setup: signing in B');
    const bBefore = await firstCard(b.page);
    await signIn(b, OWNER);
    await waitFor(b.page, () => NB.board.lists[0].notes[0].text == 'from A before sign-in').catch(async (e) => {
        const diag = await b.page.evaluate(async () => {
            const s = await firebase.firestore().doc('users/' + firebase.auth().currentUser.uid + '/kanban/board').get({ source: 'server' });
            return { uid: firebase.auth().currentUser.uid, cloud: s.exists ? s.data().lists[0].notes[0].text : null, local: NB.board.lists[0].notes[0].text, editing: $('.wrap .board .editing').length };
        });
        const aUid = await a.page.evaluate(() => firebase.auth().currentUser.uid);
        throw new Error("B never got A's board: " + JSON.stringify({ aUid, ...diag }) + ' ' + e.message);
    });
    console.log('setup: History import');
    const undoTo = await b.page.evaluate(() => {
        const hist = NB.storage.getBoardIndex().get(NB.board.id).history; // newest first
        return NB.storage.loadBoard(NB.board.id, hist[1]).lists[0].notes[0].text;
    });
    assert.strictEqual(undoTo, bBefore, 'the cloud board landed as a new revision, so Undo has B\'s own');
    await waitFor(a.page, (day) => loadHistory().some((e) => e.day == day), oldDay); // imported, and live on A
    assertSdkLocal();
}

function assertSdkLocal() {
    assert.deepStrictEqual(pinnedSdkFallbacks, [], 'the Firebase SDK came from the local copy, not the network');
}

// Waits, up to 20 s, until the page has seen the server's board.
async function seesServerBoard(app) {
    assert.strictEqual(await Promise.race([app.page.evaluate(() => cloudSync.boardFresh.then(() => 'fresh')),
        new Promise((r) => setTimeout(r, 20000, 'never'))]), 'fresh', "the server's board was seen");
}

// A scenario's starting board: A saves the demo board, its first Card's text
// `first` if given, and it's in the cloud and on B, with nothing still in
// flight. A page that just reloaded first takes the cloud's board, which
// would land over a save made before it.
async function freshBoard(first) {
    for (const app of [a, b]) await seesServerBoard(app);
    const lists = JSON.parse(JSON.stringify(DEMO.lists));
    if (first) lists[0].notes[0].text = first;
    await a.page.evaluate((lists) => { NB.board.lists = lists; showBoard(true); saveBoard(); }, lists);
    const want = await contentOf(a.page);
    for (let i = 0; ; i++) {
        const cloud = await cloudBoard(a.page);
        if (cloud && content(cloud) == want && await contentOf(b.page) == want) break;
        if (i == 100) throw new Error("the fresh board didn't reach the cloud and B");
        await new Promise((r) => setTimeout(r, 200));
    }
    await new Promise((r) => setTimeout(r, 500)); // A's own write comes back to A
}

// Checked after every scenario: the cloud board stops changing. Two devices
// that each redo the other's board (a sort, a default filled in) trade it
// without end (#90). One write still landing as the scenario ends is fine.
async function settled() {
    for (let i = 0; ; i++) {
        const rev = ((await cloudBoard(a.page)) || {}).rev;
        await new Promise((r) => setTimeout(r, 3000));
        if (((await cloudBoard(a.page)) || {}).rev === rev) return;
        if (i == 1) throw new Error('the cloud board keeps changing');
    }
}

// Run in this order, each from its own freshBoard; `rules` signs B out, so
// it goes last. Each has a shard number, 1 to SHARDS, chosen by its measured
// time so CI's shards finish close together; `SYNC_SHARD=i/SHARDS` runs shard
// i's scenarios. Rebalance by editing the numbers.
const SHARDS = 3;
const scenarios = [];
const scenario = (name, shard, fn) => {
    if (! Number.isInteger(shard) || shard < 1 || shard > SHARDS)
        throw new Error('scenario "' + name + '" needs a shard from 1 to ' + SHARDS + ', got ' + shard);
    scenarios.push({ name, shard, fn });
};

scenario('live board', 1, async () => {
    await freshBoard();
    // An edit on A shows up on B without a reload.
    await editFirstCard(a.page, 'live from A');
    await waitFor(b.page, () => NB.board.lists[0].notes[0].text == 'live from A');
    // ...with the day it last changed, so B's midnight Auto-submit files
    // it and clears Done even if A is closed by then.
    assert.strictEqual(await b.page.evaluate(() => NB.board.day), await a.page.evaluate(() => NB.board.day), 'B has the day A stamped the board with');
});

// Runs `onB`, a save on B, and waits until B's board has reached A, seen in
// A's trace by its new rev, while A's Card editor is still open.
async function saveOnBMidEdit(onB) {
    const was = (await cloudBoard(b.page)).rev;
    await b.page.evaluate(onB);
    for (let i = 0; ; i++) {
        const rev = (await cloudBoard(b.page)).rev;
        if (rev != was && aTrace.some((l) => l.includes('hasPendingWrites=false') && l.includes(' rev=' + rev + ' '))) break;
        if (i == 100) throw new Error("B's board didn't reach A mid-edit");
        await new Promise((r) => setTimeout(r, 200));
    }
    assert.strictEqual(await a.page.evaluate(() => $('.wrap .board .card.editing').length), 1, 'A is still editing');
}

// A types `text` into the Card editor opened by `open`, and B's save, made
// by `onB`, reaches A mid-edit: the board waits for the edit, so the Card
// isn't yanked from under the cursor. Then A clicks away to save.
async function typeWhileBSaves(open, text, onB) {
    await a.page.setViewport({ width: 1280, height: 1000 });
    await open();
    await a.page.keyboard.down('Control'); await a.page.keyboard.press('a'); await a.page.keyboard.up('Control');
    await a.page.keyboard.type(text);
    await saveOnBMidEdit(onB);
    await clickAway(a.page);
}

// Waits until `check(lists)` holds on A, in the cloud and on B.
async function everywhere(check, what) {
    for (let i = 0; ; i++) {
        const where = [await boardOf(a.page), (await cloudBoard(a.page)).lists, await boardOf(b.page)];
        if (where.every(check)) return;
        if (i == 100) throw new Error(what + ': not on ' + ['A', 'the cloud', 'B'].filter((w, j) => ! check(where[j])).join(', '));
        await new Promise((r) => setTimeout(r, 200));
    }
}

// A's trace from its last `card saved <text>`, three events long.
const traceFrom = (text) => a.page.evaluate((text) => {
    const evs = AutoTrace.read().map((e) => e.ev + (e.text ? ' ' + e.text : ''));
    return evs.slice(evs.lastIndexOf('card saved ' + text), evs.lastIndexOf('card saved ' + text) + 3);
}, text);

const SECOND = '.wrap .board .list:nth-child(1) .card:nth-child(2)';

scenario('edit in progress', 2, async () => {
    await freshBoard();
    // A's edit, saved once the cloud's board had waited for it, is applied on
    // top of B's board: A's Card and B's change to another Card end up on A,
    // in the cloud and on B (#231).
    await typeWhileBSaves(() => editCard(a.page, SECOND), 'typed on A',
        () => { setText($('.wrap .board .list').last().find('.card .text').last(), 'saved on B meanwhile'); saveBoard(); });
    await everywhere((lists) => has(lists, 0, 'typed on A') && holdsText(lists, 'saved on B meanwhile'), "A's and B's changes");
    // Undo on A steps back through both: first to A's edit alone, then to before it.
    assert.deepStrictEqual(await a.page.evaluate(() => {
        const hist = NB.storage.getBoardIndex().get(NB.board.id).history; // newest first
        const has = (rev, t) => NB.storage.loadBoard(NB.board.id, rev).lists.some((l) => l.notes.some((n) => n.text == t));
        return [1, 2].map((i) => [has(hist[i], 'typed on A'), has(hist[i], 'saved on B meanwhile')]);
    }), [[true, false], [false, false]], 'Undo on A steps back through both');
    // A's trace shows the edit saved, then merged as B's board landed.
    assert.deepStrictEqual(await traceFrom('typed on A'), ['card saved typed on A', 'edit merged', 'replaced'], "A's trace shows the merged edit");
});

scenario('new card in progress', 1, async () => {
    await freshBoard();
    // A Card added on A while B's board lands is kept, in the List it was added to.
    await typeWhileBSaves(async () => {
        await a.page.evaluate(() => $('.wrap .board .list').eq(1).find('.add-card').click());
        await a.page.waitForFunction(() => $('.wrap .board .card.editing').length == 1, { timeout: 20000 });
    }, 'new on A', () => { setText($('.wrap .board .list').last().find('.card .text').last(), 'saved on B meanwhile'); saveBoard(); });
    await everywhere((lists) => has(lists, 1, 'new on A') && holdsText(lists, 'saved on B meanwhile'), "A's new Card and B's change");
});

scenario('same card in progress', 3, async () => {
    await freshBoard();
    // When B changed the Card A was editing, A's edit, the later one, wins:
    // A's text with A's Priority, not B's.
    const was = await a.page.evaluate(() => NB.board.lists[0].notes[1].text);
    await typeWhileBSaves(() => editCard(a.page, SECOND), 'typed on A',
        () => { setPriority($('.wrap .board .list').first().find('.card').eq(1), 'critical'); saveBoard(); });
    await everywhere((lists) => lists[0].notes.some((n) => n.text == 'typed on A' && n.priority == 'low') &&
        ! holdsText(lists, was) && ! lists.some((l) => l.notes.some((n) => n.priority == 'critical')), "A's edit");
});

// Makes A's page hidden (a phone switching apps) or visible again.
const setHidden = (hidden) => a.page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

// A's page is hidden while the cloud's board waits for A's edit: the editor
// saves and its write, made on the older board, goes up at once, to be refused.
async function hideWhileBoardWaits() {
    await a.page.setViewport({ width: 1280, height: 1000 });
    await editCard(a.page, SECOND);
    await a.page.keyboard.down('Control'); await a.page.keyboard.press('a'); await a.page.keyboard.up('Control');
    await a.page.keyboard.type('typed on A');
    await saveOnBMidEdit(() => { setText($('.wrap .board .list').last().find('.card .text').last(), 'saved on B meanwhile'); saveBoard(); });
    await setHidden(true);
}

scenario('hidden in progress', 1, async () => {
    await freshBoard();
    // The refusal comes at once. The edit is still applied on top of B's
    // board as it lands.
    await hideWhileBoardWaits();
    await new Promise((r) => setTimeout(r, 1000));
    await setHidden(false);
    await everywhere((lists) => has(lists, 0, 'typed on A') && holdsText(lists, 'saved on B meanwhile'), "A's and B's changes");
});

scenario('hidden in progress, refused late', 3, async () => {
    // A's write requests can be held back, as a slow network can, so the
    // refusal comes once the waiting board's one-second retry has stopped.
    // Then only the refusal's handler can take that board.
    const hold = await a.page.evaluateOnNewDocument(() => {
        const fetch = window.fetch;
        window.heldWrites = 0;
        window.holdWrites = () => { window.writeGate = new Promise((r) => { window.releaseWrites = r; }); };
        window.fetch = function (req) {
            if (! window.writeGate || ! String(req && req.url || req).includes('/Write/channel')) return fetch.apply(this, arguments);
            window.heldWrites++;
            return window.writeGate.then(() => fetch.apply(this, arguments));
        };
    });
    await a.reload();
    await a.page.removeScriptToEvaluateOnNewDocument(hold.identifier);
    assert.strictEqual(await ready(a.page), 'signed-in');
    await freshBoard();

    const refusals = boardRefusalsOnA.length;
    await a.page.evaluate(() => window.holdWrites());
    await hideWhileBoardWaits();
    await new Promise((r) => setTimeout(r, 2500)); // more than two retries
    await setHidden(false);
    assert.ok(await a.page.evaluate(() => window.heldWrites) > 0, "A's write is held back");
    assert.strictEqual(boardRefusalsOnA.length, refusals, 'and not refused yet');
    const lists = await boardOf(a.page);
    assert.ok(has(lists, 0, 'typed on A') && ! holdsText(lists, 'saved on B meanwhile'), "the retry has stopped without taking B's board");

    await a.page.evaluate(() => { window.writeGate = null; window.releaseWrites(); });
    await everywhere((lists) => has(lists, 0, 'typed on A') && holdsText(lists, 'saved on B meanwhile'), "A's and B's changes");
    assert.strictEqual(boardRefusalsOnA.length, refusals + 1, "A's write was refused");
});

scenario('deleted card in progress', 2, async () => {
    await freshBoard();
    // An edit to a Card B deleted meanwhile can't be applied: B's board wins
    // everywhere, and A's trace shows the edit dropped.
    const was = await a.page.evaluate(() => NB.board.lists[0].notes[1].text);
    await typeWhileBSaves(() => editCard(a.page, SECOND), 'typed on A',
        () => { $('.wrap .board .list').first().find('.card').eq(1).remove(); saveBoard(); });
    await everywhere((lists) => ! holdsText(lists, was) && lists[0].notes.length == DEMO.lists[0].notes.length - 1, "B's delete");
    await new Promise((r) => setTimeout(r, 3000)); // A's push would have landed by now
    await everywhere((lists) => ! holdsText(lists, 'typed on A'), "without A's edit");
    assert.deepStrictEqual(await traceFrom('typed on A'), ['card saved typed on A', 'edit dropped typed on A', 'replaced'], "A's trace shows the dropped edit");
});

scenario('priority', 3, async () => {
    await freshBoard('live from A');
    // Both pages trace their board snapshots; a page without the flag doesn't.
    const snapshots = (lines) => lines.filter((l) => l.startsWith('[sync] trace snapshot')).length;
    assert.ok(snapshots(aTrace) > 0 && snapshots(bTrace) > 0, 'A and B trace their snapshots');
    await b.page.evaluate(() => localStorage.removeItem('nullboard.syncTrace'));
    const bSnapshotsBefore = snapshots(bTrace);

    // A Card's Priority goes across too, and B shows its icon.
    await a.page.evaluate(() => { setPriority($('.wrap .board .card').first(), 'critical'); saveBoard(); });
    await waitFor(b.page, () => NB.board.lists[0].notes[0].priority == 'critical');
    assert.strictEqual(snapshots(bTrace), bSnapshotsBefore, 'B, without the flag, traces nothing');
    await b.page.evaluate(traceOptIn);
    assert.strictEqual(await b.page.evaluate(() => $('.wrap .board .card-prio').first().attr('aria-label')), 'Priority: Critical', 'B shows the Critical icon');
    assert.strictEqual(await b.page.evaluate(() => NB.board.lists[0].notes[0].text), 'live from A', 'the text is untouched');
    // So does its Critical timer's start: B counts from the same moment.
    const since = await a.page.evaluate(() => NB.board.lists[0].notes[0].criticalSince);
    assert.ok(typeof since == 'number', 'A started the Critical timer: ' + since);
    await waitFor(b.page, (since) => NB.board.lists[0].notes[0].criticalSince == since, since);
});

scenario('arrival', 3, async () => {
    await freshBoard();
    // So does each Card's Arrival: a Card A moves lands in the same place on B.
    const order = (page) => page.evaluate(() => NB.board.lists.map((l) => l.notes.map((n) => [n.text, n.priority, n.arrival])));
    const moved = await a.page.evaluate(() => NB.board.lists[0].notes[NB.board.lists[0].notes.length - 1].text);
    await moveCard(a.page, 0, -1, 1);
    await waitFor(b.page, (t) => NB.board.lists[1].notes.some((n) => n.text == t), moved);
    assert.deepStrictEqual(await order(b.page), await order(a.page), 'B has the same Cards, Priorities, Arrivals and order');
});

// A save from a device that hasn't seen the cloud's current board is
// refused: here B was offline while A moved a Card. `resume` brings B
// back: its network again, or a later open that sends the write
// queued offline.
async function staleSaveRefused(edit, resume, batched) {
    await freshBoard();
    await b.page.evaluate(() => firebase.firestore().disableNetwork());
    const t = await a.page.evaluate(() => NB.board.lists[0].notes[NB.board.lists[0].notes.length - 1].text);
    await moveCard(a.page, 0, -1, 1);
    await waitFor(a.page, (t) => firebase.firestore().doc('users/' + firebase.auth().currentUser.uid + '/kanban/board')
        .get({ source: 'server' }).then((s) => s.data().lists[1].notes.some((n) => n.text == t)), t);
    await b.page.evaluate((edit) => { setText($('.wrap .board .list').last().find('.card .text').last(), edit); saveBoard(); }, edit);
    if (! batched)
        await new Promise((r) => setTimeout(r, 1500)); // B's batched push is sent, queued while offline
    await resume();
    await waitFor(b.page, (t) => NB.board.lists[1].notes.some((n) => n.text == t), t);
    await new Promise((r) => setTimeout(r, 4000)); // B's stale write would have landed by now
    // The cloud keeps A's move, and so do A and B.
    assert.ok(has((await cloudBoard(a.page)).lists, 1, t), "the cloud keeps A's move");
    assert.ok(has(await boardOf(a.page), 1, t), 'so does A');
    assert.ok(has(await boardOf(b.page), 1, t), 'and B takes it');
    // B took the cloud's board as a new revision, so Undo on B still gets back what B had.
    // Newest first, B's history is [the cloud's board, B's own, ...], even
    // when B's queued write is refused after a reload: the board that write
    // rolls back to (A's older one, from B's cache) isn't saved as a
    // revision of its own (#108).
    const revs = await b.page.evaluate(() => {
        const last = (l) => { const c = l[l.length - 1].notes; return c.length ? c[c.length - 1].text : null; };
        return NB.storage.getBoardIndex().get(NB.board.id).history // newest first
            .map((r) => { const l = NB.storage.loadBoard(NB.board.id, r).lists; return { last: last(l), todo: l[1].notes.map((n) => n.text) }; });
    });
    const lasts = JSON.stringify(revs.map((r) => r.last));
    assert.ok(revs[0].todo.includes(t), "B's newest revision is the cloud's board: " + lasts);
    assert.strictEqual(revs[1] && revs[1].last, edit, "Undo has B's own next: " + lasts);
}

scenario('stale save offline', 2, () =>
    staleSaveRefused('saved on B offline', () => b.page.evaluate(() => firebase.firestore().enableNetwork())));
// B back within a second of its save: the cloud's board lands while that
// save's push is still batched, and the save, made on B's older board,
// doesn't go up.
scenario('stale save back at once', 3, () =>
    staleSaveRefused('saved on B, back at once', () => b.page.evaluate(() => firebase.firestore().enableNetwork()), true));
// B saving again just before it's back doesn't let its stale board win:
// that save's push is still batched when the refusal lands.
scenario('stale save then saved again', 3, () =>
    staleSaveRefused('saved on B, then saved again', () => b.page.evaluate(() => {
        setText($('.wrap .board .list').eq(2).find('.card .text').first(), 'saved again on B');
        saveBoard();
        return firebase.firestore().enableNetwork();
    })));
// The reopened B's listener is held back for 3 s from its first request, as a slow
// network can, so the refusal of B's queued write lands before the cloud's
// board does. B then gets the board that write rolls back to (A's older
// one, from its cache) on its own, and must not save it as a revision.
scenario('stale save sent next open', 1, () =>
    staleSaveRefused('saved on B, sent next open', async () => {
        const hold = await b.page.evaluateOnNewDocument(() => {
            const fetch = window.fetch;
            let until = null; // 3 s after the first Listen request, however slowly the page started
            window.fetch = function (req) {
                if (! String(req && req.url || req).includes('/Listen/channel')) return fetch.apply(this, arguments);
                if (until == null) until = Date.now() + 3000;
                const wait = until - Date.now();
                if (wait <= 0) return fetch.apply(this, arguments);
                return new Promise((r) => setTimeout(r, wait)).then(() => fetch.apply(this, arguments));
            };
        });
        await b.reload();
        await b.page.removeScriptToEvaluateOnNewDocument(hold.identifier);
        assert.strictEqual(await ready(b.page), 'signed-in');
    }));

// A Play link opened on a device that missed A's move waits for the cloud's board:
// B is offline while A moves a Card to To-Do, then reopens at ?play=<that Card> with its
// listener held back for 3 s. Acting on its own stale board, B would move the Card from
// Backlog and the cloud would refuse that write; waiting, B moves it from To-Do into WIP and
// the move reaches the cloud.
scenario('play link waits', 2, async () => {
    await freshBoard();
    await a.page.evaluate(() => { NB.board.lists[2].title = 'WIP'; showBoard(true); saveBoard(); });
    await waitFor(b.page, (t) => NB.board.lists[2].title == t, 'WIP');
    await b.page.evaluate(() => firebase.firestore().disableNetwork());
    const t = await a.page.evaluate(() => NB.board.lists[0].notes[NB.board.lists[0].notes.length - 1].text);
    await moveCard(a.page, 0, -1, 1);
    await waitFor(a.page, (t) => firebase.firestore().doc('users/' + firebase.auth().currentUser.uid + '/kanban/board')
        .get({ source: 'server' }).then((s) => s.data().lists[1].notes.some((n) => n.text == t)), t);
    const hold = await b.page.evaluateOnNewDocument(() => {
        const fetch = window.fetch;
        let until = null;
        window.fetch = function (req) {
            if (! String(req && req.url || req).includes('/Listen/channel')) return fetch.apply(this, arguments);
            if (until == null) until = Date.now() + 3000;
            const wait = until - Date.now();
            if (wait <= 0) return fetch.apply(this, arguments);
            return new Promise((r) => setTimeout(r, wait)).then(() => fetch.apply(this, arguments));
        };
    });
    const url = new URL(b.page.url());
    url.search = '?play=' + encodeURIComponent(t.replace(/ /g, '_'));
    await b.page.goto(url.href, { waitUntil: 'load' });
    await b.page.removeScriptToEvaluateOnNewDocument(hold.identifier);
    assert.strictEqual(await ready(b.page), 'signed-in');
    await waitFor(b.page, (t) => NB.board.lists[2].notes.some((n) => n.text == t), t);
    assert.ok(await b.page.evaluate(() => $('.play-deck-layer:visible').length > 0), 'the deck opens on it');
    assert.strictEqual(await b.page.evaluate(() => location.search), '', 'the play parameter is gone');
    await waitFor(a.page, (t) => NB.board.lists[2].notes.some((n) => n.text == t), t);
    for (let i = 0; i < 50 && ! has((await cloudBoard(a.page)).lists, 2, t); i++) await new Promise((r) => setTimeout(r, 200));
    const lists = (await cloudBoard(a.page)).lists;
    assert.ok(has(lists, 2, t), "the move reaches the cloud, and A sees it");
    assert.ok(! has(lists, 0, t) && ! has(lists, 1, t), 'and the Card is in WIP only');
});

scenario('same board saved on both', 2, async () => {
    await freshBoard();
    // A and B save the same board, B's write lands first, and A saves
    // again before its own write of that board is refused. A's later save
    // was made on a board with the cloud's content, so it goes up, and
    // nothing is lost: B's save is inside it (#81).
    const refusalsBefore = boardRefusalsOnA.length;
    const tracedRefusals = () => aTrace.filter((l) => l.startsWith('[sync] trace refused')).length;
    const tracedBefore = tracedRefusals();
    const revisionBefore = await a.page.evaluate(() => NB.board.revision);
    await a.page.evaluate(() => firebase.firestore().disableNetwork());
    const saveSame = () => { setText($('.wrap .board .list').last().find('.card .text').last(), 'saved on both'); saveBoard(); };
    // A's batched push is sent, and queued while offline, once A's cache
    // holds that save as a pending write. Waiting for that, not a fixed
    // time, keeps a slow runner from saving again on A before it is sent,
    // which would fold both saves into one write and nothing be refused (#193).
    await a.page.evaluate(saveSame);
    await waitFor(a.page, () => firebase.firestore().doc('users/' + firebase.auth().currentUser.uid + '/kanban/board')
        .get({ source: 'cache' }).then((s) => s.metadata.hasPendingWrites && s.data().lists.some((l) => l.notes.some((n) => n.text == 'saved on both'))));
    await b.page.evaluate(saveSame);
    await waitFor(b.page, () => firebase.firestore().doc('users/' + firebase.auth().currentUser.uid + '/kanban/board')
        .get({ source: 'server' }).then((s) => s.data().lists.some((l) => l.notes.some((n) => n.text == 'saved on both'))));
    assert.strictEqual(await contentOf(a.page), await contentOf(b.page), 'A and B saved the same board');
    await a.page.evaluate(() => {
        setText($('.wrap .board .list').eq(2).find('.card .text').first(), 'then saved again on A');
        saveBoard();
        return firebase.firestore().enableNetwork(); // within the second, so that save's push is still batched
    });
    await waitFor(b.page, () => NB.board.lists.some((l) => l.notes.some((n) => n.text == 'then saved again on A')));
    await new Promise((r) => setTimeout(r, 3000)); // anything else would have landed by now
    assert.strictEqual(boardRefusalsOnA.length, refusalsBefore + 1, "A's write of the same board was refused: " + JSON.stringify(boardRefusalsOnA));
    assert.strictEqual(tracedRefusals(), tracedBefore + 1, 'and A traced the refusal');
    assert.ok(holdsAll((await cloudBoard(a.page)).lists, 'saved on both', 'then saved again on A'), "the cloud has A's later save, B's inside it");
    assert.ok(holdsAll(await boardOf(a.page), 'saved on both', 'then saved again on A'), 'so does A');
    assert.ok(holdsAll(await boardOf(b.page), 'saved on both', 'then saved again on A'), 'and B');
    assert.strictEqual(await contentOf(b.page), await contentOf(a.page), 'A and B end up with the same board');
    // The board A last saw, which the refusal rolls A back to, never
    // lands over A's later save: A's board holds just its own two saves.
    assert.strictEqual(await a.page.evaluate(() => NB.board.revision), revisionBefore + 2, "no other board landed on A");
});

// The phone (B) saved last thing at night with no signal, so its write was
// queued, and it opens next morning (#192). Its reopened page's writes are
// held back for 3 s from the first one, as a slow network can, so the
// server's board arrives while that queued write is still pending. Auto-
// submit must wait for that write to settle, or it files the day and clears
// Done, and then the board the write settles to (Done's Cards still in it)
// lands over the cleared one: the day stays filed, Done never clears.
// `stale`: A moved a Card meanwhile, so B's queued write is refused, and the
// day B files is the cloud's board, with A's move, not its own stale one.
async function queuedWriteNextDay(stale) {
    await freshBoard();
    const done = [{ text: 'done last night', priority: 'low', arrival: 1 }, { text: 'done too', priority: 'low', arrival: 2 }];
    await a.page.evaluate((done) => { NB.board.lists.push({ title: 'Done', notes: done }); showBoard(true); saveBoard(); }, done);
    await waitFor(b.page, () => NB.board.lists.some((l) => isDoneTitle(l.title) && l.notes.length == 2));
    await new Promise((r) => setTimeout(r, 1500)); // A's write settles on both
    const day = await b.page.evaluate(() => NB.board.day);
    await b.page.evaluate(() => firebase.firestore().disableNetwork());
    const moved = await a.page.evaluate(() => NB.board.lists[0].notes[NB.board.lists[0].notes.length - 1].text);
    if (stale) {
        await moveCard(a.page, 0, -1, 1);
        await waitFor(a.page, (t) => firebase.firestore().doc('users/' + firebase.auth().currentUser.uid + '/kanban/board')
            .get({ source: 'server' }).then((s) => s.data().lists[1].notes.some((n) => n.text == t)), moved);
    }
    await b.page.evaluate(() => { setText($('.wrap .board .list').eq(2).find('.card .text').first(), 'saved on B last thing'); saveBoard(); });
    await new Promise((r) => setTimeout(r, 1500)); // B's batched push is sent, queued while offline
    // Next morning, from B's next open on (not this page's, whose tick would file offline).
    const morning = await b.page.evaluate(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 7, 37).getTime(); });
    await b.page.evaluate((t) => { localStorage.setItem('test.clock', String(t)); localStorage.removeItem('test.frozen'); }, morning);
    const hold = await b.page.evaluateOnNewDocument(() => {
        const fetch = window.fetch;
        let until = null; // 3 s after the first Write request
        window.fetch = function (req) {
            if (! String(req && req.url || req).includes('/Write/channel')) return fetch.apply(this, arguments);
            if (until == null) until = Date.now() + 3000;
            const wait = until - Date.now();
            if (wait <= 0) return fetch.apply(this, arguments);
            return new Promise((r) => setTimeout(r, wait)).then(() => fetch.apply(this, arguments));
        };
    });
    try {
        await b.reload();
        await b.page.removeScriptToEvaluateOnNewDocument(hold.identifier);
        assert.strictEqual(await ready(b.page), 'signed-in');
        await waitFor(b.page, (day) => loadHistory().some((e) => e.day == day), day);
        await new Promise((r) => setTimeout(r, 5000)); // B's queued write, and anything after it, would have landed by now
        const doneOf = (lists) => lists.filter((l) => l.title == 'Done').flatMap((l) => l.notes.map((n) => n.text));
        assert.deepStrictEqual(doneOf(await boardOf(b.page)), [], 'Done is cleared on B');
        await waitFor(a.page, () => ! NB.board.lists.some((l) => isDoneTitle(l.title) && l.notes.length)).catch(() => {});
        assert.deepStrictEqual(doneOf((await cloudBoard(a.page)).lists), [], 'and in the cloud');
        assert.deepStrictEqual(doneOf(await boardOf(a.page)), [], 'and on A');
        const filed = await b.page.evaluate((day) => loadHistory().find((e) => e.day == day), day);
        assert.deepStrictEqual(doneOf(filed.lists), done.map((n) => n.text), "the day is filed with Done's Cards");
        assert.strictEqual(has(filed.lists, 1, moved), stale, stale ? "it's the cloud's board, with A's move" : 'B filed its own board');
        assert.strictEqual(holdsText(filed.lists, 'saved on B last thing'), ! stale, stale ? "not B's stale save" : "with B's last save");
    } catch (e) {
        console.log('queued write next day failed: ' + e.message + ' B trace: ' + JSON.stringify(await b.page.evaluate(() => AutoTrace.read())));
        throw e;
    } finally {
        // Back to today, and the day unfiled, for the scenarios after this one.
        // B reopens on today's clock: its SDK's timers stall on a clock that
        // went back, so A deletes the day.
        await setClock(b.page, await a.page.evaluate(() => Date.now()));
        await b.reload();
        await a.page.evaluate((day) => { NB.storage.setJson('history', loadHistory().filter((e) => e.day != day)); cloudSync.dayDeleted(day); }, day);
        await waitFor(b.page, (day) => ! loadHistory().some((e) => e.day == day), day);
    }
}

scenario('queued write next day', 1, () => queuedWriteNextDay(false));
scenario('stale queued write next day', 3, () => queuedWriteNextDay(true));

scenario('another sort', 1, async () => {
    await freshBoard();
    // A sorts its Lists another way, as a tab still on an older version
    // does (the Backlog order changed in #88). B moves a Card; A takes
    // B's board, sorts it its own way and sends it back. That board has
    // B's content in another order, so B doesn't redraw it (a redraw
    // throws a phone back to Backlog), nor send its own order back, which
    // A would sort and send again, without end.
    await a.page.evaluate(() => {
        window.realOrder = Due.order;
        Due.order = (role, moment) => { const f = window.realOrder(role, moment); return (x, y) => f(y, x); };
    });
    await b.page.evaluate(() => {
        window.redraws = 0;
        window.realShow = window.showBoard;
        window.showBoard = function () { window.redraws++; return window.realShow.apply(this, arguments); };
    });
    try {
        const moved = await b.page.evaluate(() => NB.board.lists[0].notes[0].text);
        await moveCard(b.page, 0, 0, 1);
        await waitFor(a.page, (t) => NB.board.lists[1].notes.some((n) => n.text == t), moved);
        await new Promise((r) => setTimeout(r, 4000)); // A's sorted board reaches B, and anything B sent back would be on A by now
        const rev = (await cloudBoard(a.page)).rev;
        await new Promise((r) => setTimeout(r, 3000));
        assert.strictEqual((await cloudBoard(a.page)).rev, rev, 'the cloud board stops changing');
        assert.strictEqual(await b.page.evaluate(() => window.redraws), 0, "B doesn't redraw A's sorted board");
        assert.ok(has(await boardOf(b.page), 1, moved), 'B still has its move');
    } finally {
        await a.page.evaluate(() => { Due.order = window.realOrder; });
        await b.page.evaluate(() => { window.showBoard = window.realShow; });
    }
});

scenario('own echo, keys reordered', 3, async () => {
    await freshBoard();
    // The live server hands back a map's keys in its own order, not the
    // order they were written in (the emulator keeps the written order), so
    // A's snapshots here reverse them. A Card's Schedule is such a map. A's
    // own write coming back with its Schedule's keys in another order is
    // still A's own board: no redraw, which would throw the List scroll
    // back to Backlog and close an open Card menu after every edit.
    await a.page.evaluate(() => {
        const P = firebase.firestore.DocumentSnapshot.prototype;
        window.realData = P.data;
        const reverseMapKeys = (x) => Array.isArray(x) ? x.map(reverseMapKeys)
            : x && typeof x == 'object' && x.constructor == Object ? Object.fromEntries(Object.keys(x).reverse().map((k) => [k, reverseMapKeys(x[k])])) : x;
        // The Schedule's key order in each rev A is handed.
        window.scheduleKeys = {};
        P.data = function () {
            const d = reverseMapKeys(window.realData.apply(this, arguments));
            const s = d && d.lists && d.lists[0].notes[0] && d.lists[0].notes[0].schedule;
            if (s) window.scheduleKeys[d.rev] = Object.keys(s);
            return d;
        };
        NB.board.lists[0].notes[0].schedule = Schedule.make(1, 'weeks');
        showBoard(true); saveBoard();
    });
    try {
        await new Promise((r) => setTimeout(r, 3000)); // the Schedule's push and its echo settle
        await a.page.evaluate(() => {
            window.redraws = 0;
            window.realShow = window.showBoard;
            window.showBoard = function () { window.redraws++; return window.realShow.apply(this, arguments); };
        });
        const moved = await a.page.evaluate(() => NB.board.lists[1].notes[0].text);
        const written = await a.page.evaluate(() => Object.keys(NB.board.lists[0].notes[0].schedule));
        await moveCard(a.page, 1, 0, 2);
        await waitFor(b.page, (t) => NB.board.lists[2].notes.some((n) => n.text == t), moved);
        // A has had its write's echo: the server's snapshot of the move's rev.
        const rev = (await cloudBoard(a.page)).rev;
        const echo = (l) => l.startsWith('[sync] trace snapshot: hasPendingWrites=false fromCache=false rev=' + rev + ' ');
        for (let i = 0; i < 100 && ! aTrace.some(echo); i++)
            await new Promise((r) => setTimeout(r, 200));
        assert.ok(aTrace.some(echo), "A has its own write's echo");
        assert.notDeepStrictEqual(await a.page.evaluate((rev) => window.scheduleKeys[rev], rev), written,
            "the echo's Schedule keys are in another order than A's board has them");
        assert.strictEqual(await a.page.evaluate(() => window.redraws), 0, "A doesn't redraw its own write's echo");
    } finally {
        await a.page.evaluate(() => {
            firebase.firestore.DocumentSnapshot.prototype.data = window.realData;
            if (window.realShow) window.showBoard = window.realShow;
        });
    }
});

scenario('recurring', 2, async () => {
    await freshBoard('live from A');
    // So do a Recurring Card's Schedule and Due date, and A's own copy
    // coming back from the cloud isn't taken for a change.
    const recurring = (page) => page.evaluate(() => {
        for (const l of NB.board.lists) for (const n of l.notes) if (n.text == 'live from A') return [n.priority, n.schedule, n.due];
    });
    await a.page.evaluate(() => {
        const $c = $('.wrap .board .card').filter((_, c) => getText($(c).find('.text')) == 'live from A');
        const d = Due.edited(cardMeta($c), dueWhere($c), dueMoment(),
            { priority: 'recurring', schedule: Schedule.make(2, 'weeks', Schedule.today()), due: null, isNew: false, on: Schedule.today() });
        setPriority($c, 'recurring');
        applyDue($c, d);
        saveBoard();
    });
    const sent = await recurring(a.page);
    assert.strictEqual(sent[0], 'recurring');
    assert.ok(sent[1] && sent[2], 'A has a Schedule and Due date: ' + JSON.stringify(sent));
    await waitFor(b.page, () => NB.board.lists.some((l) => l.notes.some((n) => n.text == 'live from A' && n.schedule)));
    assert.deepStrictEqual(await recurring(b.page), sent, 'B has the same Schedule and Due date');
    const revA = await a.page.evaluate(() => NB.board.revision);
    await new Promise((r) => setTimeout(r, 3000));
    assert.strictEqual(await a.page.evaluate(() => NB.board.revision), revA, "A's echo from the cloud makes no new revision");

    // A Due date that has ended makes that Recurring Card Late on B too: a
    // red icon, top of its List.
    await a.page.evaluate(() => {
        const $c = $('.wrap .board .card').filter((_, c) => getText($(c).find('.text')) == 'live from A');
        cardMeta($c).due = '2000-01-03';
        saveBoard();
    });
    await waitFor(b.page, () => NB.board.lists.some((l) => l.notes.some((n) => n.text == 'live from A' && n.due == '2000-01-03')));
    await waitFor(b.page, () => $('.wrap .board .card').filter((_, c) => getText($(c).find('.text')) == 'live from A').hasClass('late'));
    assert.deepStrictEqual(await b.page.evaluate(() => {
        const c = $('.wrap .board .card').filter((_, c) => getText($(c).find('.text')) == 'live from A');
        return [getComputedStyle(c.find('.card-prio svg')[0]).color, c.index()];
    }), ['rgb(255, 86, 48)', 0], 'B shows it Late: a red icon, at the top of its List');
});

scenario('daily late unchanged', 2, async () => {
    await freshBoard('daily from A');
    // A Late daily Card saved on A and arrived on B has its Schedule's keys in
    // sync's order; opening its editor on B and leaving it unchanged keeps it
    // Late with its Due date, since the Schedule isn't taken for a change.
    await a.page.evaluate(() => {
        const $c = $('.wrap .board .card').filter((_, c) => getText($(c).find('.text')) == 'daily from A');
        const d = Due.edited(cardMeta($c), dueWhere($c), dueMoment(),
            { priority: 'recurring', schedule: Schedule.make(1, 'daily', Schedule.today()), due: null, isNew: false, on: Schedule.today() });
        setPriority($c, 'recurring');
        applyDue($c, d);
        cardMeta($c).due = '2000-01-03';
        saveBoard();
    });
    const dailyOn = (page) => page.evaluate(() => {
        for (const l of NB.board.lists) for (const n of l.notes) if (n.text == 'daily from A') return [n.schedule && n.schedule.unit, n.due];
    });
    await waitFor(b.page, () => NB.board.lists.some((l) => l.notes.some((n) => n.text == 'daily from A' && n.due == '2000-01-03')));
    assert.deepStrictEqual(await dailyOn(b.page), ['daily', '2000-01-03'], 'B has the daily Schedule, Late');
    await b.page.setViewport({ width: 1280, height: 1000 });
    const card = '.wrap .board .list:nth-child(1) .card:nth-child(1)';
    await editCard(b.page, card);
    await clickAway(b.page);
    assert.deepStrictEqual(await dailyOn(b.page), ['daily', '2000-01-03'], 'opened and left unchanged, it keeps its Due date');
    assert.ok(await b.page.evaluate(() => $('.wrap .board .card').filter((_, c) => getText($(c).find('.text')) == 'daily from A').hasClass('late')), 'and stays Late');
});

scenario('board fresh', 1, async () => {
    await freshBoard();
    // Auto-submit waits for the cloud's board when signed in; that wait ends.
    await seesServerBoard(b);
});

scenario('live history', 3, async () => {
    await freshBoard('live from A');
    // B files today, A sees it; B deletes it, A loses it.
    const today = await b.page.evaluate(() => dayKey(new Date()));
    await b.page.evaluate((day) => submitDay(day), today);
    await waitFor(a.page, (day) => loadHistory().some((e) => e.day == day && e.lists[0].notes[0].text == 'live from A'), today);
    await b.page.evaluate((day) => { $('.config .view-history').click(); $('.history-item[data-day="' + day + '"] .del-day').click(); }, today);
    await waitFor(a.page, (day) => ! loadHistory().some((e) => e.day == day), today);
    assert.ok(await a.page.evaluate((day) => loadHistory().some((e) => e.day == day), oldDay), 'other days untouched');
});

scenario('xp', 2, async () => {
    await freshBoard();
    // XP banked on one device reaches the other (the bank merges, never overwrites).
    await a.page.evaluate(() => XP.bankCards([{ xp: 2500, xpId: 'from-a' }]));
    await b.page.evaluate(() => XP.bankCards([{ xp: 2500, xpId: 'from-b' }]));
    await waitFor(a.page, () => 'from-b' in XP.bank() && 'from-a' in XP.bank());
    await waitFor(b.page, () => 'from-a' in XP.bank() && 'from-b' in XP.bank());
});

scenario('midnight', 1, async () => {
    await freshBoard();
    // Auto-submit only creates a History day. B sits offline across
    // midnight with yesterday's board while A files the day; when B is
    // back, the day is still A's, in the cloud and on B, and B's stale
    // board save is refused too, so B takes the cloud's board.
    const refusalsBefore = dayRefusalsOnB.length;
    const day = await a.page.evaluate(() => dayKey(new Date()));
    const midnight = await a.page.evaluate(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 30).getTime(); });
    const setLastCard = (text) => { setText($('.wrap .board .list').last().find('.card .text').last(), text); saveBoard(); };
    const cloudDay = (page, day) => page.evaluate((day) => firebase.firestore().doc('users/' + firebase.auth().currentUser.uid + '/history/' + day)
        .get({ source: 'server' }).then((s) => (s.exists ? s.data() : null)), day);
    const mirrorDay = (page, day) => page.evaluate((day) => loadHistory().find((e) => e.day == day) || null, day);
    const holds = (entry, t) => !! entry && entry.lists.some((l) => l.notes.some((n) => n.text == t));
    await b.page.evaluate(() => firebase.firestore().disableNetwork());
    await a.page.evaluate(setLastCard, 'filed by A');
    await waitFor(a.page, () => firebase.firestore().doc('users/' + firebase.auth().currentUser.uid + '/kanban/board')
        .get({ source: 'server' }).then((s) => s.data().lists.some((l) => l.notes.some((n) => n.text == 'filed by A'))));
    await b.page.evaluate(setLastCard, 'stale on B');
    await new Promise((r) => setTimeout(r, 1500)); // B's batched push is sent, queued while offline
    await setClock(a.page, midnight);
    await wake(a.page);
    await waitFor(a.page, (day) => firebase.firestore().doc('users/' + firebase.auth().currentUser.uid + '/history/' + day)
        .get({ source: 'server' }).then((s) => s.exists), day);
    const filedByA = await cloudDay(a.page, day);
    assert.ok(holds(filedByA, 'filed by A'), 'A filed the day at midnight');
    await setClock(b.page, midnight);
    await wake(b.page);
    assert.ok(holds(await mirrorDay(b.page, day), 'stale on B'), 'B, offline, filed its stale board');
    await b.page.evaluate(() => firebase.firestore().enableNetwork());
    await waitFor(b.page, (day) => (loadHistory().find((e) => e.day == day) || { lists: [] }).lists
        .some((l) => l.notes.some((n) => n.text == 'filed by A')), day);
    await waitFor(b.page, () => NB.board.lists.some((l) => l.notes.some((n) => n.text == 'filed by A'))); // and the cloud's board
    await new Promise((r) => setTimeout(r, 4000)); // B's stale write would have landed by now
    await wake(b.page); // another tick doesn't file the day again
    await new Promise((r) => setTimeout(r, 2000));
    assert.deepStrictEqual(await cloudDay(a.page, day), filedByA, "the cloud keeps A's day");
    assert.deepStrictEqual(await mirrorDay(b.page, day), filedByA, 'and B takes it');
    assert.deepStrictEqual(await mirrorDay(a.page, day), filedByA, 'so does A');
    assert.strictEqual(dayRefusalsOnB.length, refusalsBefore + 1, 'B tried once, not in a loop: ' + JSON.stringify(dayRefusalsOnB));
});

scenario('rules', 3, async () => {
    await freshBoard('live from A');
    // Only the owner, only the app's documents; signed out sees nothing.
    const uid = await a.page.evaluate(() => firebase.auth().currentUser.uid);
    assert.strictEqual(uid, OWNER);
    assert.strictEqual(await deniedRead(a.page, 'users/someone-else/kanban/board'), 'permission-denied');
    assert.strictEqual(await deniedWrite(a.page, 'users/someone-else/kanban/board'), 'permission-denied', "can't write someone else's data");
    assert.strictEqual(await deniedWrite(a.page, 'users/' + OWNER + '/junk/x'), 'permission-denied', 'only the documents the app uses');
    assert.strictEqual(await deniedWrite(a.page, 'users/' + OWNER + '/kanban/other'), 'permission-denied');
    assert.strictEqual(await deniedWrite(a.page, 'users/' + OWNER + '/debug/x'), 'permission-denied', 'the old debug log is gone');
    await Promise.all([
        b.page.waitForNavigation({ waitUntil: 'load' }),
        b.page.evaluate(() => { $('.config .sync-out').click(); }),
    ]);
    assert.strictEqual(await ready(b.page), 'signed-out');
    assert.strictEqual(await deniedRead(b.page, 'users/' + uid + '/kanban/board'), 'permission-denied');
    assert.strictEqual(await firstCard(b.page), 'live from A', 'signed out, B keeps its local copy');

    // Any other account, even signed in, gets nothing, not even its own tree.
    await b.page.evaluate((t) => firebase.auth().signInWithCustomToken(t), token('stranger'));
    assert.strictEqual(await deniedWrite(b.page, 'users/stranger/kanban/board'), 'permission-denied', 'strangers get nothing');
    assert.strictEqual(await deniedRead(b.page, 'users/' + OWNER + '/kanban/board'), 'permission-denied');
});

(async () => {
    const only = process.env.SYNC_ONLY || '';
    const shardText = process.env.SYNC_SHARD || '';
    const m = /^(\d+)\/(\d+)$/.exec(shardText);
    if (shardText && (! m || +m[2] !== SHARDS || +m[1] < 1 || +m[1] > SHARDS))
        throw new Error('SYNC_SHARD must look like 2/' + SHARDS + ' (shard 2 of ' + SHARDS + '), got: ' + shardText);
    const picked = scenarios.filter((s) => s.name.includes(only) && (! m || s.shard === +m[1]));
    if (! picked.length)
        throw new Error('SYNC_ONLY=' + only + ' SYNC_SHARD=' + shardText + ' matches no scenario: ' + scenarios.map((s) => s.name).join(', '));
    if (process.env.SYNC_LIST) {
        for (const s of picked) console.log(s.shard + ': ' + s.name);
        return;
    }
    try {
        await setup();
        for (const s of picked) {
            const t0 = Date.now();
            console.log('scenario: ' + s.name + ' [shard ' + s.shard + '/' + SHARDS + ']');
            await s.fn();
            await settled();
            console.log('scenario done: ' + s.name + ' ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
        }
        assert.deepStrictEqual([...a.errors, ...b.errors], [], 'no page errors');
        assertSdkLocal();
    } finally {
        if (a) await a.close();
        if (b) await b.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
