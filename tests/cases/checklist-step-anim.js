// @serial: samples the animation's intermediate frames in real time
// Ticking and unticking a Step play a motion on the Step card: a line draws
// through the Step as it dims and a check pops in below it, then the Step
// slides out and the next rises in; an untick reverses that. The last Step's
// line and check play before the Card goes to Done. The line and the check are
// drawn in the day's accent. Swipes made while the motion plays are each
// counted exactly once. (The look itself is checked by screenshots.)
const assert = require('assert');
const { openApp, sleep, fakeClock, seedBoard } = require('../lib');

const since = new Date(2028, 10, 15, 8).getTime();
const SCHEDULE = { every: 1, start: '2028-11-01', unit: 'weeks' };
const STEPS = ['one', 'two', 'three', 'four', 'five'];
const LISTS = [
    { title: 'Backlog', notes: [] },
    { title: 'To-Do', notes: [] },
    { title: 'WIP', notes: [
        { text: 'routine', priority: 'recurring', arrival: 1, schedule: SCHEDULE, due: '2028-11-15', wip: since, checklist: STEPS, checklistId: 'c1' },
    ] },
    { title: 'Done', notes: [] },
];

(async () => {
    const app = await openApp([fakeClock('2028-11-15 10:00', { freeze: true }), seedBoard({ id: 185, title: 'Anim', lists: LISTS })], { demo: false });
    const { page } = app;
    await sleep(300);

    const swipe = async (dy, wait = true) => {
        const [x, y] = await page.evaluate(() => { const r = $('.pd-stage')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + 200]; });
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let i = 1; i <= 4; i++) { await page.mouse.move(x, y + dy * i / 4); await sleep(10); }
        await page.mouse.up();
        if (wait) await idle();
    };
    const idle = () => page.waitForFunction(() => !$('.pd-stepping').length);
    const up = (wait) => swipe(-120, wait);
    const down = (wait) => swipe(120, wait);
    const shown = () => page.evaluate(() => ({ step: $('.pd-active .pd-steptext').text(), count: $('.pd-count').text() }));
    // Frame by frame until the motion ends: what the Step card shows, in order.
    const record = () => page.evaluate(() => {
        window.samples = [];
        window.sampling = true;
        const $s = $('.pd-active');
        const scale = (el) => new DOMMatrix(getComputedStyle(el).transform).a;
        (function frame() {
            window.samples.push({ text: $s.find('.pd-steptext').text(), strike: scale($s.find('.pd-strike')[0]), tick: scale($s.find('.pd-tick')[0]),
                dim: +getComputedStyle($s.find('.pd-steptext')[0]).opacity, strikeBg: getComputedStyle($s.find('.pd-strike')[0]).backgroundColor,
                tickColor: getComputedStyle($s.find('.pd-tick')[0]).color, done: $('.wrap .board .list.done-list .card').length,
                count: $('.pd-count').text(), check: $s.find('.pd-tick svg circle').length + $s.find('.pd-tick svg path').length });
            if (window.sampling) requestAnimationFrame(frame);
        })();
    });
    const samples = async () => { await page.waitForFunction(() => !$('.pd-stepping').length); await sleep(50); return page.evaluate(() => { window.sampling = false; return window.samples; }); };
    const pale = () => page.evaluate(() => { const d = $('<i>').css('color', 'var(--accent-pale)').appendTo('body'); const c = getComputedStyle(d[0]).color; d.remove(); return c; });

    try {
        await page.evaluate(() => $('.wrap .board .list').eq(2).find('.head .play-deck').click());
        await page.waitForFunction(() => $('.play-deck-layer:visible').length);
        await up(); // opens Step 1

        // Tick: line and check first, then the next Step rises in.
        await record();
        await up(false);
        assert.strictEqual((await shown()).count, 'Step 1 of 5', 'right after the swipe the line still counts the Step on show');
        let s = await samples();
        assert.ok(s.filter((f) => f.strike > 0.999).every((f) => f.count == 'Step 1 of 5'), 'the line holds Step 1 until it has left');
        assert.deepStrictEqual(await shown(), { step: 'two', count: 'Step 2 of 5' }, 'once Step 2 has risen the line counts it');
        assert.ok(s.some((f) => f.text == 'one' && f.strike > 0.999 && f.tick > 0.9 && f.dim < 0.5), 'Step 1 struck, dimmed, with the check, before it leaves');
        const struckAt = s.findIndex((f) => f.text == 'one' && f.strike > 0.999), nextAt = s.findIndex((f) => f.text == 'two');
        assert.ok(struckAt >= 0 && nextAt > struckAt, 'the next Step shows only after the strike');
        assert.deepStrictEqual([s[nextAt].strike, s[nextAt].tick], [0, 0], 'the next Step starts clean');
        assert.deepStrictEqual(s[s.length - 1] && { text: s[s.length - 1].text, strike: s[s.length - 1].strike, tick: s[s.length - 1].tick }, { text: 'two', strike: 0, tick: 0 }, 'ends on Step 2');
        assert.ok(s.every((f) => f.check == 2), 'the check is the circle and tick path');

        // Untick reverses: Step 1 comes back still struck, then the line undraws.
        await record();
        await down(false);
        assert.strictEqual((await shown()).count, 'Step 2 of 5', 'untick: right after the swipe the line still counts Step 2');
        await sleep(100);
        assert.strictEqual((await shown()).count, 'Step 2 of 5', 'untick: and while Step 2 is leaving');
        s = await samples();
        assert.strictEqual((await shown()).count, 'Step 1 of 5', 'untick: Step 1 is counted once it shows');
        const backAt = s.findIndex((f) => f.text == 'one');
        assert.ok(backAt > 0 && s.some((f) => f.text == 'one' && f.strike > 0.999 && f.dim < 0.5), 'the Step before comes back struck');
        assert.ok(s.slice(backAt).some((f) => f.text == 'one' && f.strike > 0.05 && f.strike < 0.95) && s[s.length - 1].strike == 0, 'then its line undraws');
        assert.deepStrictEqual((await shown()).step, 'one');

        // Strike and check follow the day's accent, on two palettes.
        for (const n of [0, 3]) {
            await page.evaluate((n) => window.accentColor.apply(window.accentColor.bank[n]), n);
            const want = await pale();
            await record();
            await up(false);
            s = await samples();
            const f = s.find((f) => f.strike > 0.5);
            assert.deepStrictEqual([f.strikeBg, f.tickColor], [want, want], 'palette ' + n + ': strike and check in the accent');
            await down(); // back to Step 1 for the next palette
        }
        assert.notStrictEqual(await (async () => { await page.evaluate(() => window.accentColor.apply(window.accentColor.bank[0])); return pale(); })(),
            await (async () => { await page.evaluate(() => window.accentColor.apply(window.accentColor.bank[3])); return pale(); })(), 'the two palettes differ');

        // Quick swipes, none waiting for the motion: three ups and two downs each count once.
        for (let i = 0; i < 3; i++) await up(false);
        await idle();
        assert.deepStrictEqual(await shown(), { step: 'four', count: 'Step 4 of 5' }, 'three quick ups tick three Steps');
        for (let i = 0; i < 2; i++) await down(false);
        await idle();
        assert.deepStrictEqual(await shown(), { step: 'two', count: 'Step 2 of 5' }, 'two quick downs untick two Steps');

        // The last Step's line and check play, then the Card goes to Done.
        for (let i = 0; i < 3; i++) await up();
        assert.deepStrictEqual(await shown(), { step: 'five', count: 'Step 5 of 5' });
        await record();
        await up(false);
        s = await samples();
        const first = s.findIndex((f) => f.done == 1);
        assert.ok(first > 0 && s[first - 1].strike > 0.999 && s[first - 1].tick > 0.9, 'the line and check are complete before the Card reaches Done');
        assert.deepStrictEqual(await page.evaluate(() => $('.wrap .board .list.done-list .card').length), 1, 'sent to Done once');
        assert.deepStrictEqual(app.errors, [], 'no page errors');
        console.log('PASS  checklist-step-anim');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error('FAIL  checklist-step-anim:', e.stack); process.exit(1); });
