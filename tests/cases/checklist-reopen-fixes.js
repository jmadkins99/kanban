// Two things a reload must not spoil. A resumed Play deck takes over the history
// entry it was left on instead of pushing another, so Back and EXIT don't leave
// stale deck entries. And reopening the Card editor on a saved Checklist sizes
// the box to all its Steps, so none are clipped before typing.
const assert = require('assert');
const { openApp, sleep, fakeClock, seedBoard, editCard, settle } = require('../lib');

const since = new Date(2028, 10, 15, 8).getTime();
const STEPS = ['shower', 'clean house', 'eat dinner', 'read', 'sleep'];
const LISTS = [
    { title: 'Backlog', notes: [] },
    { title: 'To-Do', notes: [] },
    { title: 'WIP', notes: [{ text: 'routine', priority: 'recurring', arrival: 1, schedule: { every: 1, start: '2028-11-01', unit: 'weeks' }, due: '2028-11-15', wip: since, checklist: STEPS, checklistId: 'r1' }] },
    { title: 'Done', notes: [] },
];

(async () => {
    const app = await openApp([fakeClock('2028-11-15 10:00', { freeze: true }), seedBoard({ id: 188, title: 'Reopen', lists: LISTS })], { demo: false });
    const { page } = app;
    await sleep(300);
    const reload = async () => { await app.reload(); await sleep(400); await settle(page); };
    const deckOpen = () => page.evaluate(() => !! $('.play-deck-layer:visible').length);
    const entries = () => page.evaluate(() => history.length);

    try {
        await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
        await reload();

        // The deck open on a Step card, then reloaded: resumed, with no entry added.
        await page.evaluate(() => $('.wrap .board .list').eq(2).find('.head .play-deck').click());
        await page.waitForFunction(() => $('.play-deck-layer:visible').length);
        await page.evaluate(() => pdStepSwipe('up'));
        await sleep(700);
        const before = await entries();
        await reload();
        assert.strictEqual(await deckOpen(), true, 'the deck resumes');
        assert.strictEqual(await entries(), before, 'a resumed deck pushes no history entry');
        await page.evaluate(() => $('.pd-exit').click());
        await sleep(300);
        assert.strictEqual(await deckOpen(), false, 'EXIT closes the resumed deck');
        assert.ok(await page.evaluate(() => ! (history.state && history.state.playDeck)), 'no deck entry is left under the board');

        // The saved Checklist reopens with its box sized to every Step.
        await reload();
        await editCard(page, await page.evaluate(() => {
            $('.wrap .board .card').filter((_, c) => $(c).find('.text').attr('_text') == 'routine').attr('data-under-test', '');
            return '[data-under-test]';
        }));
        const box = await page.evaluate(() => { const b = $('.card.in-editor .checklist-text')[0]; return { shown: b.offsetHeight > 0, clipped: b.scrollHeight - b.clientHeight, rows: b.clientHeight }; });
        assert.ok(box.shown, 'the box shows');
        assert.ok(box.clipped <= 1, 'no Step is clipped on open (hidden by ' + box.clipped + 'px)');
        console.log('PASS');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
