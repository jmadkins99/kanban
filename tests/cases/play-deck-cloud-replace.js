// When the cloud's board lands while the Play deck is open (sync replaces the
// board and redraws it), the deck stays open under the redraw: on the same Card,
// on the same Step card, also right after a reload reopened it. A Card gone from
// WIP leaves the deck at its place, held to the last Card; WIP left empty closes
// the deck, and the next reload opens the board. Back after a landing still
// closes the deck with one press and doesn't leave the page.
const assert = require('assert');
const { openApp, sleep, fakeClock, seedBoard, settle } = require('../lib');

const since = new Date(2028, 10, 15, 8).getTime();
const SCHEDULE = { every: 1, start: '2028-11-01', unit: 'weeks' };
const card = (name, arrival, extra) => Object.assign({ text: name, priority: 'recurring', arrival, schedule: SCHEDULE, due: '2028-11-15', wip: since }, extra);
const LISTS = [
    { title: 'Backlog', notes: [] },
    { title: 'To-Do', notes: [] },
    { title: 'WIP', notes: [card('first', 1), card('second', 2), card('routine', 3, { checklist: ['shower', 'clean house', 'eat dinner'], checklistId: 'c1' })] },
    { title: 'Done', notes: [] },
];

(async () => {
    const app = await openApp([fakeClock('2028-11-15 10:00', { freeze: true }), seedBoard({ id: 216, title: 'Cloud', lists: LISTS })], { demo: false });
    const { page } = app;
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await sleep(300);

    const drag = async (dx, dy) => {
        const [x, y] = await page.evaluate(() => { const r = $('.pd-stage')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + 200]; });
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let i = 1; i <= 6; i++) { await page.mouse.move(x + dx * i / 6, y + dy * i / 6); await sleep(20); }
        await page.mouse.up();
        await sleep(550);
        await page.waitForFunction(() => !$('.pd-stepping').length);
    };
    const side = (dir) => drag(dir * Math.round(page.viewport().width * 0.4), 0);
    const up = () => drag(0, -120);
    const entry = () => page.evaluate(() => navigation.currentEntry.index);
    const where = () => page.evaluate(() => {
        if (! $('.play-deck-layer:visible').length) return 'board';
        const $s = $('.pd-active');
        return $(playDeck.cards[playDeck.index]).find('.text').attr('_text') + ': ' + ($s.hasClass('pd-step-open') ? $('.pd-count').text() : 'face');
    });
    const reload = async () => { await app.reload(); await sleep(400); await settle(page); };
    // The way sync lands the cloud's board: a different board saved over this one, then redrawn.
    const land = (mutate) => page.evaluate((src) => {
        const b = JSON.parse(JSON.stringify(NB.board));
        new Function('b', src)(b);
        NB.storage.saveBoard(b);
        openBoard(b.id);
    }, '(' + mutate + ')(b)');
    const openDeck = async () => {
        await page.evaluate(() => $('.wrap .board .list').eq(2).find('.head .play-deck').click());
        await page.waitForFunction(() => $('.play-deck-layer:visible').length);
    };
    const renameBacklog = (b) => { b.lists[0].notes.push({ text: 'from another device', priority: 'recurring', arrival: 9 }); };

    try {
        await page.evaluate(() => localStorage.removeItem('nullboard.checklist.216'));
        await reload();
        const before = await entry();

        await openDeck();
        await side(-1);
        assert.strictEqual(await where(), 'second: face', 'the deck is on the second Card');
        await land(renameBacklog);
        await sleep(200);
        assert.strictEqual(await where(), 'second: face', 'a different board from the cloud landed: the deck stays on the same Card');
        assert.strictEqual(await page.evaluate(() => $('.wrap .board .list').eq(0).find('.card').length), 1, 'and the board under it is the cloud\'s');

        await reload();
        assert.strictEqual(await where(), 'second: face', 'after a reload the deck reopens');
        await land(renameBacklog);
        await sleep(200);
        assert.strictEqual(await where(), 'second: face', 'after a reload, the cloud\'s board lands and the deck stays open');

        await side(-1);
        await up();
        assert.strictEqual(await where(), 'routine: Step 1 of 3', 'on the Step card');
        await land(renameBacklog);
        await sleep(200);
        assert.strictEqual(await where(), 'routine: Step 1 of 3', 'the cloud\'s board lands and the deck stays on the Step card');

        await page.evaluate(() => history.back());
        await page.waitForFunction(() => !$('.play-deck-layer').length);
        await page.waitForFunction((i) => navigation.currentEntry.index === i, {}, before);
        assert.strictEqual(await entry(), before, 'Back after a landing closes the deck with one press, on the same page');
        assert.strictEqual(await where(), 'board', 'and shows the board');

        await openDeck();
        await side(-1);
        await side(-1);
        assert.ok((await where()).startsWith('routine:'), 'the deck is on the last Card: ' + await where());
        await land((b) => { b.lists[2].notes.pop(); });
        await sleep(200);
        assert.strictEqual(await where(), 'second: face', 'the last Card gone from WIP: the deck is held to the new last Card');
        await land((b) => { b.lists[2].notes = []; });
        await page.waitForFunction(() => !$('.play-deck-layer').length);
        await page.waitForFunction((i) => navigation.currentEntry.index === i, {}, before);
        assert.strictEqual(await entry(), before, 'WIP left empty: the deck closes and takes its entry');
        await reload();
        assert.strictEqual(await where(), 'board', 'and the next reload opens the board');
    } finally {
        await app.close();
    }
    console.log('PASS');
})().catch((e) => { console.error(e); process.exit(1); });
