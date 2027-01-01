// Recurring Cards come back on their own. What happens to them (the next Due
// date, To-Do or Backlog, whether one moves on) is the Due date module's, in
// due-date-rules.js; here, its callers apply it. When the midnight Auto-submit
// clears Done, a finished Recurring Card is filed in that day's History like
// any other, then goes back with a fresh Arrival, its next Due date and no
// Temp Steps (which ones those are is in checklist-rules.js), and the rest go. The minute tick moves on a Card whose day has come, at midnight
// or when the tab next opens; a move by hand is a fresh Arrival, so one put
// back in Backlog stays. Lists are found by name, any case: "backlog";
// "to-do", "todo" or "to do". With no Backlog the Card returns to the first
// List.
// Cards are saved as `notes`, Nullboard's name, so old boards, History days and export files load without a migration.
const assert = require('assert');
const { openApp, settle, moveCard, sleep, fakeClock, setClock: setPageClock, wake: wakePage } = require('../lib');

(async () => {
    // The page's clock: Wednesday 2028-11-15 10:00 local to begin with.
    const app = await openApp(fakeClock('2028-11-15 10:00'), { demo: false });
    const { page } = app;
    await page.setViewport({ width: 1280, height: 1000 });
    await sleep(300);

    const setClock = (at) => setPageClock(page, at);
    const wake = () => wakePage(page);
    const rename = (i, title) => page.evaluate((i, title) => { setText($('.wrap .board .list').eq(i).find('.head .text'), title); saveBoard(); }, i, title);
    // Each List's Cards as shown, top to bottom.
    const board = () => page.evaluate(() => $('.wrap .board .list').map((_, l) => [$(l).find('.card').map((_, c) => getText($(c).find('.text'))).get()]).get());
    const saved = (text) => page.evaluate((text) => {
        for (const l of NB.board.lists) for (const n of l.notes) if (n.text == text) return n;
        return null;
    }, text);
    const slot = (text) => page.evaluate((text) => {
        const c = $('.wrap .board .card').toArray().find((c) => getText($(c).find('.text')) == text);
        const t = $(c).find('.wip-timer');
        return t.is(':visible') ? t.text() : null;
    }, text);
    const doneIn = (day) => page.evaluate((day) => {
        const e = NB.storage.getJson('history').find((e) => e.day == day);
        return e && e.lists.find((l) => l.title == 'Done').notes.map((n) => n.text);
    }, day);
    const monthly1st = { every: 1, start: '2028-01-01', unit: 'months' };
    const daily = { every: 1, start: '2028-11-01', unit: 'days' };

    try {
        // The first visit's Lists: Backlog, To-Do, WIP, Done. Fill them, then reload.
        await page.evaluate((monthly1st, daily) => {
            const r = (text, schedule, due) => ({ text, priority: 'recurring', schedule, due });
            const [backlog, todo, wip, done] = NB.board.lists;
            backlog.notes = [
                r('file taxes',    { every: 12, start: '2028-04-15', unit: 'months' }, '2029-04-15'),
                r('weekly review', { every: 1,  start: '2028-11-09', unit: 'weeks' },  '2028-11-16'),
            ];
            todo.notes = [];
            wip.notes  = [];
            done.notes = [
                r('pay rent',         monthly1st, '2028-11-01'),
                r('renew insurance',  monthly1st, '2028-12-01'),
                r('water plants',     daily,      '2028-11-15'),
                { text: 'ordinary', priority: 'low' },
            ];
            const steps = (card, id) => Object.assign(card, { checklist: ['laundry', 'TEMP mail', 'coffee'], checklistId: id });
            steps(backlog.notes[1], 'id-review');
            steps(done.notes[0], 'id-rent');
            steps(done.notes[2], 'id-plants');
            NB.board.day = '2028-11-15';
            NB.storage.saveBoard(NB.board);
        }, monthly1st, daily);
        await app.reload();
        await sleep(300);
        assert.deepStrictEqual(await board(), [['weekly review', 'file taxes'], [], [], ['pay rent', 'renew insurance', 'water plants', 'ordinary']]);

        // Midnight with the tab open.
        await setClock('2028-11-16 00:00');
        await wake();

        assert.deepStrictEqual(await doneIn('2028-11-15'), ['pay rent', 'renew insurance', 'water plants', 'ordinary'], 'all of Done is in that day\'s History');
        let b = await board();
        assert.deepStrictEqual(b[3], [], 'Done is cleared');
        assert.deepStrictEqual([...b[0]].sort(), ['file taxes', 'pay rent', 'renew insurance'], 'waiting Cards return to Backlog');
        assert.deepStrictEqual([...b[1]].sort(), ['water plants', 'weekly review'], 'a finished Card due today, and one waiting for today, are in To-Do');

        assert.strictEqual((await saved('pay rent')).due, '2028-12-01', 'it comes back with its next Due date');
        assert.match(await slot('pay rent'), /^Next: (Dec 1|1 Dec)$/, 'and shows it');
        assert.strictEqual(await saved('ordinary'), null, 'an ordinary Card is cleared');
        const midnight = await page.evaluate(() => new Date(2028, 10, 16).getTime());
        for (const t of ['pay rent', 'water plants', 'weekly review'])
            assert.ok((await saved(t)).arrival >= midnight, t + ' has a fresh Arrival');
        assert.deepStrictEqual((await saved('pay rent')).schedule, monthly1st, 'the Schedule is kept');
        assert.deepStrictEqual(Object.keys((await saved('pay rent')).schedule), ['every', 'start', 'unit'], 'in key order');

        // Temp Steps go from the Cards that were in Done, and only from those.
        for (const [t, id] of [['pay rent', 'id-rent'], ['water plants', 'id-plants']]) {
            const card = await saved(t);
            assert.deepStrictEqual(card.checklist, ['laundry', 'coffee'], t + ' comes back without its Temp Step');
            assert.ok(card.checklistId && card.checklistId != id, t + '\'s changed Checklist has a new id');
        }
        assert.deepStrictEqual((await saved('weekly review')).checklist, ['laundry', 'TEMP mail', 'coffee'], 'a Card that wasn\'t in Done keeps its Temp Step');
        assert.deepStrictEqual(await page.evaluate(() => NB.storage.getJson('history').find((e) => e.day == '2028-11-15')
            .lists.find((l) => l.title == 'Done').notes[0].checklist), ['laundry', 'TEMP mail', 'coffee'], 'History keeps the Temp Step');

        // A reload changes nothing.
        await app.reload();
        await sleep(300);
        assert.deepStrictEqual(await board(), b, 'the same after a reload');

        // Put back in Backlog by hand on its Due date, it stays there.
        await moveCard(page, 1, (await board())[1].indexOf('weekly review'), -1);
        await settle(page);
        await wake();
        assert.ok((await board())[0].includes('weekly review'), 'moved back to Backlog by hand, it isn\'t moved again: ' + JSON.stringify(await board()));
        await app.reload();
        await sleep(300);
        await settle(page);
        assert.ok((await board())[0].includes('weekly review'), 'nor after a reload');
        await moveCard(page, 0, (await board())[0].indexOf('weekly review'), 1);
        await settle(page);
        b = await board();

        // Closed over its Due date: on opening, it moves on. " TODO " is To-Do too.
        await rename(1, ' TODO ');
        await setClock('2028-12-01 09:00');
        await app.reload();
        await sleep(300);
        await settle(page);
        b = await board();
        assert.ok(b[1].includes('pay rent'), 'due while the tab was closed, it\'s in To-Do on opening: ' + JSON.stringify(b));

        // No Backlog: a finished Card returns to the first List; "to do" is To-Do.
        await rename(0, 'Ideas');
        await rename(1, 'to do');
        await moveCard(page, 1, (await board())[1].indexOf('water plants'), 2);
        await moveCard(page, 0, (await board())[0].indexOf('renew insurance'), 3);
        await settle(page);
        assert.deepStrictEqual((await board())[3], ['water plants', 'renew insurance']);
        await setClock('2028-12-02 00:00');
        await wake();
        b = await board();
        assert.ok(b[0].includes('renew insurance'), 'no Backlog: the first List: ' + JSON.stringify(b));
        assert.ok(b[1].includes('water plants'), '"to do" is To-Do');

        // A daily Schedule on Mon to Thu (Dec 7 2028 is a Thursday): finished
        // on time, or Late, it waits over the weekend and comes back on Monday.
        await rename(0, 'Backlog');
        await rename(1, 'To-Do');
        await setClock('2028-12-07 10:00');
        await page.evaluate(() => {
            const office = { unit: 'daily', start: '2028-12-01', days: [true, true, true, true, false, false, false] };
            const r = (text, due) => ({ text, priority: 'recurring', schedule: office, due });
            const [backlog, todo, wip, done] = NB.board.lists;
            backlog.notes = []; todo.notes = []; wip.notes = [];
            done.notes = [r('office', '2028-12-07'), r('late office', '2028-12-04')];
            NB.board.day = '2028-12-07';
            NB.storage.saveBoard(NB.board);
        });
        await app.reload();
        await sleep(300);
        await setClock('2028-12-08 00:00');
        await wake();
        b = await board();
        assert.deepStrictEqual([...b[0]].sort(), ['late office', 'office'], 'both go back to Backlog');
        assert.deepStrictEqual(b[1], [], 'and not to To-Do');
        for (const t of ['office', 'late office'])
            assert.strictEqual((await saved(t)).due, '2028-12-11', t + ' is due on Monday');
        assert.match(await slot('office'), /^Next: (Dec 11|11 Dec)$/, 'and shows Monday');
        assert.deepStrictEqual((await saved('office')).schedule, { unit: 'daily', start: '2028-12-01', days: [true, true, true, true, false, false, false] }, 'the Schedule is kept');

        await setClock('2028-12-09 10:00');
        await wake();
        assert.deepStrictEqual((await board())[1], [], 'still waiting on Saturday');
        await setClock('2028-12-11 00:00');
        await wake();
        b = await board();
        assert.deepStrictEqual([...b[1]].sort(), ['late office', 'office'], 'on Monday they move on to To-Do');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
