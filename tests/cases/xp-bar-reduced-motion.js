// XP bar: a level-up fills the bar to the end and then grows from empty, but
// with reduced motion on there is no fill animation to wait for, so the fill
// must show the progress into the new level straight away, not stay at 100%.
const assert = require('assert');
const { openApp, moveCard } = require('../lib');

(async () => {
    const app = await openApp(() => {});
    const { page } = app;

    const fill = () => page.evaluate(() => $('.xp-bar').css('--xp-pct').trim());
    const toDone = (from) => moveCard(page, from, 0, 2 - from);

    try {
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        await page.evaluate(() => { setText($('.wrap .board .list').eq(2).find('.head .text'), 'Done'); saveBoard(); });
        for (let i = 0; i < 5; i++) await toDone(0);
        assert.strictEqual(await page.evaluate(() => $('.xp-bar__text').text()), 'Lvl 2, XP 1,000/11,730, 8%');
        assert.ok(parseFloat(await fill()) > 8 && parseFloat(await fill()) < 8.6, 'fill shows the progress into level 2: ' + await fill());

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
