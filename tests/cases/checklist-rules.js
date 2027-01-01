// The Checklist module (js/checklist.js) turns the Card editor's box text into
// Steps and decides what a save does to a Card's Checklist. Each row is one
// call, run inside the loaded page.
const assert = require('assert');
const { openApp, sleep } = require('../lib');

// Checklist.parse(text): [what it shows, text, expected Steps]
const PARSE = [
    ['one Step per line', 'shower\nclean house\neat dinner', ['shower', 'clean house', 'eat dinner']],
    ['spaces around each line are dropped', '  shower \n\tclean house  ', ['shower', 'clean house']],
    ['blank and spaces-only lines are dropped', 'shower\n\n   \nclean house\n', ['shower', 'clean house']],
    ['Windows line ends split too', 'a\r\nb', ['a', 'b']],
    ['an empty box is no Steps', '', []],
    ['a box of blanks is no Steps', ' \n\n  ', []],
    ['spaces inside a Step stay', 'eat  dinner', ['eat  dinner']],
];

// Checklist.edited(card, picked): [what it shows, card, picked, expected { steps, id, changed }]
// picked = { priority, on (the box is ticked), text, newId }
const NEW = 'new-id';
const pick = (o) => Object.assign({ priority: 'recurring', on: true, text: '', newId: NEW }, o);
const has = { checklist: ['a', 'b'], checklistId: 'old-id' };
const EDITED = [
    ['a Card with none, ticked with Steps, gets them and the new id', {}, pick({ text: 'a\nb' }), { steps: ['a', 'b'], id: NEW, changed: true }],
    ['a Card with none, unticked, stays with none', {}, pick({ on: false, text: 'a\nb' }), { steps: null, id: null, changed: false }],
    ['a Card with none, ticked with an empty box, stays with none', {}, pick({ text: ' \n' }), { steps: null, id: null, changed: false }],
    ['the same Steps keep the id', has, pick({ text: 'a\nb' }), { steps: ['a', 'b'], id: 'old-id', changed: false }],
    ['the same Steps with stray spaces and blank lines keep the id', has, pick({ text: ' a \n\n b\n' }), { steps: ['a', 'b'], id: 'old-id', changed: false }],
    ['a changed Step gets a new id', has, pick({ text: 'a\nc' }), { steps: ['a', 'c'], id: NEW, changed: true }],
    ['an added Step gets a new id', has, pick({ text: 'a\nb\nc' }), { steps: ['a', 'b', 'c'], id: NEW, changed: true }],
    ['reordered Steps get a new id', has, pick({ text: 'b\na' }), { steps: ['b', 'a'], id: NEW, changed: true }],
    ['unticking removes the Checklist and its id', has, pick({ on: false, text: 'a\nb' }), { steps: null, id: null, changed: true }],
    ['an empty box removes the Checklist and its id', has, pick({ text: '' }), { steps: null, id: null, changed: true }],
    ['a Priority other than Recurring removes it', has, pick({ priority: 'critical', text: 'a\nb' }), { steps: null, id: null, changed: true }],
    ['Medium and Low remove it too', has, pick({ priority: 'low', text: 'a\nb' }), { steps: null, id: null, changed: true }],
    ['a Card of another Priority with none stays with none', {}, pick({ priority: 'medium', text: 'a' }), { steps: null, id: null, changed: false }],
];

// Checklist.finished(card, newId): the midnight Auto-submit, on a Recurring Card in Done: its Temp Steps go.
// [what it shows, Steps, expected { steps, id, changed }], from a Card whose Checklist id is 'old-id'
const FINISHED = [
    ['a Temp Step goes, and the Checklist gets the new id', ['TEMP cardio and mail', 'laundry', 'coffee'], { steps: ['laundry', 'coffee'], id: NEW, changed: true }],
    ['all of them go, wherever they are, side by side too', ['TEMP a', 'TEMP b', 'laundry', 'TEMP c', 'coffee', 'TEMP d'], { steps: ['laundry', 'coffee'], id: NEW, changed: true }],
    ['punctuation may follow TEMP', ['TEMP: cardio', 'laundry'], { steps: ['laundry'], id: NEW, changed: true }],
    ['only the whole word in all caps at the start counts', ['TEMPERATURE check', 'Temp cardio', 'temp mail', 'Buy TEMP filter'],
        { steps: ['TEMPERATURE check', 'Temp cardio', 'temp mail', 'Buy TEMP filter'], id: 'old-id', changed: false }],
];

// Checklist.swipe(rec, dir, count): what an up or down swipe does on a Checklist Card of count Steps,
// rec being the saved { ticked, open } (null for none yet) → { rec, view, step }. view: 'step' (the Step
// card shows Step `step`, from 1), 'face', 'exit' (reveal EXIT, rec unchanged) or 'finish' (the last Step
// was ticked: the Card goes to Done and its record is gone, rec null).
const SWIPE = [
    ['up on the face with no record opens Step 1', null, 'up', 3, { rec: { ticked: 0, open: true }, view: 'step', step: 1 }],
    ['up on the face keeps the ticks made before', { ticked: 2, open: false }, 'up', 3, { rec: { ticked: 2, open: true }, view: 'step', step: 3 }],
    ['down on the face reveals EXIT and changes nothing', { ticked: 1, open: false }, 'down', 3, { rec: { ticked: 1, open: false }, view: 'exit', step: 2 }],
    ['down on the face with no record reveals EXIT', null, 'down', 3, { rec: null, view: 'exit', step: 1 }],
    ['up on a Step ticks it and shows the next', { ticked: 0, open: true }, 'up', 3, { rec: { ticked: 1, open: true }, view: 'step', step: 2 }],
    ['up on the second-last Step shows the last, not Done', { ticked: 1, open: true }, 'up', 3, { rec: { ticked: 2, open: true }, view: 'step', step: 3 }],
    ['up on the last Step finishes the Card', { ticked: 2, open: true }, 'up', 3, { rec: null, view: 'finish', step: 3 }],
    ['up on the only Step finishes the Card', { ticked: 0, open: true }, 'up', 1, { rec: null, view: 'finish', step: 1 }],
    ['down on a later Step unticks the one before', { ticked: 2, open: true }, 'down', 3, { rec: { ticked: 1, open: true }, view: 'step', step: 2 }],
    ['down on Step 1 returns to the face', { ticked: 0, open: true }, 'down', 3, { rec: { ticked: 0, open: false }, view: 'face', step: 1 }],
];

// Checklist.progress(state, action): the progress kept on this device, state = { recs: { id: { ticked, open } },
// showing: the id of the Card whose Step card the deck was showing, or null, place: the deck's position in WIP
// while it is open, or null } (null for none yet).
// actions: { type: 'swipe', id, dir, count } (Checklist.swipe's result plus the new state), 'shown' (the deck
// landed on the Card id at position at, or on one with no Checklist: id null), 'played' (a Play link opened the Card id: its record is no Steps ticked, open, and it is the one showing), 'done' and 'edited' (id's record
// is dropped), 'closed' (EXIT, Back or WIP emptied: the showing flag and the place go). → { state, view?, step? }
const R = (recs, showing, place) => ({ recs, showing, place: place === undefined ? null : place });
const sw = (id, dir, count) => ({ type: 'swipe', id, dir, count: count || 3 });
const PROGRESS = [
    ['up on a face with no state opens Step 1 and notes it showing', null, sw('a', 'up'), { state: R({ a: { ticked: 0, open: true } }, 'a'), view: 'step', step: 1 }],
    ['up on a Step ticks it, other Cards keep their record', R({ a: { ticked: 1, open: true }, b: { ticked: 2, open: false } }, 'a'), sw('a', 'up'),
        { state: R({ a: { ticked: 2, open: true }, b: { ticked: 2, open: false } }, 'a'), view: 'step', step: 3 }],
    ['down on a Step unticks it', R({ a: { ticked: 2, open: true } }, 'a'), sw('a', 'down'), { state: R({ a: { ticked: 1, open: true } }, 'a'), view: 'step', step: 2 }],
    ['down on Step 1 returns to the face, remembered closed, nothing showing', R({ a: { ticked: 0, open: true } }, 'a'), sw('a', 'down'),
        { state: R({ a: { ticked: 0, open: false } }, null), view: 'face', step: 1 }],
    ['up on the last Step finishes: its record and the showing flag go', R({ a: { ticked: 2, open: true }, b: { ticked: 1, open: false } }, 'a'), sw('a', 'up'),
        { state: R({ b: { ticked: 1, open: false } }, null), view: 'finish', step: 3 }],
    ['down on a face reveals EXIT and changes nothing', R({ a: { ticked: 1, open: false } }, null), sw('a', 'down'),
        { state: R({ a: { ticked: 1, open: false } }, null), view: 'exit', step: 2 }],
    ['landing on a Card whose Step card is open notes it showing and its place', R({ a: { ticked: 1, open: true } }, null), { type: 'shown', id: 'a', at: 1 }, { state: R({ a: { ticked: 1, open: true } }, 'a', 1) }],
    ['landing on a Card on its face clears the showing flag, notes the place', R({ a: { ticked: 1, open: false } }, 'b', 0), { type: 'shown', id: 'a', at: 2 }, { state: R({ a: { ticked: 1, open: false } }, null, 2) }],
    ['landing on a Card with no record clears the showing flag', R({}, 'b'), { type: 'shown', id: 'a', at: 0 }, { state: R({}, null, 0) }],
    ['landing on a Card without a Checklist clears it too, notes the place', R({ a: { ticked: 1, open: true } }, 'a', 0), { type: 'shown', id: null, at: 3 }, { state: R({ a: { ticked: 1, open: true } }, null, 3) }],
    ['a state saved before places were kept gets one', { recs: {}, showing: null }, { type: 'shown', id: null, at: 0 }, { state: R({}, null, 0) }],
    ['a swipe keeps the place', R({ a: { ticked: 0, open: true } }, 'a', 2), sw('a', 'up'), { state: R({ a: { ticked: 1, open: true } }, 'a', 2), view: 'step', step: 2 }],
    ['a Card entering Done keeps the place', R({ a: { ticked: 1, open: true } }, 'a', 2), { type: 'done', id: 'a' }, { state: R({}, null, 2) }],
    ['the Card entering Done drops its record and the flag if it was showing', R({ a: { ticked: 1, open: true }, b: { ticked: 1, open: false } }, 'a'), { type: 'done', id: 'a' },
        { state: R({ b: { ticked: 1, open: false } }, null) }],
    ['another Card entering Done leaves the flag', R({ a: { ticked: 1, open: true }, b: { ticked: 1, open: false } }, 'a'), { type: 'done', id: 'b' },
        { state: R({ a: { ticked: 1, open: true } }, 'a') }],
    ['an edited Checklist drops its old record', R({ a: { ticked: 1, open: true } }, 'a'), { type: 'edited', id: 'a' }, { state: R({}, null) }],
    ['done and edited for an id with no record change nothing', R({ a: { ticked: 1, open: true } }, 'a'), { type: 'done', id: 'zz' }, { state: R({ a: { ticked: 1, open: true } }, 'a') }],
    ['a Play link on a Card with no record gives it Step 1 open and notes it showing', null, { type: 'played', id: 'a' }, { state: R({ a: { ticked: 0, open: true } }, 'a') }],
    ['a Play link resets earlier ticks to none, open', R({ a: { ticked: 2, open: false } }, null, 1), { type: 'played', id: 'a' }, { state: R({ a: { ticked: 0, open: true } }, 'a', 1) }],
    ['a Play link takes the showing flag from another Card and leaves its record', R({ a: { ticked: 1, open: true }, b: { ticked: 2, open: false } }, 'a'), { type: 'played', id: 'b' },
        { state: R({ a: { ticked: 1, open: true }, b: { ticked: 0, open: true } }, 'b') }],
    ['closing the deck clears the showing flag and the place, not the records', R({ a: { ticked: 1, open: true } }, 'a', 1), { type: 'closed' }, { state: R({ a: { ticked: 1, open: true } }, null) }],
];

// Checklist.resume(state, ids): on app open, the saved progress state and the Checklist ids of the Cards now in
// WIP (undefined for a Card without one) → { at, state }: at is the position in WIP to reopen the Play deck on
// (the Card whose Step card it was showing, else its place, held to the last Card), or null to open the board;
// state is what to keep (the remembered Card's record is dropped when that Card is not in WIP).
const RESUME = [
    ['the deck was on a Step card of a Card in WIP: reopen on it', R({ a: { ticked: 1, open: true } }, 'a', 0), ['b', 'a'], { at: 1, state: R({ a: { ticked: 1, open: true } }, 'a', 0) }],
    ['the deck was closed: open the board and change nothing', R({ a: { ticked: 1, open: true } }, null), ['a'], { at: null, state: R({ a: { ticked: 1, open: true } }, null) }],
    ['no saved state: open the board', null, ['a'], { at: null, state: null }],
    ['a state saved before places were kept, no flag: the board', { recs: {}, showing: null }, ['a'], { at: null, state: { recs: {}, showing: null } }],
    ['the deck was open on a plain Card: reopen at its place', R({}, null, 1), [undefined, undefined, 'a'], { at: 1, state: R({}, null, 1) }],
    ['the deck was open on a Checklist Card\'s face: reopen at its place', R({ a: { ticked: 1, open: false } }, null, 0), ['a', undefined], { at: 0, state: R({ a: { ticked: 1, open: false } }, null, 0) }],
    ['WIP got shorter: reopen on the last Card', R({}, null, 4), [undefined, undefined], { at: 1, state: R({}, null, 4) }],
    ['the deck was open but WIP is empty: the board, and the place goes', R({}, null, 0), [], { at: null, state: R({}, null) }],
    ['the Step card\'s Card is gone from WIP: drop its record and the flag, keep the others, reopen at the place',
        R({ a: { ticked: 1, open: true }, b: { ticked: 2, open: false } }, 'a', 1), ['b', undefined], { at: 1, state: R({ b: { ticked: 2, open: false } }, null, 1) }],
    ['no Cards in WIP: open the board, drop the record and the place', R({ a: { ticked: 1, open: true } }, 'a', 0), [], { at: null, state: R({}, null) }],
    ['a flag with an id that only looks like one in WIP is gone', R({ a1: { ticked: 1, open: true } }, 'a1', 0), ['a'], { at: 0, state: R({}, null, 0) }],
];

(async () => {
    const app = await openApp(null, { demo: false });
    const { page } = app;
    await sleep(200);

    try {
        for (const [label, text, expected] of PARSE) {
            assert.deepStrictEqual(await page.evaluate((t) => Checklist.parse(t), text), expected, label);
        }
        for (const [label, card, picked, expected] of EDITED) {
            assert.deepStrictEqual(await page.evaluate((c, p) => Checklist.edited(c, p), card, picked), expected, label);
        }
        for (const [label, steps, expected] of FINISHED) {
            assert.deepStrictEqual(await page.evaluate((c, n) => Checklist.finished(c, n), { checklist: steps, checklistId: 'old-id' }, NEW), expected, label);
        }
        assert.deepStrictEqual(await page.evaluate(() => Checklist.finished({}, 'n')), { steps: null, id: null, changed: false }, 'a Card with no Checklist still has none');
        for (const [label, rec, dir, count, expected] of SWIPE) {
            assert.deepStrictEqual(await page.evaluate((r, d, n) => Checklist.swipe(r, d, n), rec, dir, count), expected, label);
        }
        for (const [label, state, action, expected] of PROGRESS) {
            assert.deepStrictEqual(await page.evaluate((st, a) => Checklist.progress(st, a), state, action), expected, label);
        }
        for (const [label, state, ids, expected] of RESUME) {
            assert.deepStrictEqual(await page.evaluate((st, i) => Checklist.resume(st, i), state, ids), expected, label);
        }
        assert.deepStrictEqual(await page.evaluate(() => { const s = { recs: { a: { ticked: 1, open: true } }, showing: 'a' }; Checklist.resume(s, []); return s; }),
            { recs: { a: { ticked: 1, open: true } }, showing: 'a' }, 'resume never changes the state passed in');
        assert.deepStrictEqual(await page.evaluate(() => { const s = { recs: { a: { ticked: 1, open: true } }, showing: 'a' }; Checklist.progress(s, { type: 'swipe', id: 'a', dir: 'up', count: 3 }); Checklist.progress(s, { type: 'done', id: 'a' }); return s; }),
            { recs: { a: { ticked: 1, open: true } }, showing: 'a' }, 'the state passed in is never changed');
        assert.deepStrictEqual(await page.evaluate(() => { const r = { ticked: 1, open: true }; Checklist.swipe(r, 'up', 3); return r; }), { ticked: 1, open: true }, 'the record passed in is never changed');
        assert.deepStrictEqual(await page.evaluate(() => { const c = { checklist: ['a'], checklistId: 'x' }; Checklist.edited(c, { priority: 'low', on: false, text: '', newId: 'n' }); return c; }),
            { checklist: ['a'], checklistId: 'x' }, 'the Card passed in is never changed');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
