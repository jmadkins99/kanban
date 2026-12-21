// A Play link opened while yesterday is still unfiled runs after Auto-submit's first tick: yesterday is
// filed with the finished Recurring Card in Done, and only then does the link move that Card to WIP and
// open the deck on it.
const assert = require('assert');
const { openApp, sleep, fakeClock, seedBoard, settle } = require('../lib');

const SCHEDULE = { every: 1, start: '2028-11-01', unit: 'days' };
const BOARD = { id: 229, title: 'Link', day: '2028-11-14', lists: [
    { title: 'Backlog', notes: [] }, { title: 'To-Do', notes: [] }, { title: 'WIP', notes: [] },
    { title: 'Done', notes: [{ text: 'Office routine', priority: 'recurring', arrival: 1, schedule: SCHEDULE, due: '2028-11-14', xp: 5000, xpId: 'x1' }] },
] };

(async () => {
    const app = await openApp([fakeClock('2028-11-15 07:00', { freeze: true }), seedBoard(BOARD)], { demo: false, query: '?play=office_routine' });
    try {
        await sleep(300);
        await settle(app.page);
        const s = await app.page.evaluate(() => ({
            filed: (NB.storage.getJson('history') || []).map((e) => ({ day: e.day, done: e.lists.find((l) => /done/i.test(l.title)).notes.map((n) => n.text) })),
            wip: $('.wrap .board .wip-list .card .text').map((_, e) => getText($(e))).get(),
            deck: $('.play-deck-layer:visible').length,
            shown: $('.play-deck-layer:visible .pd-active .text').text(),
        }));
        assert.deepStrictEqual(s.filed, [{ day: '2028-11-14', done: ['Office routine'] }], 'yesterday is filed with the Card in Done');
        assert.deepStrictEqual(s.wip, ['Office routine'], 'then the link moves it to WIP');
        assert.ok(s.deck, 'and the deck is open');
        assert.deepStrictEqual(app.errors, [], 'no page errors');
        console.log('PASS  play-link-filing');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error('FAIL  play-link-filing:', e.stack); process.exit(1); });
