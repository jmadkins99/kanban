// The Play deck of a WIP List: open, with DONE revealed and with EXIT
// revealed, at phone and desktop sizes (the Lists' Cards are made up; edit
// `lists` for a check that needs its own).
//
//   node tests/tools/screens.js <out-dir> tests/tools/screens/play-deck.js
//
// Each screen runs on the deck the one before it left, so `open` comes first.
const { sleep } = require('../../lib');

// Opens the deck of the first List with a visible play button (a WIP List
// with Cards); the reveals are classes on the deck's layer.
async function open(page) {
    const opened = await page.evaluate(() => {
        const b = $('.wrap .board .list .head .play-deck:visible').first();
        if (!b.length) return false;
        b.click();
        return true;
    });
    if (!opened) throw new Error('no List shows a play button (it must be a WIP List with Cards)');
    await page.waitForFunction(() => $('.play-deck-layer:visible').length);
    await sleep(500);
}

const reveal = (state) => async (page) => {
    await page.evaluate((st) => $('.play-deck-layer').removeClass('pd-exit-shown pd-done-shown').addClass('pd-' + st + '-shown'), state);
    await sleep(500); // the reveal's transitions
};

const since = new Date(2026, 11, 20, 8).getTime();

module.exports = {
    seed: {
        board: {
            title: 'Play deck',
            lists: [
                { title: 'Backlog', notes: [{ text: 'Plan the week' }] },
                { title: 'To-Do', notes: [{ text: 'Book the dentist' }] },
                { title: 'WIP', notes: [
                    { text: 'Write the report', priority: 'medium', wip: since },
                    { text: 'Water the plants', wip: since },
                    { text: 'Call the bank', wip: since },
                ] },
                { title: 'Done', notes: [] },
            ],
        },
        clock: '2026-12-20 09:30',
    },
    screens: [
        { name: 'deck-open', run: open },
        { name: 'deck-done', run: reveal('done') },
        { name: 'deck-exit', run: reveal('exit') },
    ],
};
