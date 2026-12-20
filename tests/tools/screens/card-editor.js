// The Card editor open on a Recurring Card with daily picked and Mon, Tue, Wed
// and Thu highlighted on the week strip, on a fixed Saturday. The Card has a
// long Checklist (17 Steps that wrap): the Checklist box stops at 35% of the
// screen and scrolls inside itself, and the week strip and Delete keep their
// full height (#200). `card-editor` is shot at phone and desktop sizes with
// the box at its top; `card-editor-box-bottom` is shot at phone size only,
// with the box scrolled to its bottom.
//
//   node tests/tools/screens.js <out-dir> tests/tools/screens/card-editor.js
const { editCard } = require('../../lib');

const steps = Array.from({ length: 17 }, (_, i) => 'Step ' + (i + 1) + ': a made-up routine line that is long enough to wrap onto a second line');
const card = '.wrap .board .list:nth-child(1) .card:nth-child(1)';

module.exports = {
    seed: {
        board: {
            title: 'Card editor',
            lists: [
                { title: 'Backlog', notes: [{ text: 'Morning routine', priority: 'recurring', schedule: { unit: 'daily', start: '2026-12-01', days: [true, true, true, true, false, false, false] }, checklist: steps, checklistId: 'c1' }] },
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
                await h.showList(page, 1);
                await editCard(page, card);
                await h.settle(page);
            },
        },
        {
            name: 'card-editor-box-bottom', sizes: ['phone'],
            // runs straight after card-editor, on the editor it left open
            run: async (page, h) => {
                await page.evaluate(() => { const b = document.querySelector('.card.in-editor .checklist-text'); b.scrollTop = b.scrollHeight; b.scrollIntoView({ block: 'center' }); });
                await h.settle(page);
            },
        },
    ],
};
