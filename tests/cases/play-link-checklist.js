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
            await check(app, shown);
            assert.deepStrictEqual(app.errors, [], 'no page errors');
        } finally {
            await app.close();
        }
    };

    for (const earlier of [0, 2]) {
        await run(earlier, async (app, shown) => {
            const label = earlier ? ' with two Steps ticked earlier' : '';
            const first = await shown();
            assert.ok(/shower/.test(first), 'the deck opens on Step 1' + label + ', got ' + first);
            assert.strictEqual(await app.page.evaluate(() => location.search), '', 'the play parameter is gone');

            await app.reload();
            await sleep(300);
            await settle(app.page);
            assert.strictEqual(await shown(), first, 'a reload resumes the deck on Step 1' + label);
            assert.deepStrictEqual(await app.page.evaluate(() => $('.wrap .board .wip-list .card').length), 1, 'and the link did not run again');
        });
    }
})().catch((e) => { console.error(e); process.exit(1); });
