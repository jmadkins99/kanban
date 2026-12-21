// A Card typed in the Card editor saves when the page goes away with the
// editor still open: hidden (a phone switching apps, which may then throw
// the tab away) or unloaded. Before, only a tap outside, Enter, Tab, Esc or
// Back saved it, and a page reloaded mid-edit lost the Card. Each save is
// traced as `card saved` with the Card's first 40 characters.
const assert = require('assert');
const { openApp, sleep } = require('../lib');

const TEXT = 'kanban: a long card typed on the touch screen before switching apps';

(async () => {
    const app = await openApp(() => {});
    const { page } = app;

    const onBoard = (t) => page.evaluate((t) => NB.board.lists.some((l) => l.notes.some((n) => n.text == t)), t);
    const traced = () => page.evaluate(() => AutoTrace.read().filter((e) => e.ev == 'card saved').map((e) => e.text));
    const typeNewCard = async (text) => {
        await page.evaluate(() => $('.wrap .board .list').eq(0).find('.add-card').click());
        await sleep(100);
        await page.keyboard.type(text);
    };

    try {
        await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
        await app.reload();
        await sleep(300);

        // Hidden, then thrown away and opened again: the Card is there.
        await typeNewCard(TEXT);
        await page.evaluate(() => {
            Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
            Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
            document.dispatchEvent(new Event('visibilitychange'));
        });
        assert.strictEqual(await page.evaluate(() => $('.wrap .board .card.in-editor').length), 0, 'hiding the page closes the editor');
        await app.reload();
        assert.ok(await onBoard(TEXT), 'the Card typed before the page was hidden is on the board after a reload');
        assert.deepStrictEqual(await traced(), [TEXT.slice(0, 40)], 'its save is traced, with its first 40 characters');

        // Reloaded straight away (pagehide only): the Card is there too.
        await typeNewCard('typed, then reloaded');
        await app.reload();
        assert.ok(await onBoard('typed, then reloaded'), 'the Card typed before a reload is on the board');

        // An empty new Card is still dropped, not saved.
        const count = () => page.evaluate(() => NB.board.lists[0].notes.length);
        const before = await count();
        await typeNewCard('');
        await app.reload();
        assert.strictEqual(await count(), before, 'an empty new Card is not saved');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
