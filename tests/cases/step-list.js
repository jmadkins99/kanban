// The Step list: on the first Card in the Play deck, with its Step card open, a
// right drag opens a read-only sheet of the whole Checklist, the current Step
// centred and the Steps before it dimmed. A vertical drag on it never ticks a
// Step, a left drag closes it back on the same Step card, and a right drag on
// the second Card still moves to the first. Checked on a phone.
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
    const app = await openApp([fakeClock('2028-11-15 10:00', { freeze: true }), seedBoard({ id: 197, title: 'Step list', lists: LISTS }), `(${() => {
        if (!localStorage.getItem('nullboard.checklist.197'))
            localStorage.setItem('nullboard.checklist.197', JSON.stringify({ recs: { routine: { ticked: 11, open: true } }, showing: 'routine' }));
    }})()`], { demo: false });
    const { page } = app;
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await app.reload();
    await sleep(300);

    const drag = async (dx, dy, fromY) => {
        const [x, y] = await page.evaluate((fy) => { const r = $('.pd-stage')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + (fy || 200)]; }, fromY);
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let i = 1; i <= 6; i++) { await page.mouse.move(x + dx * i / 6, y + dy * i / 6); await sleep(20); }
        await page.mouse.up();
        await sleep(600);
    };
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('nullboard.checklist.197')).recs.routine);
    const shown = () => page.evaluate(() => { const $s = $('.pd-active'); return $s.hasClass('pd-step-open') ? $s.find('.pd-step').text() : 'face'; });
    const sheet = () => page.evaluate(() => {
        const read = $('.pd-sl-read')[0], cur = $('.pd-sl-current')[0];
        if (!read) return null;
        const r = read.getBoundingClientRect(), c = cur.getBoundingClientRect();
        return {
            current: $('.pd-sl-current .pd-sl-text').text(), currentCount: $('.pd-sl-current').length,
            past: $('.pd-sl-past').toArray().map((e) => $(e).find('.pd-sl-num').text()).join(','),
            pastOpacity: getComputedStyle($('.pd-sl-past')[0]).opacity,
            centre: Math.abs((c.top + c.height / 2) - (r.top + r.height / 2)),
            head: $('.pd-sl-head').text(), count: $('.pd-sl-count').text(),
            rows: $('.pd-sl-step').length, stripRight: $('.pd-stage')[0].getBoundingClientRect().right - $('.pd-steplist')[0].getBoundingClientRect().right,
        };
    });

    try {
        await page.waitForFunction(() => $('.play-deck-layer:visible').length);
        assert.strictEqual(await shown(), 'step number 12', 'the deck resumes on Step 12');
        assert.strictEqual(await page.evaluate(() => $('.pd-count').text()), 'Step 12 of 18');

        await drag(160, 0);
        let s = await sheet();
        assert.ok(s, 'the right drag opens the Step list');
        assert.strictEqual(s.current, 'step number 12', 'Step 12 is current');
        assert.strictEqual(s.currentCount, 1, 'one current Step');
        assert.strictEqual(s.past, '1,2,3,4,5,6,7,8,9,10,11', 'Steps 1-11 are dimmed');
        assert.strictEqual(s.pastOpacity, '0.4');
        assert.ok(s.centre < 3, 'Step 12 is centred: ' + s.centre);
        assert.strictEqual(s.rows, 18);
        assert.ok(/Morning routine/i.test(s.head) && s.count == 'Step 12 of 18', 'header: ' + s.head);
        assert.strictEqual(Math.round(s.stripRight), 28, 'a 28px strip of the Step card shows');

        await drag(0, -150);
        assert.deepStrictEqual(await saved(), { ticked: 11, open: true }, 'an up drag ticks nothing');
        await drag(0, 150, 100);
        assert.deepStrictEqual(await saved(), { ticked: 11, open: true }, 'a down drag unticks nothing');
        assert.ok(await sheet(), 'a vertical drag leaves the Step list open');

        await drag(-40, 0);
        assert.ok(await sheet(), 'a left drag under 60px leaves it open');
        await drag(-160, 0);
        assert.strictEqual(await sheet(), null, 'a left drag closes it');
        assert.strictEqual(await shown(), 'step number 12', 'back on Step 12');
        assert.deepStrictEqual(await saved(), { ticked: 11, open: true });

        await drag(160, 0, 200);
        assert.ok(await sheet(), 'it opens again');
        await drag(-160, 0);

        // Deck swipes act again afterwards: a left drag to the second Card, then a right drag back.
        await drag(-160, 0);
        assert.strictEqual(await shown(), 'face', 'the second Card, on its face');
        await drag(160, 0);
        assert.strictEqual(await sheet(), null, 'a right drag on the second Card opens no Step list');
        assert.strictEqual(await shown(), 'step number 12', 'it moved back to the first Card');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
