// A Play link, ?play=<name>, to a Card with a Checklist opens the Play deck on that Card's Step card at
// Step 1, even when Steps were ticked earlier on this device. A reload afterwards resumes the deck on
// Step 1 and doesn't run the link again.
const assert = require('assert');
const { openApp, sleep, fakeClock, seedBoard, settle } = require('../lib');

const SCHEDULE = { every: 1, start: '2028-11-01', unit: 'weeks' };
const STEPS = ['shower', 'clean house', 'eat dinner'];
const BOARD = [
    { title: 'Backlog', notes: [{ text: 'Office routine', priority: 'recurring', arrival: 1, schedule: SCHEDULE, due: '2028-11-20', checklist: STEPS, checklistId: 'office' }] },
    { title: 'To-Do', notes: [] }, { title: 'WIP', notes: [] }, { title: 'Done', notes: [] },
];
const ticked = (n) => `(${(n) => {
    if (!localStorage.getItem('nullboard.checklist.227')) localStorage.setItem('nullboard.checklist.227', JSON.stringify({ recs: { office: { ticked: n, open: false } }, showing: null, place: null }));
}})(${n})`;

(async () => {
    const run = async (earlier, check) => {
        const seed = [fakeClock('2028-11-15 10:00', { freeze: true }), seedBoard({ id: 227, title: 'Link', lists: BOARD })];
        if (earlier) seed.push(ticked(earlier));
        const app = await openApp(seed, { demo: false, query: '?play=office_routine' });
        try {
            await sleep(300);
            await settle(app.page);
            const shown = () => app.page.evaluate(() => {
                const $s = $('.pd-active.pd-step-open');
                return $s.length ? $s.find('.pd-step').text() + ' / ' + $('.pd-count').text() : 'face';
            });
            const up = async () => {
                const [x, y] = await app.page.evaluate(() => { const r = $('.pd-stage')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + 200]; });
                await app.page.mouse.move(x, y);
                await app.page.mouse.down();
                for (let i = 1; i <= 6; i++) { await app.page.mouse.move(x, y - 20 * i); await sleep(20); }
                await app.page.mouse.up();
                await sleep(550);
                await app.page.waitForFunction(() => !$('.pd-stepping').length);
            };
            await check(app, shown, up);
            assert.deepStrictEqual(app.errors, [], 'no page errors');
        } finally {
            await app.close();
        }
    };

    for (const earlier of [0, 2]) {
        await run(earlier, async (app, shown, up) => {
            const label = earlier ? ' with two Steps ticked earlier' : '';
            const first = await shown();
            assert.strictEqual(first, 'shower / Step 1 of 3', 'the deck opens on Step 1' + label);
            assert.strictEqual(await app.page.evaluate(() => location.search), '', 'the play parameter is gone');

            await app.reload();
            await sleep(300);
            await settle(app.page);
            assert.strictEqual(await shown(), first, 'a reload resumes the deck on Step 1' + label);

            await up();
            assert.strictEqual(await shown(), 'clean house / Step 2 of 3', 'up ticks on to Step 2' + label);
            await app.reload();
            await sleep(300);
            await settle(app.page);
            assert.strictEqual(await shown(), 'clean house / Step 2 of 3', 'a reload resumes the deck on Step 2, not a replay of the link' + label);
            assert.deepStrictEqual(await app.page.evaluate(() => $('.wrap .board .wip-list .card').length), 1, 'and the link did not run again');
        });
    }
})().catch((e) => { console.error(e); process.exit(1); });
