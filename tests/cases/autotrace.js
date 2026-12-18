// Auto-submit leaves a trace on the device (js/autotrace.js): filing the
// day, each Done Card cleared or sent back to wait, and the save after
// clearing. The ≡ menu's "Auto-submit trace" shows it.
const assert = require('assert');
const { openApp, seedBoard, fakeClock, setClock, wake, settle } = require('../lib');

(async () => {
    const board = { id: 1797000000000, title: 'Kanban', day: '2026-12-15', lists: [
        { title: 'Backlog', notes: [] },
        { title: 'To-Do', notes: [] },
        { title: 'WIP', notes: [] },
        { title: 'Done', notes: [
            { text: 'plain card', priority: 'low', arrival: 1 },
            { text: 'office routine', priority: 'recurring', schedule: { every: 1, start: '2026-12-01', unit: 'days' }, due: '2026-12-15', arrival: 2 },
        ] },
    ] };
    const app = await openApp([fakeClock('2026-12-15 23:59:40', { freeze: true }), seedBoard(board)], { demo: false });
    const { page } = app;

    try {
        await settle(page);
        await page.evaluate(() => localStorage.removeItem('nullboard.autoSubmitTrace'));
        await setClock(page, '2026-12-16 00:00:30', { freeze: true });
        await wake(page);

        const trace = await page.evaluate(() => AutoTrace.read().map(({ at, ...rest }) => rest)); // eslint-disable-line no-unused-vars
        assert.deepStrictEqual(trace, [
            { ev: 'filed', day: '2026-12-15', done: 2 },
            { ev: 'cleared', text: 'plain card' },
            { ev: 'to wait', text: 'office routine' },
            { ev: 'saved', day: '2026-12-16' },
        ], 'filing, each Done Card and the save are traced');

        // The ≡ menu shows it.
        const shown = await page.evaluate(() => {
            $('.config .view-trace').click();
            return { visible: $('.overlay .auto-trace textarea').is(':visible'), same: $('.overlay .auto-trace textarea').val() == AutoTrace.format(AutoTrace.read()) };
        });
        assert.deepStrictEqual(shown, { visible: true, same: true }, 'the menu shows the trace');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
