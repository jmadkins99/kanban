// The Card edit module (js/cardedit.js) puts Card editor edits back on the
// cloud's board when it lands over this device's (#231). Each row is one
// call, run inside the loaded page.
const assert = require('assert');
const { openApp, sleep } = require('../lib');

const L = (title, ...notes) => ({ title, notes });
const B = (...lists) => ({ title: 'b', lists });
const E = (before, list, card, from = 'A') => ({ before, from, list, card });

// CardEdit.apply(board, edits): [what it shows, board, edits, expected board, merged, dropped edit indexes]
const x = { text: 'x', priority: 'low', arrival: 1 };
const x2 = { text: 'x typed', priority: 'low', arrival: 1 };
const y = { text: 'y', priority: 'high', arrival: 2 };
const APPLY = [
    ['an edited Card is replaced where it was', B(L('A', x, y)), [E(x, 'A', x2)], B(L('A', y, x2)), 1, []],
    ['the other Lists are left as they are', B(L('A', x), L('B', y)), [E(x, 'A', x2)], B(L('A', x2), L('B', y)), 1, []],
    ['an edit that moved the Card adds it to its new List', B(L('A', x), L('B', y)), [E(x, 'B', x2)], B(L('A'), L('B', y, x2)), 1, []],
    ['a new Card is added to its List', B(L('A', y)), [E(null, 'A', x)], B(L('A', y, x)), 1, []],
    ['the other device changed the Card\'s other fields: matched by text, the edit wins',
        B(L('A', { text: 'x', priority: 'critical', arrival: 9 })), [E(x, 'A', x2)], B(L('A', x2)), 1, []],
    ['the other device changed the Card\'s text: matched by arrival, the edit wins',
        B(L('A', { text: 'x on B', priority: 'low', arrival: 1 })), [E(x, 'A', x2)], B(L('A', x2)), 1, []],
    ['matched by arrival only in the List the Card was in', B(L('B', { text: 'w', arrival: 1 }), L('A', y)), [E(x, 'A', x2)],
        B(L('B', { text: 'w', arrival: 1 }), L('A', y)), 0, [0]],
    ['matched by arrival in the first List with its title', B(L('A', y), L('A', { text: 'x on B', arrival: 1 })), [E(x, 'A', x2)],
        B(L('A', y), L('A', { text: 'x on B', arrival: 1 })), 0, [0]],
    ['a Card with all the same fields wins over one with the same text',
        B(L('A', { text: 'x', priority: 'high' }, x)), [E(x, 'A', x2)], B(L('A', { text: 'x', priority: 'high' }, x2)), 1, []],
    ['null and missing fields, and raw and min, count as the same',
        B(L('A', { text: 'x', arrival: 5 }, { text: 'x', arrival: 1, priority: 'low', due: null, raw: true })),
        [E({ text: 'x', arrival: 1, priority: 'low', min: false }, 'A', x2)], B(L('A', { text: 'x', arrival: 5 }, x2)), 1, []],
    ['a map\'s key order doesn\'t matter',
        B(L('A', { text: 'x', schedule: { unit: 'weekly', every: 1 } }, { text: 'x', schedule: { every: 1, unit: 'daily' } })),
        [E({ text: 'x', schedule: { unit: 'daily', every: 1 } }, 'A', x2)], B(L('A', { text: 'x', schedule: { unit: 'weekly', every: 1 } }, x2)), 1, []],
    ['a Card the other device deleted is dropped', B(L('A', y)), [E(x, 'A', x2)], B(L('A', y)), 0, [0]],
    ['a Card without arrival and with new text elsewhere is dropped', B(L('A', { text: 'x on B' })), [E({ text: 'x' }, 'A', x2)], B(L('A', { text: 'x on B' })), 0, [0]],
    ['an edit whose List is gone is dropped', B(L('A', x)), [E(x, 'Gone', x2)], B(L('A', x)), 0, [0]],
    ['edits apply in order, a later one on the earlier one\'s Card',
        B(L('A', x)), [E(x, 'A', x2), E(x2, 'A', { text: 'x again', arrival: 1 })], B(L('A', { text: 'x again', arrival: 1 })), 2, []],
    ['a dropped edit doesn\'t stop the next', B(L('A', y)), [E(x, 'A', x2), E(null, 'A', x)], B(L('A', y, x)), 1, [0]],
    ['a List without notes takes a new Card', B({ title: 'A' }), [E(null, 'A', x)], B(L('A', x)), 1, []],
];

(async () => {
    const app = await openApp(null, { demo: false });
    const { page } = app;
    await sleep(200);

    try {
        for (const [label, board, edits, expected, merged, dropped] of APPLY) {
            const r = await page.evaluate((b, e) => CardEdit.apply(b, e), board, edits);
            assert.deepStrictEqual(r.board, expected, label + ': board');
            assert.strictEqual(r.merged, merged, label + ': merged');
            assert.deepStrictEqual(r.dropped, dropped.map((i) => edits[i]), label + ': dropped');
        }
        assert.deepStrictEqual(await page.evaluate((b, e) => { CardEdit.apply(b, e); return [b, e]; }, B(L('A', x)), [E(x, 'A', x2)]),
            [B(L('A', x)), [E(x, 'A', x2)]], 'the board and edits passed in are never changed');
        assert.deepStrictEqual(app.errors, [], 'no page errors');
        console.log('PASS  card-edit-rules');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
