// The board: the whole board at desktop size, then one phone shot per List
// with that List scrolled into view, since a phone shows one List per screen.
// Run as it is, it shoots the demo board (tests/fixtures/demo-board.json):
//
//   node tests/tools/screens.js <out-dir> tests/tools/screens/board.js
//
// A check's own board goes in a module of its own beside this one, e.g.
//
//   module.exports = require('./board').boardScreens({ board: require('./my-board.json'), clock: '2026-12-13 09:30' });
//
// (seed fields in tests/tools/screens.js).
function boardScreens(seed) {
    return {
        seed,
        screens: [
            { name: 'board', sizes: ['desktop'] },
            ...seed.board.lists.map((_, i) => ({
                name: 'list' + (i + 1),
                sizes: ['phone'],
                run: (page, h) => h.showList(page, i + 1),
            })),
        ],
    };
}

const demo = require('../../fixtures/demo-board.json');

module.exports = Object.assign(boardScreens({ board: { title: demo.title, lists: demo.lists } }), { boardScreens });
