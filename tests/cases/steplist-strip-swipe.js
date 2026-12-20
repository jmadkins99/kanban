// The Step list's right-edge strip: with the Step list open on a phone, a left
// drag of over 60px that starts on the 28px strip of the Step card closes it. A
// tap, a short drag or a mostly vertical drag on the strip leaves it open, and in
// edit mode a drag from the strip leaves the sheet and the typed text as they
// were. The sheet has no hint line, and deck swipes work after it closes.
const assert = require('assert');
const { openApp, sleep, fakeClock, seedBoard } = require('../lib');

const since = new Date(2028, 10, 15, 8).getTime();
const SCHEDULE = { every: 1, start: '2028-11-01', unit: 'weeks' };
const STEPS = Array.from({ length: 18 }, (_, i) => 'step number ' + (i + 1));
const LISTS = [
    { title: 'Backlog', notes: [] },
    { title: 'To-Do', notes: [] },
    { title: 'WIP', notes: [
        { text: 'Morning routine', priority: 'recurring', arrival: 1, schedule: SCHEDULE, due: '2028-11-15', wip: since, checklist: STEPS, checklistId: 'routine' },
        { text: 'Plain card', priority: 'normal', arrival: 2, wip: since },
    ] },
    { title: 'Done', notes: [] },
];

(async () => {
    const app = await openApp([fakeClock('2028-11-15 10:00', { freeze: true }), seedBoard({ id: 215, title: 'Strip swipe', lists: LISTS }), `(${() => {
        if (!localStorage.getItem('nullboard.checklist.215'))
            localStorage.setItem('nullboard.checklist.215', JSON.stringify({ recs: { routine: { ticked: 11, open: true } }, showing: 'routine' }));
    }})()`], { demo: false });
    const { page } = app;
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await app.reload();
    await sleep(300);

    const dragAt = async (fromStrip, dx, dy) => {
        const [x, y] = await page.evaluate((strip) => { const r = $('.pd-stage')[0].getBoundingClientRect(); return [strip ? r.right - 14 : r.left + r.width / 2, r.top + 200]; }, fromStrip);
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let i = 1; i <= 6; i++) { await page.mouse.move(x + dx * i / 6, y + dy * i / 6); await sleep(20); }
        await page.mouse.up();
        await sleep(600);
    };
    const cdp = await page.createCDPSession();
    const touchAt = async (fromStrip, dx, dy) => {
        const [x, y] = await page.evaluate((strip) => { const r = $('.pd-stage')[0].getBoundingClientRect(); return [strip ? r.right - 14 : r.left + r.width / 2, r.top + 200]; }, fromStrip);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        for (let i = 1; i <= 6 && (dx || dy); i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 6, y: y + dy * i / 6 }] }); await sleep(20); }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(600);
    };
    const open = () => page.evaluate(() => $('.pd-steplist').length > 0);
    const shown = () => page.evaluate(() => { const $s = $('.pd-active'); return $s.hasClass('pd-step-open') ? $s.find('.pd-step').text() : 'face'; });
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('nullboard.checklist.215')).recs.routine);

    try {
        await page.waitForFunction(() => $('.play-deck-layer:visible').length);
        await dragAt(false, 160, 0);
        assert.ok(await open(), 'the right drag opens the Step list');
        assert.strictEqual(await page.evaluate(() => $('.pd-sl-hint').length), 0, 'the Step list shows no hint line');

        await dragAt(true, 0, 0);
        assert.ok(await open(), 'a tap on the strip leaves it open');
        assert.strictEqual(await page.evaluate(() => $('.pd-steplist').hasClass('pd-sl-editing')), false, 'and does not edit');
        // iOS sends a strip tap's pointerup to the strip, not to the sheet that
        // captured it: the sheet must still close on the next left swipe. Touch,
        // since each touch gets a new pointer id (the mouse's is always 1).
        await page.evaluate(() => { $('.pd-steplist')[0].setPointerCapture = () => {}; });
        await touchAt(true, 0, 0);
        await page.evaluate(() => { delete $('.pd-steplist')[0].setPointerCapture; });
        await touchAt(false, -160, 0);
        assert.strictEqual(await open(), false, 'after a strip tap whose pointerup reached the strip, a left swipe on the sheet closes it');
        await dragAt(false, 160, 0);
        assert.ok(await open(), 'and it opens again');

        await dragAt(true, -40, 0);
        assert.ok(await open(), 'a short drag on the strip leaves it open');
        await dragAt(true, -30, 150);
        assert.ok(await open(), 'a mostly vertical drag on the strip leaves it open');
        assert.deepStrictEqual(await saved(), { ticked: 11, open: true }, 'nothing was ticked');

        // Edit mode: the strip swipe does nothing.
        const [x, y] = await page.evaluate(() => { const r = $('.pd-sl-step:eq(13)')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
        await page.mouse.click(x, y);
        await sleep(300);
        await page.keyboard.type(' typed');
        const typed = await page.evaluate(() => $('.pd-sl-box').val());
        await dragAt(true, -160, 0);
        assert.ok(await open(), 'in edit mode a left drag from the strip leaves the Step list open');
        assert.strictEqual(await page.evaluate(() => $('.pd-steplist').hasClass('pd-sl-editing')), true, 'still editing');
        assert.strictEqual(await page.evaluate(() => $('.pd-sl-box').val()), typed, 'and the box is as it was');
        await page.click('.pd-sl-cancel');
        await sleep(100);

        await dragAt(true, -160, 0);
        assert.strictEqual(await open(), false, 'a left drag of over 60px from the strip closes it');
        assert.strictEqual(await shown(), 'step number 12', 'back on Step 12');

        await dragAt(false, -160, 0);
        assert.strictEqual(await shown(), 'face', 'a deck swipe moves to the second Card');
        await dragAt(false, 160, 0);
        assert.strictEqual(await shown(), 'step number 12', 'and back');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
