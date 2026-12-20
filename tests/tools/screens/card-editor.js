// The Card editor open on a Recurring Card with daily picked and Mon, Tue, Wed
// and Thu highlighted on the week strip, on a fixed Saturday, at phone and
// desktop sizes.
//
//   node tests/tools/screens.js <out-dir> tests/tools/screens/card-editor.js
const { editCard } = require('../../lib');

const card = '.wrap .board .list:nth-child(1) .card:nth-child(1)';

module.exports = {
    seed: {
        board: {
            title: 'Card editor',
            lists: [
                { title: 'Backlog', notes: [{ text: 'Morning routine', priority: 'recurring', schedule: { unit: 'daily', start: '2026-12-01', days: [true, true, true, true, false, false, false] } }] },
                { title: 'WIP', notes: [] },
                { title: 'Done', notes: [] },
            ],
        },
        clock: '2026-12-19 10:00',
    },
    screens: [
        {
            name: 'card-editor',
            run: async (page, h) => {
                await editCard(page, card);
                await h.settle(page);
            },
        },
    ],
};
