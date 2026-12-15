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
        for (const [label, rec, dir, count, expected] of SWIPE) {
            assert.deepStrictEqual(await page.evaluate((r, d, n) => Checklist.swipe(r, d, n), rec, dir, count), expected, label);
        }
        assert.deepStrictEqual(await page.evaluate(() => { const r = { ticked: 1, open: true }; Checklist.swipe(r, 'up', 3); return r; }), { ticked: 1, open: true }, 'the record passed in is never changed');
        assert.deepStrictEqual(await page.evaluate(() => { const c = { checklist: ['a'], checklistId: 'x' }; Checklist.edited(c, { priority: 'low', on: false, text: '', newId: 'n' }); return c; }),
            { checklist: ['a'], checklistId: 'x' }, 'the Card passed in is never changed');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
