// The Step list of the first Card on a WIP List's Play deck: read, then edit
// (after a tap on the Step two below the current one), at phone and desktop
// sizes. The Checklist's progress is the seed's `progress`: the first Card
// needs a Checklist whose Step card is open there.
//
//   node tests/tools/screens.js <out-dir> tests/tools/screens/step-list.js
//
// Each screen runs on the deck the one before it left, so `step-list-read`
// comes first.
const { sleep } = require('../../lib');

const steps = ['Shower', 'Brush teeth', 'Make the bed', 'Clean the kitchen', 'Eat dinner', 'TEMP Pack the bag', 'Lights out'];

async function read(page) {
    const opened = await page.evaluate(() => {
        const b = $('.wrap .board .list .head .play-deck:visible').first();
        if (!b.length) return false;
        b.click();
        return true;
    });
    if (!opened) throw new Error('no List shows a play button (it must be a WIP List with Cards)');
    await page.waitForFunction(() => $('.play-deck-layer:visible').length);
    await sleep(500);
    // A rightward drag on the deck opens the Step list.
    const [x, y] = await page.evaluate(() => { const r = $('.pd-stage')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + 200]; });
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) { await page.mouse.move(x + 160 * i / 6, y); await sleep(20); }
    await page.mouse.up();
    await sleep(800);
    if (!await page.evaluate(() => $('.pd-sl-step').length)) throw new Error('the Step list did not open (the first Card needs a Checklist with its Step card open in the seed progress)');
}

async function edit(page) {
    const at = await page.evaluate(() => {
        const list = $('.pd-sl-step').toArray();
        let cur = list.findIndex((s) => /current|now|cur/.test(s.className));
        if (cur < 0) cur = 0;
        const r = list[Math.min(cur + 2, list.length - 1)].getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
    });
    await page.mouse.click(at[0], at[1]);
    await sleep(500);
}

const since = new Date(2026, 11, 20, 8).getTime();

module.exports = {
    seed: {
        board: {
            title: 'Step list',
            lists: [
                { title: 'Backlog', notes: [] },
                { title: 'To-Do', notes: [] },
                { title: 'WIP', notes: [
                    { text: 'Evening routine', priority: 'recurring', arrival: 1, schedule: { every: 1, start: '2026-12-01', unit: 'weeks' }, due: '2026-12-20', wip: since, checklist: steps, checklistId: 'evening' },
                    { text: 'Call the bank', wip: since },
                ] },
                { title: 'Done', notes: [] },
            ],
        },
        clock: '2026-12-20 09:30',
        progress: { recs: { evening: { ticked: 2, open: true } }, showing: 'evening' },
    },
    screens: [
        { name: 'step-list-read', run: read },
        { name: 'step-list-edit', run: edit },
    ],
};
