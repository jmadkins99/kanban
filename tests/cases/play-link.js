// Opening the app at a Play link, ?play=<name>, finds the Card whose whole Name
// matches (underscores for spaces, any case), moves it to WIP as a Card menu
// move does, and opens the Play deck on it. A Card already in WIP stays where
// it is with its timer running; a Card from Done gives up its XP; with several
// matches WIP wins, then To-Do, then Backlog, then Done. No match leaves the
// board as usual. Afterwards the address has no `play`, a reload resumes the
// deck, and the move can be undone.
// Cards are saved as `notes`, Nullboard's name, so old boards, History days and export files load without a migration.
const assert = require('assert');
const { openApp, sleep, fakeClock, seedBoard, settle } = require('../lib');

const NOW = new Date(2028, 10, 15, 10).getTime();
const HOUR = 3600 * 1000;
const SCHEDULE = { every: 1, start: '2028-11-01', unit: 'weeks' };
const STEPS = ['shower', 'clean house'];
const card = (text, extra) => Object.assign({ text, priority: 'recurring', arrival: 1, schedule: SCHEDULE, due: '2028-11-20' }, extra);
const inWip = (text, arrival, extra) => card(text, Object.assign({ arrival, wip: NOW - HOUR }, extra));
const lists = (backlog, todo, wip, done) => [
    { title: 'Backlog', notes: backlog }, { title: 'To-Do', notes: todo }, { title: 'WIP', notes: wip }, { title: 'Done', notes: done },
];

(async () => {
    const run = async (query, board, check) => {
        const app = await openApp([fakeClock('2028-11-15 10:00', { freeze: true }), seedBoard({ id: 226, title: 'Link', lists: board })], { demo: false, query });
        try {
            await sleep(300);
            await settle(app.page);
            const page = app.page;
            const names = (i) => page.evaluate((i) => $('.wrap .board .list').eq(i).find('.card').map((_, c) => getText($(c).find('.text'))).get(), i);
            const deckOn = () => page.evaluate(() => $('.play-deck-layer:visible').length ? getText($(playDeck.cards[playDeck.index]).find('.text')) : null);
            const saved = (text) => page.evaluate((t) => { for (const l of NB.board.lists) for (const n of l.notes) if (n.text == t) return JSON.parse(JSON.stringify(n)); return null; }, text);
            const search = () => page.evaluate(() => location.search);
            await check({ page, app, names, deckOn, saved, search });
            assert.deepStrictEqual(app.errors, [], 'no page errors');
        } finally {
            await app.close();
        }
    };

    // A Card in Backlog moves to the end of WIP's order and the deck opens on it; the address is clean and Undo takes it back.
    await run('?play=office_routine', lists(
        [card('Office routine', { checklist: STEPS, checklistId: 'office' })], [],
        [inWip('first', 1), inWip('second', 2)], []), async ({ page, app, names, deckOn, saved, search }) => {
        assert.deepStrictEqual(await names(2), ['first', 'second', 'Office routine'], 'in WIP at its usual place');
        assert.deepStrictEqual(await names(0), [], 'gone from Backlog');
        assert.strictEqual(await deckOn(), 'Office routine', 'the deck opens on it');
        assert.strictEqual(await page.evaluate(() => playDeck.index), 2, 'at its place in WIP, not WIP\'s top');
        assert.strictEqual((await saved('Office routine')).wip, NOW, 'its WIP timer started');
        assert.strictEqual((await saved('Office routine')).arrival, NOW, 'and it arrived now');
        assert.strictEqual(await search(), '', 'the play parameter is gone');

        // A reload resumes the deck where it is, rather than handling a link again.
        await app.reload();
        assert.strictEqual(await deckOn(), 'Office routine', 'a reload reopens the deck on it');
        assert.deepStrictEqual(await names(2), ['first', 'second', 'Office routine'], 'and moves nothing');

        await page.evaluate(() => $('.pd-exit').click());
        await sleep(100);
        await page.evaluate(() => undoBoard());
        assert.deepStrictEqual(await names(0), ['Office routine'], 'Undo puts it back in Backlog');
        assert.deepStrictEqual(await names(2), ['first', 'second'], 'and out of WIP');
    });

    // A Card in Done moves to WIP and gives up its XP.
    await run('?play=Done_one', lists([], [], [inWip('first', 1)], [card('Done one', { xp: 5000, xpId: 'x1', wip: undefined })]), async ({ names, deckOn, saved }) => {
        assert.deepStrictEqual(await names(2), ['first', 'Done one'], 'moved to WIP');
        assert.deepStrictEqual(await names(3), [], 'gone from Done');
        assert.strictEqual(await deckOn(), 'Done one', 'the deck opens on it');
        const n = await saved('Done one');
        assert.ok(!('xp' in n) && !('xpId' in n), 'it gave up its XP');
    });

    // A Card already in WIP stays, its timer keeps running and the deck opens on it, not on WIP's top.
    await run('?play=second', lists([], [], [inWip('first', 1), inWip('second', 2, { wip: NOW - 5 * HOUR }), inWip('third', 3)], []), async ({ page, names, deckOn, saved }) => {
        assert.deepStrictEqual(await names(2), ['first', 'second', 'third'], 'WIP is as it was');
        assert.strictEqual(await deckOn(), 'second', 'the deck opens on it');
        assert.strictEqual(await page.evaluate(() => playDeck.index), 1, 'at its place');
        const n = await saved('second');
        assert.strictEqual(n.wip, NOW - 5 * HOUR, 'its WIP timer is not reset');
        assert.strictEqual(n.arrival, 2, 'and it did not arrive again');
    });

    // Several matches, in any case: WIP wins over To-Do and Done.
    await run('?play=same', lists([], [card('SAME')], [inWip('Same', 1)], [card('same')]), async ({ names, deckOn }) => {
        assert.strictEqual(await deckOn(), 'Same', 'the WIP copy');
        assert.deepStrictEqual(await names(1), ['SAME'], 'To-Do copy stays');
        assert.deepStrictEqual(await names(3), ['same'], 'Done copy stays');
    });

    // Without one in WIP, To-Do wins over Backlog and Done.
    await run('?play=same', lists([card('same')], [card('Same')], [inWip('other', 1)], [card('same')]), async ({ names, deckOn }) => {
        assert.deepStrictEqual(await names(2), ['other', 'Same'], 'the To-Do copy moved');
        assert.strictEqual(await deckOn(), 'Same', 'the deck opens on it');
        assert.deepStrictEqual(await names(0), ['same'], 'Backlog copy stays');
        assert.deepStrictEqual(await names(3), ['same'], 'Done copy stays');
    });

    // No match: the board as usual, nothing moved, the parameter gone.
    await run('?play=nothing_like_it', lists([card('Office routine')], [], [inWip('first', 1)], []), async ({ page, names, deckOn, search }) => {
        assert.strictEqual(await deckOn(), null, 'no deck');
        assert.deepStrictEqual(await names(0), ['Office routine'], 'nothing moved');
        assert.deepStrictEqual(await names(2), ['first']);
        assert.strictEqual(await search(), '', 'the play parameter is gone');
        assert.ok(await page.evaluate(() => $('.wrap .board').is(':visible')), 'the board shows');
    });

    console.log('PASS  play-link');
})().catch((e) => { console.error('FAIL  play-link:', e.stack); process.exit(1); });
