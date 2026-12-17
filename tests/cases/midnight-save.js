// A save in the first minute after midnight, before the minute's tick has
// filed the day that just ended, must not stamp the board with the new day:
// that hid the old day from auto-submit, so it was never filed and Done never
// cleared. The board keeps the old day until it's filed, then moves on.
const assert = require('assert');
const { openApp, seedBoard, fakeClock, setClock, wake, settle, sleep } = require('../lib');

(async () => {
    const board = { id: 1797000000000, title: 'Kanban', day: '2026-12-15', lists: [
        { title: 'Backlog', notes: [{ text: 'backlog card', priority: 'low', arrival: 1 }] },
        { title: 'To-Do', notes: [] },
        { title: 'WIP', notes: [] },
        { title: 'Done', notes: [{ text: 'done on 12-15', priority: 'low', arrival: 2 }] },
    ] };
    const app = await openApp([fakeClock('2026-12-15 23:59:40'), seedBoard(board)], { demo: false });
    const { page } = app;
    const state = () => page.evaluate(() => ({
        day: NB.board.day,
        done: $('.wrap .board .list.done-list .card .text').map((_, e) => getText($(e))).get(),
        hist: (NB.storage.getJson('history') || []).map((e) => e.day),
    }));

    try {
        await settle(page);
        await wake(page);
        assert.deepStrictEqual((await state()).hist, [], 'nothing filed before midnight');

        // Midnight passes; an edit is saved before the tick runs.
        await setClock(page, '2026-12-16 00:00:10');
        await page.evaluate(() => { setText($('.wrap .board .card .text').first(), 'edited after midnight'); saveBoard(); });
        assert.strictEqual((await state()).day, '2026-12-15', 'the unfiled day is kept');

        // The tick files the ended day, with the edit, and clears Done.
        await sleep(200);
        await wake(page);
        const s = await state();
        assert.deepStrictEqual(s.hist, ['2026-12-15'], 'the ended day is filed');
        assert.deepStrictEqual(s.done, [], 'Done is cleared');
        assert.strictEqual(s.day, '2026-12-16', 'then the board moves to the new day');
        const entry = await page.evaluate(() => NB.storage.getJson('history')[0]);
        assert.deepStrictEqual(entry.lists.find((l) => l.title == 'Done').notes.map((n) => n.text), ['done on 12-15']);

        // Once the board is on today, a save keeps it there.
        await page.evaluate(() => { setText($('.wrap .board .card .text').first(), 'edited again'); saveBoard(); });
        assert.strictEqual((await state()).day, '2026-12-16');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
