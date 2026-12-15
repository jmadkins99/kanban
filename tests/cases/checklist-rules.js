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
        assert.deepStrictEqual(await page.evaluate(() => { const c = { checklist: ['a'], checklistId: 'x' }; Checklist.edited(c, { priority: 'low', on: false, text: '', newId: 'n' }); return c; }),
            { checklist: ['a'], checklistId: 'x' }, 'the Card passed in is never changed');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
