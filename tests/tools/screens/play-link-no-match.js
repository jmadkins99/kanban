// The message a Play link shows when it names no Card, over the board, at phone
// and desktop sizes.
//
//   node tests/tools/screens.js <out-dir> tests/tools/screens/play-link-no-match.js
//
// The screen reloads the page at `?play=office_routine_2`, which no Card matches.
const { sleep } = require('../../lib');

async function link(page) {
    await page.evaluate(() => { history.replaceState(null, '', '?play=office_routine_2'); location.reload(); });
    await page.waitForFunction(() => $('.flash:visible').length);
    await sleep(300);
}

module.exports = {
    seed: {
        board: {
            title: 'Play link',
            lists: [
                { title: 'Backlog', notes: [{ text: 'Office routine' }] },
                { title: 'To-Do', notes: [{ text: 'Book the dentist' }] },
                { title: 'WIP', notes: [{ text: 'Write the report', priority: 'medium', wip: new Date(2026, 11, 20, 8).getTime() }] },
                { title: 'Done', notes: [] },
            ],
        },
        clock: '2026-12-20 09:30',
    },
    screens: [{ name: 'no-match', run: link }],
};
