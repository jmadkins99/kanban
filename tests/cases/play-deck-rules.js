// The Play deck module (js/playdeck.js) decides what a drag in the Play deck
// means. Each row is one call of PlayDeck.gesture, run inside the loaded page:
// a drag's sideways and vertical movement (px), its speed (px/ms), the stage
// width, the current position and the Card count, and the answer it gives
// ('-' for nothing). Landing rows call PlayDeck.landing the same way. On a 400px stage 18% is 72px.
const assert = require('assert');
const { openApp, sleep } = require('../lib');

// [what it shows, { dx, dy, vx, vy, width, index, count }, expected]
const drag = (o) => Object.assign({ dx: 0, dy: 0, vx: 0, vy: 0, width: 400, index: 2, count: 5 }, o);
const ROWS = [
    ['under 10px sideways is nothing, even when fast', drag({ dx: -9, vx: -2 }), '-'],
    ['under 10px vertically is nothing, even when fast', drag({ dy: -9, vy: -2 }), '-'],
    ['under 10px diagonally is nothing', drag({ dx: 7, dy: 7, vx: 2, vy: 2 }), '-'],

    ['a left drag just under 18% of the width is nothing', drag({ dx: -72 }), '-'],
    ['a left drag just over 18% is next', drag({ dx: -73 }), 'next'],
    ['a right drag just under 18% is nothing', drag({ dx: 72 }), '-'],
    ['a right drag just over 18% is prev', drag({ dx: 73 }), 'prev'],
    ['18% follows the stage width', drag({ dx: -73, width: 600 }), '-'],

    ['a short left flick over 22px is next', drag({ dx: -23, vx: -0.46 }), 'next'],
    ['a short right flick over 22px is prev', drag({ dx: 23, vx: 0.46 }), 'prev'],
    ['a slow short drag is nothing', drag({ dx: -40, vx: -0.45 }), '-'],
    ['a fast drag of 22px or less is nothing', drag({ dx: -22, vx: -2 }), '-'],

    ['up just under 58px is nothing', drag({ dy: -58 }), '-'],
    ['up just over 58px is done', drag({ dy: -59 }), 'done'],
    ['down just under 58px is nothing', drag({ dy: 58 }), '-'],
    ['down just over 58px is exit', drag({ dy: 59 }), 'exit'],
    ['an up flick is done', drag({ dy: -23, vy: -0.46 }), 'done'],
    ['a down flick is exit', drag({ dy: 23, vy: 0.46 }), 'exit'],
    ['a slow short vertical drag is nothing', drag({ dy: -40, vy: -0.45 }), '-'],

    ['the larger movement locks the axis: mostly sideways', drag({ dx: -80, dy: -70 }), 'next'],
    ['the larger movement locks the axis: mostly vertical', drag({ dx: -70, dy: -80 }), 'done'],

    ['next on the last Card is nothing', drag({ dx: -100, index: 4 }), '-'],
    ['prev on the first Card is nothing', drag({ dx: 100, index: 0 }), '-'],
    ['next on the first Card works', drag({ dx: -100, index: 0 }), 'next'],
    ['prev on the last Card works', drag({ dx: 100, index: 4 }), 'prev'],
    ['done works on the last Card', drag({ dy: -100, index: 4 }), 'done'],
    ['exit works on the first Card', drag({ dy: 100, index: 0 }), 'exit'],
];

// Landing: [what it shows, finished position, Cards before it left, expected]
const LANDING = [
    ['from the middle: the same position, now the Card that was after', 2, 5, '2'],
    ['from the first of several: the same position', 0, 3, '0'],
    ['from the last position: the previous one', 4, 5, '3'],
    ['from the last of two: the first', 1, 2, '0'],
    ['the only Card: closed', 0, 1, 'closed'],
];

(async () => {
    const app = await openApp(null, { demo: false });
    const { page } = app;
    await sleep(200);

    try {
        for (const [label, input, expected] of ROWS) {
            const got = await page.evaluate((d) => PlayDeck.gesture(d) || '-', input);
            assert.strictEqual(got, expected, label);
        }

        for (const [label, index, count, expected] of LANDING) {
            const got = await page.evaluate((i, n) => String(PlayDeck.landing(i, n)), index, count);
            assert.strictEqual(got, expected, label);
        }

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
