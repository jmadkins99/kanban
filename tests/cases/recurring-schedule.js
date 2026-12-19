// A Recurring Card has a Schedule and a Due date. Picking Recurring in edit
// mode shows "Every [N] [days / weeks / months] starting [date]"; other
// Priorities hide it. A daily Schedule, {unit:'daily', start, days:[mon..sun]},
// replaces "Every [N]" with the week strip. What saving decides (the Due date, whether it waits in
// Backlog) is the Due date module's, in due-date-rules.js; here, the Card
// editor's save applies it: due later, a Card moves to Backlog (found by
// name, or the first List) and shows "Next: <date>"; a Card in Done keeps its
// XP until the Auto-submit. Both are stored on the Card, so they survive
// export/import and History.
// Cards are saved as `notes`, Nullboard's name, so old boards, History days and export files load without a migration.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openApp, settle, moveCard, sleep, fakeClock, clickAway: clickAwayOn, pickPriority, editCard, setClock } = require('../lib');

(async () => {
    // The page's clock reads Wednesday 2028-02-23, 10:00 local time.
    const app = await openApp(fakeClock('2028-02-23 10:00'), { demo: false });
    const { page } = app;
    await page.setViewport({ width: 1280, height: 1000 });
    await sleep(300);

    // The first visit's Lists: Backlog, To-Do, WIP, Done.
    const BACKLOG = 0, TODO = 1, WIP = 2;
    const EDITING = '.wrap .board .card.editing';
    const clickAway = () => clickAwayOn(page);
    const lists = () => page.evaluate(() => $('.wrap .board .list').map((_, l) => getText($(l).find('.head .text'))).get());
    const index = (list, text) => page.evaluate((list, text) => $('.wrap .board .list').eq(list).find('.card').toArray()
        .findIndex((c) => getText($(c).find('.text')) == text), list, text);
    // Which List (by position) holds the Card with this text, or -1.
    const where = (text) => page.evaluate((text) => $('.wrap .board .list').toArray()
        .findIndex((l) => $(l).find('.card').toArray().some((c) => getText($(c).find('.text')) == text)), text);
    const cardSel = async (text) => {
        const list = await where(text);
        assert.ok(list >= 0, `"${text}" is on the board`);
        return `.wrap .board .list:nth-child(${list + 1}) .card:nth-child(${(await index(list, text)) + 1})`;
    };
    const saved = (text) => page.evaluate((text) => {
        for (const l of NB.board.lists) for (const n of l.notes) if (n.text == text) return n;
        return null;
    }, text);
    // What the Card shows in its timer slot, if anything.
    const slot = async (text) => page.evaluate((sel) => {
        const t = $(sel).find('.wip-timer');
        return t.is(':visible') ? t.text() : null;
    }, await cardSel(text));
    const scheduleShown = () => page.evaluate((s) => $(s).find('.card-schedule').is(':visible'), EDITING);

    const pick = (priority) => pickPriority(page, EDITING, priority);
    const edit = async (text) => editCard(page, await cardSel(text));
    const addCard = async (list, text) => {
        await page.evaluate((list) => $('.wrap .board .list').eq(list).find('.add-card').click(), list);
        await sleep(100);
        await page.keyboard.type(text);
    };
    // Fills in the Schedule line with the real inputs, each focused in turn.
    const setSchedule = async (every, unit, start) => {
        await page.click(EDITING + ' .sched-every');
        await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
        await page.keyboard.type(String(every));
        assert.ok(await page.evaluate((s) => $(s).length == 1, EDITING), 'typing in the Schedule keeps the Card editor open');
        await page.select(EDITING + ' .sched-unit', unit);
        await page.click(EDITING + ' .sched-start');
        await page.$eval(EDITING + ' .sched-start', (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, start);
        await sleep(50);
        assert.ok(await page.evaluate((s) => $(s).length == 1, EDITING), 'picking a start date keeps the Card editor open');
    };
    const NEXT = (re) => new RegExp('^Next: ' + re + '$');

    try {
        // Picking Recurring shows the Schedule line; other Priorities hide it.
        await addCard(TODO, 'water plants');
        assert.strictEqual(await scheduleShown(), false, 'a Low Card has no Schedule line');
        await pick('Recurring');
        assert.strictEqual(await scheduleShown(), true, 'picking Recurring shows the Schedule line');
        const line = await page.evaluate((s) => {
            const $l = $(s).find('.card-schedule');
            return { text: $l.text().replace(/\s+/g, ' ').trim(), units: $l.find('.sched-unit option').map((_, o) => o.value).get() };
        }, EDITING);
        assert.match(line.text, /^Every .*starting/, 'it reads "Every … starting …": ' + line.text);
        assert.deepStrictEqual(line.units, ['daily', 'days', 'weeks', 'months'], 'one unit: daily, days, weeks or months');
        await pick('Medium');
        assert.strictEqual(await scheduleShown(), false, 'another Priority hides it');
        await pick('Recurring');
        assert.strictEqual(await scheduleShown(), true, 'and Recurring shows it again');

        // Daily hides "Every [N]"; the other units show it again.
        const everyShown = () => page.evaluate((s) => $(s).find('.card-schedule .sched-every').is(':visible') && /Every/.test($(s).find('.card-schedule').text()), EDITING);
        assert.strictEqual(await everyShown(), true, 'a new Recurring Card shows "Every [N]"');
        assert.deepStrictEqual(await page.evaluate((s) => [$(s).find('.sched-every').val(), $(s).find('.sched-unit').val(), $(s).find('.sched-start').val()], EDITING),
            ['1', 'weeks', '2028-02-23'], 'and defaults to every 1 week from today');
        await page.select(EDITING + ' .sched-unit', 'daily');
        assert.strictEqual(await everyShown(), false, 'picking daily hides "Every [N]"');
        // The week strip: shown for daily only, between the Schedule line and "Add checklist".
        const SEG = EDITING + ' .card-week button';
        const strip = () => page.evaluate((s) => ({
            shown: $(s).find('.card-week').is(':visible'),
            labels: $(s).find('.card-week button').map((_, b) => b.textContent).get(),
            pressed: $(s).find('.card-week button').map((_, b) => b.getAttribute('aria-pressed')).get().join(','),
            between: $(s).find('.card-week').prev().is('.card-schedule') && $(s).find('.card-week').next().is('.card-checklist'),
            height: Math.round($(s).find('.card-week button')[0].getBoundingClientRect().height),
        }), EDITING);
        let w = await strip();
        assert.ok(w.shown && w.between, 'picking daily shows the week strip between the Schedule line and "Add checklist"');
        assert.deepStrictEqual(w.labels, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
        assert.strictEqual(w.pressed, 'true,true,true,true,true,true,true', 'all seven segments start highlighted');
        assert.ok(w.height >= 40, 'each segment is easy to tap');
        const tap = async (i) => { const h = (await page.$$(SEG))[i]; await h.click(); await sleep(50); };
        const open = () => page.evaluate((s) => $(s).length == 1, EDITING);
        await tap(4);
        assert.strictEqual((await strip()).pressed, 'true,true,true,true,false,true,true', 'a click unhighlights a segment');
        assert.ok(await open(), 'toggling a segment keeps the Card editor open');
        assert.ok(await page.evaluate((s) => document.activeElement == $(s).children('.edit')[0], EDITING), 'and the focus stays in the Card name');
        await tap(4);
        assert.strictEqual((await strip()).pressed, 'true,true,true,true,true,true,true', 'a second click highlights it again');
        await (await page.$$(SEG))[2].focus();
        await page.keyboard.press('Space');
        await sleep(50);
        assert.strictEqual((await strip()).pressed, 'true,true,false,true,true,true,true', 'the keyboard toggles a segment');
        assert.ok(await open(), 'and keeps the Card editor open');
        await tap(2);
        for (const i of [1, 2, 3, 4, 5, 6]) await tap(i);
        assert.strictEqual((await strip()).pressed, 'true,false,false,false,false,false,false', 'all but one unhighlighted');
        await tap(0);
        assert.strictEqual((await strip()).pressed, 'true,false,false,false,false,false,false', 'the last highlighted segment ignores a tap');
        await pick('Medium');
        assert.strictEqual((await strip()).shown, false, 'another Priority hides the week strip even with daily picked');
        await pick('Recurring');
        await page.select(EDITING + ' .sched-unit', 'daily');
        assert.strictEqual((await strip()).shown, true, 'and Recurring with daily picked shows it again');
        await page.select(EDITING + ' .sched-unit', 'months');
        assert.strictEqual((await strip()).shown, false, 'picking months hides the week strip');
        await page.select(EDITING + ' .sched-unit', 'daily');
        assert.strictEqual((await strip()).shown, true, 'and daily shows it again');
        await page.select(EDITING + ' .sched-unit', 'months');
        assert.strictEqual(await everyShown(), true, 'picking months shows it again');
        await page.select(EDITING + ' .sched-unit', 'weeks');

        // Clicking the line's words doesn't end editing either.
        const words = await page.evaluate((s) => { const r = $(s).find('.card-schedule')[0].getBoundingClientRect(); return { x: r.left + 3, y: r.top + r.height / 2 }; }, EDITING);
        await page.mouse.click(words.x, words.y);
        await sleep(50);
        assert.ok(await page.evaluate((s) => $(s).length == 1, EDITING), 'clicking the Schedule line keeps the Card editor open');

        // Weekly from a Wednesday, which today is: due today, it stays in To-Do.
        await setSchedule(1, 'weeks', '2028-02-02');
        await clickAway();
        let n = await saved('water plants');
        assert.strictEqual(n.priority, 'recurring');
        assert.deepStrictEqual(n.schedule, { every: 1, start: '2028-02-02', unit: 'weeks' }, 'the Schedule is saved');
        assert.deepStrictEqual(Object.keys(n.schedule), ['every', 'start', 'unit'], 'with its keys in order');
        assert.strictEqual(await slot('water plants'), null, 'no "Next:" outside Backlog');

        // A new Card due later moves to Backlog and shows "Next:".
        await addCard(WIP, 'pay rent');
        await pick('Recurring');
        await setSchedule(1, 'months', '2028-03-01');
        await clickAway();
        assert.strictEqual(await where('pay rent'), BACKLOG, 'due later, it moves to Backlog');
        assert.strictEqual((await saved('pay rent')).due, '2028-03-01');
        assert.match(await slot('pay rent'), NEXT('(Mar 1|1 Mar)'), 'it shows "Next: <date>"');

        // Editing the Schedule: "Next:" follows it.
        await edit('pay rent');
        assert.strictEqual(await scheduleShown(), true, 'a Recurring Card shows its Schedule line in the Card editor');
        assert.deepStrictEqual(await page.evaluate((s) => [$(s).find('.sched-every').val(), $(s).find('.sched-unit').val(), $(s).find('.sched-start').val()], EDITING),
            ['1', 'months', '2028-03-01'], 'filled with its Schedule');
        await setSchedule(2, 'weeks', '2028-02-27');
        await clickAway();
        assert.match(await slot('pay rent'), NEXT('(Feb 27|27 Feb)'), '"Next:" follows the new Schedule');

        // A daily Schedule: all seven Schedule days, due on the first one on or after the start.
        await addCard(TODO, 'stretch');
        await pick('Recurring');
        await page.select(EDITING + ' .sched-unit', 'daily');
        await page.$eval(EDITING + ' .sched-start', (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, '2028-02-20');
        await clickAway();
        n = await saved('stretch');
        assert.deepStrictEqual([n.schedule, n.due], [{ unit: 'daily', start: '2028-02-20', days: [true, true, true, true, true, true, true] }, '2028-02-23'], 'daily is saved with all seven days, due today');
        assert.strictEqual(await where('stretch'), TODO, 'due today, it stays in To-Do');
        await edit('stretch');
        assert.deepStrictEqual(await page.evaluate((s) => [$(s).find('.sched-unit').val(), $(s).find('.sched-start').val()], EDITING), ['daily', '2028-02-20'], 'reopening shows daily picked');
        assert.strictEqual(await everyShown(), false, 'with "Every [N]" hidden');
        await clickAway();

        // The week strip is saved with the Schedule: Mon to Thu, saved on a Saturday.
        await setClock(page, '2028-02-26 10:00');
        await addCard(TODO, 'standup');
        await pick('Recurring');
        await page.select(EDITING + ' .sched-unit', 'daily');
        await page.$eval(EDITING + ' .sched-start', (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, '2028-02-20');
        for (const i of [4, 5, 6]) await tap(i);
        await clickAway();
        const MON_THU = [true, true, true, true, false, false, false];
        n = await saved('standup');
        assert.deepStrictEqual([n.schedule.days, n.due], [MON_THU, '2028-02-28'], 'the strip is saved as the Schedule days, due on the next one');
        assert.strictEqual(await where('standup'), BACKLOG, 'a Mon to Thu routine saved on a Saturday waits in Backlog');
        assert.match(await slot('standup'), NEXT('(Feb 28|28 Feb)'), 'showing "Next: <Monday>"');
        await edit('standup');
        assert.strictEqual((await strip()).pressed, 'true,true,true,true,false,false,false', 'reopening shows Mon to Thu highlighted');
        await clickAway();
        await app.reload();
        await sleep(500);
        n = await saved('standup');
        assert.deepStrictEqual([n.schedule.days, n.due], [MON_THU, '2028-02-28'], 'the Schedule days survive a reload');
        await edit('standup');
        assert.strictEqual((await strip()).pressed, 'true,true,true,true,false,false,false', 'and the reloaded Card editor shows them');
        await clickAway();
        const weekFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-')), 'week.nbx');
        fs.writeFileSync(weekFile, await page.evaluate(() => decodeURIComponent(exportBoard().blob.replace(/^data:[^,]*,/, ''))));
        await edit('standup');
        await tap(4);
        await clickAway();
        assert.strictEqual((await saved('standup')).schedule.days[4], true, 'Friday is a Schedule day for now');
        await (await page.$('.config .imp-board-select')).uploadFile(weekFile);
        await page.waitForFunction(() => NB.board.lists.some((l) => l.notes.some((n) => n.text == 'standup' && n.schedule.days[4] === false)));
        assert.deepStrictEqual((await saved('standup')).schedule.days, MON_THU, 'the Schedule days survive an export and import');
        await edit('standup');
        assert.strictEqual((await strip()).pressed, 'true,true,true,true,false,false,false', 'and the imported Card editor shows them');
        await clickAway();

        // Highlighting Saturday on a Friday moves the Monday Due date to Saturday.
        await setClock(page, '2028-02-25 10:00');
        await edit('standup');
        await tap(5);
        await clickAway();
        n = await saved('standup');
        assert.deepStrictEqual([n.schedule.days[5], n.due], [true, '2028-02-26'], 'highlighting Saturday moves the Due date to Saturday');
        assert.match(await slot('standup'), NEXT('(Feb 26|26 Feb)'), 'and "Next:" follows');

        // A new start date moves it to the first Schedule day on or after it.
        await edit('standup');
        await page.$eval(EDITING + ' .sched-start', (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, '2028-03-05');
        await clickAway();
        n = await saved('standup');
        assert.deepStrictEqual([n.schedule.start, n.due], ['2028-03-05', '2028-03-06'], 'a new start date moves the Due date to the first Schedule day on or after it');

        // A Card that wasn't daily starts the strip with all seven days.
        await edit('pay rent');
        await page.select(EDITING + ' .sched-unit', 'daily');
        assert.strictEqual((await strip()).pressed, 'true,true,true,true,true,true,true', 'a Card that was not daily starts with all seven days');
        await page.select(EDITING + ' .sched-unit', 'weeks');
        await clickAway();

        // A saved Low Card in the Card editor has no Schedule line.
        await addCard(TODO, 'review week');
        await clickAway();
        await edit('review week');
        assert.strictEqual(await scheduleShown(), false, 'a Low Card in the Card editor has no Schedule line');
        await clickAway();

        // History keeps the Schedule and Due date: back-date the board, reload, and it's filed.
        await page.evaluate(() => { NB.board.day = '2028-02-22'; NB.storage.saveBoard(NB.board); });
        await app.reload();
        await sleep(500);
        const filed = await page.evaluate(() => {
            const e = NB.storage.getJson('history').find((e) => e.day == '2028-02-22');
            for (const l of e.lists) for (const n of l.notes) if (n.text == 'pay rent') return n;
        });
        assert.deepStrictEqual([filed.schedule, filed.due], [{ every: 2, start: '2028-02-27', unit: 'weeks' }, '2028-02-27'], 'History keeps them');
        assert.match(await slot('pay rent'), NEXT('(Feb 27|27 Feb)'), 'and "Next:" is back after a reload');

        // Another Priority drops the Schedule and Due date.
        const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-')), 'board.nbx');
        fs.writeFileSync(file, await page.evaluate(() => decodeURIComponent(exportBoard().blob.replace(/^data:[^,]*,/, ''))));
        await edit('pay rent');
        await pick('Critical');
        assert.strictEqual(await scheduleShown(), false, 'Critical hides the Schedule line');
        await clickAway();
        n = await saved('pay rent');
        assert.strictEqual(n.priority, 'critical');
        assert.ok(!('schedule' in n) && !('due' in n), 'no Schedule or Due date left: ' + JSON.stringify(n));
        assert.doesNotMatch(await slot('pay rent') || '', /Next/, 'no "Next:"');

        // Import the export: they come back.
        await (await page.$('.config .imp-board-select')).uploadFile(file);
        await page.waitForFunction(() => /Next/.test($('.wrap .board .wip-timer:visible').text()));
        n = await saved('pay rent');
        assert.deepStrictEqual([n.priority, n.schedule, n.due], ['recurring', { every: 2, start: '2028-02-27', unit: 'weeks' }, '2028-02-27'], 'kept through export and import');

        // Backlog is found by name, ignoring case, wherever it is.
        await page.evaluate(() => { const $l = $('.wrap .board .list').eq(0); setText($l.find('.head .text'), '  BackLOG '); saveBoard(); });
        await page.evaluate(() => $('.wrap .board .list').eq(0).find('.mov-list-r.full, .mov-list-r').first().click());
        await sleep(600);
        await settle(page);
        assert.deepStrictEqual((await lists()).map((t) => t.trim()), ['To-Do', 'BackLOG', 'WIP', 'Done']);
        await addCard(2, 'file taxes');
        await pick('Recurring');
        await setSchedule(12, 'months', '2028-04-15');
        await clickAway();
        assert.strictEqual(await where('file taxes'), 1, 'Backlog found by name, ignoring case');

        // With no Backlog, the Card goes to the first List.
        await page.evaluate(() => { const $l = $('.wrap .board .list').eq(1); setText($l.find('.head .text'), 'Someday'); saveBoard(); });
        await addCard(2, 'clean gutters');
        await pick('Recurring');
        await setSchedule(6, 'months', '2028-05-01');
        await clickAway();
        assert.strictEqual(await where('clean gutters'), 0, 'no Backlog: the first List');
        assert.match(await slot('clean gutters'), NEXT('(May 1|1 May)'), 'and it shows "Next:" there');

        // A Card in Done changed to Recurring keeps its XP; it goes back to
        // wait at the next Auto-submit, like any finished one.
        await addCard(WIP, 'oil hinges');
        await clickAway();
        await moveCard(page, WIP, await index(WIP, 'oil hinges'), 1);
        await settle(page);
        const xp = (await saved('oil hinges')).xp, total = await page.evaluate(() => XP.total());
        assert.ok(xp > 0, 'it earned XP in Done');
        await edit('oil hinges');
        await pick('Recurring');
        await setSchedule(1, 'weeks', '2028-03-01');
        await clickAway();
        n = await saved('oil hinges');
        assert.deepStrictEqual([n.priority, n.due, n.xp], ['recurring', '2028-03-01', xp], 'with its Due date and its XP unchanged');
        assert.strictEqual(await page.evaluate(() => XP.total()), total, 'the XP total is unchanged');
        await page.evaluate(() => { NB.board.day = '2028-02-21'; NB.storage.saveBoard(NB.board); }); // Feb 22 is filed already
        await app.reload();
        await sleep(500);
        assert.strictEqual(await where('oil hinges'), 0, 'at the Auto-submit it goes back to wait (no Backlog: the first List)');

        // A synced board stores a Schedule's keys alphabetically; opening and leaving a Late daily Card without a change leaves it Late.
        await addCard(TODO, 'late standup');
        await pick('Recurring');
        await page.select(EDITING + ' .sched-unit', 'daily');
        await clickAway();
        await page.evaluate(() => {
            const n = NB.board.lists.flatMap((l) => l.notes).find((x) => x.text == 'late standup');
            n.schedule = { days: n.schedule.days, start: n.schedule.start, unit: 'daily' };
            n.due = '2028-02-20';
            NB.storage.saveBoard(NB.board);
        });
        await app.reload();
        await sleep(500);
        await edit('late standup');
        await clickAway();
        assert.strictEqual((await saved('late standup')).due, '2028-02-20', 'a daily Schedule saved with the synced key order, unchanged, stays Late with its Due date');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
