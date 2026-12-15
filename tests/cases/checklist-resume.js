// Reopening kanban (a reload, as when Safari or the tab was closed) while a
// Checklist Card's Step card was on screen goes straight back into the Play
// deck on that Card and Step. Closed on a Card's face, the board or the Card
// editor, it opens the board. EXIT and Back mean the next open shows the board,
// with the ticks kept, and a board redraw that closes the deck (as a remote sync
// does) doesn't count as leaving. With the Card gone from WIP, the board opens
// and its progress is gone. Checked on a phone and on a desktop screen.
const assert = require('assert');
const { openApp, sleep, fakeClock, seedBoard, editCard, settle } = require('../lib');

const since = new Date(2028, 10, 15, 8).getTime();
const SCHEDULE = { every: 1, start: '2028-11-01', unit: 'weeks' };
const STEPS = ['shower', 'clean house', 'eat dinner'];
const SIZES = [
    ['phone', { width: 390, height: 844, isMobile: true, hasTouch: true }],
    ['desktop', { width: 1280, height: 800 }],
];
const routine = (name, id, arrival) => ({ text: name, priority: 'recurring', arrival, schedule: SCHEDULE, due: '2028-11-15', wip: since, checklist: STEPS, checklistId: id });
const LISTS = [
    { title: 'Backlog', notes: [] },
    { title: 'To-Do', notes: [] },
    { title: 'WIP', notes: [routine('first', 'first', 1), routine('second', 'second', 2), routine('gone phone', 'gone phone', 3), routine('gone desktop', 'gone desktop', 4)] },
    { title: 'Done', notes: [] },
];

(async () => {
    const app = await openApp([fakeClock('2028-11-15 10:00', { freeze: true }), seedBoard({ id: 187, title: 'Resume', lists: LISTS })], { demo: false });
    const { page } = app;
    await sleep(300);

    const drag = async (dx, dy) => {
        const [x, y] = await page.evaluate(() => { const r = $('.pd-stage')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + 200]; });
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let i = 1; i <= 6; i++) { await page.mouse.move(x + dx * i / 6, y + dy * i / 6); await sleep(20); }
        await page.mouse.up();
        await sleep(550);
        await page.waitForFunction(() => !$('.pd-stepping').length); // the Step's motion has played out
    };
    const side = (dir) => drag(dir * Math.round(page.viewport().width * 0.4), 0);
    const up = () => drag(0, -120);
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('nullboard.checklist.187')));
    const deckOpen = () => page.evaluate(() => !! $('.play-deck-layer:visible').length);
    const where = () => page.evaluate(() => {
        if (! $('.play-deck-layer:visible').length) return 'board';
        const $s = $('.pd-active');
        return $(playDeck.cards[playDeck.index]).find('.text').attr('_text') + ': ' + ($s.hasClass('pd-step-open') ? $s.find('.pd-step').text() + ' / ' + $('.pd-count').text() : 'face');
    });
    const openDeck = async (name) => {
        await page.evaluate(() => $('.wrap .board .list').eq(2).find('.head .play-deck').click());
        await page.waitForFunction(() => $('.play-deck-layer:visible').length);
        const at = await page.evaluate((n) => playDeck.cards.findIndex((c) => $(c).find('.text').attr('_text') == n), name);
        for (let i = 0; i < at; i++) await side(-1);
    };
    const reload = async () => { await app.reload(); await sleep(400); await settle(page); };
    const exit = async () => { await page.evaluate(() => $('.pd-exit').click()); await sleep(100); };

    try {
        for (const [size, viewport] of SIZES) {
            await page.setViewport(viewport);
            await app.reload();
            await sleep(300);
            await page.evaluate(() => localStorage.removeItem('nullboard.checklist.187'));
            await reload();
            const at = (s) => size + ': ' + s;

            // On a Step card: the reload reopens the deck on that Card and Step.
            await openDeck('second');
            await up(); await up(); await up();
            assert.strictEqual(await where(), 'second: eat dinner / Step 3 of 3', at('on Step 3'));
            await reload();
            assert.strictEqual(await where(), 'second: eat dinner / Step 3 of 3', at('resumed on the same Card and Step'));
            assert.deepStrictEqual((await saved()).recs.second, { ticked: 2, open: true }, at('ticks kept'));

            // Sideways onto another Card's face, then reload: the board, and the Step still waits on its Card.
            await side(1); await up(); await drag(0, 120); // first has a record of its own, closed
            await side(-1);
            assert.strictEqual(await where(), 'second: eat dinner / Step 3 of 3', at('back on the Step'));
            await side(1);
            assert.strictEqual(await where(), 'first: face', at('on a neighbour\'s face'));
            await reload();
            assert.strictEqual(await where(), 'board', at('a face on screen after a Step card opens the board'));
            await openDeck('second');
            assert.strictEqual(await where(), 'second: eat dinner / Step 3 of 3', at('the Step is still there'));

            // Down to the face, then reload: the board.
            await drag(0, 120); await drag(0, 120); await drag(0, 120);
            assert.strictEqual(await where(), 'second: face', at('on the face'));
            await reload();
            assert.strictEqual(await where(), 'board', at('a face on screen opens the board'));

            // The board itself, and the Card editor, on screen: the board.
            await reload();
            assert.strictEqual(await where(), 'board', at('the board stays the board'));
            await openDeck('second');
            await up(); await up();
            await exit();
            await editCard(page, await page.evaluate(() => {
                $('[data-under-test]').removeAttr('data-under-test');
                $('.wrap .board .card').filter((_, c) => $(c).find('.text').attr('_text') == 'second').attr('data-under-test', '');
                return '[data-under-test]';
            }));
            await reload();
            assert.strictEqual(await where(), 'board', at('the editor on screen opens the board'));

            // EXIT: a reload opens the board, the ticks stay, and reopening the deck resumes the Step.
            await openDeck('second');
            assert.strictEqual(await where(), 'second: clean house / Step 2 of 3', at('Step 2 after the earlier tick'));
            await exit();
            assert.strictEqual((await saved()).showing, null, at('EXIT cleared the flag'));
            await reload();
            assert.strictEqual(await where(), 'board', at('after EXIT the board'));
            await openDeck('second');
            assert.strictEqual(await where(), 'second: clean house / Step 2 of 3', at('the deck still resumes the Step'));

            // Back: the same.
            await page.evaluate(() => history.back());
            await page.waitForFunction(() => ! $('.play-deck-layer:visible').length);
            await reload();
            assert.strictEqual(await where(), 'board', at('after Back the board'));
            await openDeck('second');
            assert.strictEqual(await where(), 'second: clean house / Step 2 of 3', at('after Back the deck still resumes the Step'));

            // A redraw that closes the deck (a remote sync's) is not leaving.
            await page.evaluate(() => openBoard(NB.board.id));
            await page.waitForFunction(() => ! $('.play-deck-layer:visible').length);
            assert.strictEqual((await saved()).showing, 'second', at('the flag survives the redraw'));
            await reload();
            assert.strictEqual(await where(), 'second: clean house / Step 2 of 3', at('resumed after a redraw'));

            // The Card gone from WIP: the board opens and its progress is gone.
            const gone = 'gone ' + size;
            await exit();
            await openDeck(gone);
            await up();
            assert.strictEqual((await saved()).showing, gone, at('showing the Card to lose'));
            await page.evaluate((n) => { $('.wrap .board .card').filter((_, c) => $(c).find('.text').attr('_text') == n).remove(); saveBoard(); }, gone);
            await reload();
            assert.strictEqual(await where(), 'board', at('a Card gone from WIP opens the board'));
            assert.ok(! (gone in (await saved()).recs), at('its progress is gone'));
            assert.strictEqual((await saved()).showing, null, at('and nothing is showing'));
            assert.ok('second' in (await saved()).recs, at('other Cards keep theirs'));
        }
        assert.deepStrictEqual(app.errors, [], 'no page errors');
        console.log('PASS  checklist-resume');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error('FAIL  checklist-resume:', e.stack); process.exit(1); });
