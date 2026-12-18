// A page the browser brings back from its back-forward cache, as iOS Safari
// does on waking, comes back as it was: a board still on the day that has
// since ended. The tick still files that day and clears Done (#192's second
// guess, which this checks), and the restore goes into the Auto-submit trace.
const assert = require('assert');
const { openApp, seedBoard, fakeClock, setClock, wake, settle, sleep } = require('../lib');

(async () => {
    const board = { id: 1797000000000, title: 'Kanban', day: '2026-12-16', lists: [
        { title: 'Backlog', notes: [{ text: 'backlog card', priority: 'low', arrival: 1 }] },
        { title: 'To-Do', notes: [] },
        { title: 'WIP', notes: [] },
        { title: 'Done', notes: [{ text: 'done on 12-16', priority: 'low', arrival: 2 }] },
    ] };
    const app = await openApp([fakeClock('2026-12-16 23:50:00', { freeze: true }), seedBoard(board)], { demo: false });
    const { page } = app;
    const state = () => page.evaluate(() => ({
        done: $('.wrap .board .list.done-list .card .text').map((_, e) => getText($(e))).get(),
        hist: (NB.storage.getJson('history') || []).map((e) => e.day),
    }));

    try {
        await settle(page);
        await page.evaluate(() => { window.sameDocument = true; localStorage.removeItem('nullboard.autoSubmitTrace'); });

        // The phone sleeps away from the page overnight and comes back to it.
        await page.goto('data:text/html,away', { waitUntil: 'load' });
        await page.goBack({ waitUntil: 'load' });
        assert.strictEqual(await page.evaluate(() => window.sameDocument), true, 'the page came back from the back-forward cache');
        assert.deepStrictEqual(await page.evaluate(() => AutoTrace.read().map((e) => [e.ev, e.day])), [['restored', '2026-12-16']], 'the restore is traced');

        // It is the next morning; the tick files the ended day and clears Done.
        await setClock(page, '2026-12-17 07:37:00', { freeze: true });
        await sleep(200);
        await wake(page);
        assert.deepStrictEqual(await state(), { done: [], hist: ['2026-12-16'] }, 'the day is filed and Done cleared');
        assert.strictEqual(await page.evaluate(() => NB.board.day), '2026-12-17', 'the board moves to the new day');

        // The seed scripts run on the away page too, which has no localStorage.
        assert.deepStrictEqual(app.errors.filter((e) => ! e.includes("inside 'data:' URLs")), [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
