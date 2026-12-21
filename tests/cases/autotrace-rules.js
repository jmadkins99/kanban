// The Auto-submit trace (js/autotrace.js): what a new event does to the kept
// list, and how the list reads as text. Each row is one call, run inside the
// loaded page.
const assert = require('assert');
const { openApp } = require('../lib');

const ev = (n) => ({ at: '2026-12-17T14:37:0' + n + '.000Z', ev: 'e' + n });

// AutoTrace.add(list, event, max): [what it shows, list, event, max, expected list]
const ADD = [
    ['the first event starts the list', [], ev(1), 3, [ev(1)]],
    ['a new event goes last', [ev(1)], ev(2), 3, [ev(1), ev(2)]],
    ['up to max events are kept', [ev(1), ev(2)], ev(3), 3, [ev(1), ev(2), ev(3)]],
    ['past max, the oldest goes', [ev(1), ev(2), ev(3)], ev(4), 3, [ev(2), ev(3), ev(4)]],
    ['a list already over max is cut to max', [ev(1), ev(2), ev(3), ev(4)], ev(5), 2, [ev(4), ev(5)]],
];

// AutoTrace.format(list): [what it shows, list, expected text]
const FORMAT = [
    ['nothing traced is no text', [], ''],
    ['an event without detail is its time and name', [ev(1)], '2026-12-17T14:37:01.000Z e1'],
    ['its detail follows as JSON', [{ at: 'T', ev: 'filed', day: '2026-12-16', done: 3 }], 'T filed {"day":"2026-12-16","done":3}'],
    ['one event per line, oldest first', [ev(1), ev(2)], '2026-12-17T14:37:01.000Z e1\n2026-12-17T14:37:02.000Z e2'],
];

(async () => {
    const app = await openApp();
    const { page } = app;

    try {
        for (const [label, list, event, max, expected] of ADD) {
            assert.deepStrictEqual(await page.evaluate((l, e, m) => AutoTrace.add(l, e, m), list, event, max), expected, label);
        }
        for (const [label, list, expected] of FORMAT) {
            assert.strictEqual(await page.evaluate((l) => AutoTrace.format(l), list), expected, label);
        }
        assert.deepStrictEqual(await page.evaluate(() => { const l = [{ at: 'T', ev: 'a' }]; AutoTrace.add(l, { at: 'T', ev: 'b' }, 5); return l; }),
            [{ at: 'T', ev: 'a' }], 'the list passed in is never changed');

        // log keeps the newest MAX in storage; read gives [] for none or junk.
        assert.deepStrictEqual(await page.evaluate(() => {
            localStorage.removeItem('nullboard.autoSubmitTrace');
            const none = AutoTrace.read();
            for (let i = 0; i < AutoTrace.MAX + 5; i++) AutoTrace.log('n', { i });
            const kept = AutoTrace.read().map((e) => e.i);
            localStorage.setItem('nullboard.autoSubmitTrace', '{junk');
            const junk = AutoTrace.read();
            AutoTrace.log('after junk');
            return { none, first: kept[0], last: kept[kept.length - 1], count: kept.length, junk, afterJunk: AutoTrace.read().map((e) => e.ev) };
        }), { none: [], first: 5, last: 204, count: 200, junk: [], afterJunk: ['after junk'] }, 'log keeps the newest MAX; an unreadable trace starts over');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
