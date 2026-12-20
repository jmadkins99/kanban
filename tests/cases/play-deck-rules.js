// The Play deck module (js/playdeck.js) decides what a drag in the Play deck
// means. Each row is one call of PlayDeck.gesture, run inside the loaded page:
// the axis the page locked, the drag's sideways and vertical movement (px),
// its speed (px/ms), the stage width, the current position and the Card
// count, and the answer it gives (null for nothing). Landing rows call
// PlayDeck.landing the same way. On a 400px stage 18% is 72px.
const assert = require('assert');
const { openApp, sleep } = require('../lib');

// [what it shows, { axis, dx, dy, vx, vy, width, index, count }, expected]
const drag = (o) => Object.assign({ axis: null, dx: 0, dy: 0, vx: 0, vy: 0, width: 400, index: 2, count: 5 }, o);
const X = { axis: 'x' }, Y = { axis: 'y' };
const ROWS = [
    ['no locked axis is nothing, even for a long fast drag', drag({ dx: -200, dy: -200, vx: -2, vy: -2 }), null],
    ['no locked axis is nothing without the field', { dx: -200, dy: 0, vx: -2, vy: 0, width: 400, index: 2, count: 5 }, null],

    ['a left drag just under 18% of the width is nothing', drag({ ...X, dx: -72 }), null],
    ['a left drag just over 18% is next', drag({ ...X, dx: -73 }), 'next'],
    ['a right drag just under 18% is nothing', drag({ ...X, dx: 72 }), null],
    ['a right drag just over 18% is prev', drag({ ...X, dx: 73 }), 'prev'],
    ['18% follows the stage width', drag({ ...X, dx: -73, width: 600 }), null],

    ['a short left flick over 22px is next', drag({ ...X, dx: -23, vx: -0.46 }), 'next'],
    ['a short right flick over 22px is prev', drag({ ...X, dx: 23, vx: 0.46 }), 'prev'],
    ['a slow short drag is nothing', drag({ ...X, dx: -40, vx: -0.45 }), null],
    ['a fast drag of 22px or less is nothing', drag({ ...X, dx: -22, vx: -2 }), null],
    ['a left drag released moving right is no flick', drag({ ...X, dx: -40, vx: 2 }), null],
    ['a right drag released moving left is no flick', drag({ ...X, dx: 40, vx: -2 }), null],

    ['up just under 58px is nothing', drag({ ...Y, dy: -58 }), null],
    ['up just over 58px is done', drag({ ...Y, dy: -59 }), 'done'],
    ['down just under 58px is nothing', drag({ ...Y, dy: 58 }), null],
    ['down just over 58px is exit', drag({ ...Y, dy: 59 }), 'exit'],
    ['an up flick is done', drag({ ...Y, dy: -23, vy: -0.46 }), 'done'],
    ['a down flick is exit', drag({ ...Y, dy: 23, vy: 0.46 }), 'exit'],
    ['a slow short vertical drag is nothing', drag({ ...Y, dy: -40, vy: -0.45 }), null],
    ['an up drag released moving down is no flick', drag({ ...Y, dy: -40, vy: 2 }), null],
    ['a down drag released moving up is no flick', drag({ ...Y, dy: 40, vy: -2 }), null],

    ['the locked axis decides: x locked, ended mostly vertical, is nothing', drag({ ...X, dx: -20, dy: -80 }), null],
    ['the locked axis decides: x locked, ended mostly vertical, still next past 18%', drag({ ...X, dx: -80, dy: -200 }), 'next'],
    ['the locked axis decides: y locked, ended mostly sideways, is nothing', drag({ ...Y, dx: -80, dy: -20 }), null],
    ['the locked axis decides: y locked, ended mostly sideways, still done past 58px', drag({ ...Y, dx: -200, dy: -80 }), 'done'],

    ['next on the last Card is nothing', drag({ ...X, dx: -100, index: 4 }), null],
    ['prev on the first Card is nothing', drag({ ...X, dx: 100, index: 0 }), null],
    ['next on the first Card works', drag({ ...X, dx: -100, index: 0 }), 'next'],
    ['prev on the last Card works', drag({ ...X, dx: 100, index: 4 }), 'prev'],
    ['a right drag on the first Card with the Step card open opens the Step list', drag({ ...X, dx: 100, index: 0, stepOpen: true }), 'steplist'],
    ['a right drag on the first Card with the face showing is nothing', drag({ ...X, dx: 100, index: 0, stepOpen: false }), null],
    ['a right drag on a later Card with the Step card open is still prev', drag({ ...X, dx: 100, index: 1, stepOpen: true }), 'prev'],
    ['a right drag under 18% on the first Card with the Step card open is nothing', drag({ ...X, dx: 72, index: 0, stepOpen: true }), null],
    ['a left drag on the first Card with the Step card open is still next', drag({ ...X, dx: -100, index: 0, stepOpen: true }), 'next'],

    ['done works on the last Card', drag({ ...Y, dy: -100, index: 4 }), 'done'],
    ['exit works on the first Card', drag({ ...Y, dy: 100, index: 0 }), 'exit'],
];

// Landing: [what it shows, finished position, Cards left after it left, expected]
const LANDING = [
    ['from the middle: the same position, now the Card that was after', 2, 4, 2],
    ['from the first of several: the same position', 0, 2, 0],
    ['from the last position: the previous one', 4, 4, 3],
    ['from the last of two: the first', 1, 1, 0],
    ['the only Card: closed', 0, 0, 'closed'],
];

(async () => {
    const app = await openApp(null, { demo: false });
    const { page } = app;
    await sleep(200);

    try {
        for (const [label, input, expected] of ROWS) {
            const got = await page.evaluate((d) => PlayDeck.gesture(d), input);
            assert.strictEqual(got, expected, label);
        }

        for (const [label, index, remaining, expected] of LANDING) {
            const got = await page.evaluate((i, n) => PlayDeck.landing(i, n), index, remaining);
            assert.strictEqual(got, expected, label);
        }

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
