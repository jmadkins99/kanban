// The board's head shows today's date, like "Sunday, December 13th". A click
// on it doesn't edit it, and it turns over to the next day at midnight
// without a reload.
const assert = require('assert');
const { openApp, sleep, fakeClock, setClock } = require('../lib');

const HEAD = '.wrap .board > .head';

(async () => {
    const app = await openApp(fakeClock('2026-12-13 23:59:58', { freeze: true }));
    const { page } = app;
    try {
        const shown = () => page.$eval(HEAD + ' .text', (e) => e.textContent);
        const showsSoon = async (want, what) => {
            await page.waitForFunction((h, want) => $(h + ' .text').text() == want, { timeout: 3000 }, HEAD, want).catch(() => {});
            assert.strictEqual(await shown(), want, what);
        };

        await showsSoon('Sunday, December 13th', "the board's head is today's date");

        await page.click(HEAD + ' .text');
        await sleep(100);
        assert.deepStrictEqual(await page.evaluate((h) => [$(h).hasClass('editing'), $(h).find('.edit').length], HEAD),
            [false, 0], "a click on the date doesn't edit it");

        await page.evaluate(() => { window.notReloaded = true; });
        await setClock(page, '2026-12-14 00:00:01', { freeze: true });
        await showsSoon('Monday, December 14th', 'it turns over at midnight');
        assert.strictEqual(await page.evaluate(() => window.notReloaded), true, 'without a reload');

        // Each ordinal suffix, the teens included.
        for (const [at, want] of [
            ['2026-12-01', 'Tuesday, December 1st'], ['2026-12-02', 'Wednesday, December 2nd'],
            ['2026-12-03', 'Thursday, December 3rd'], ['2026-12-04', 'Friday, December 4th'],
            ['2026-12-11', 'Friday, December 11th'], ['2026-12-12', 'Saturday, December 12th'],
            ['2026-12-21', 'Monday, December 21st'], ['2026-12-22', 'Tuesday, December 22nd'],
            ['2026-12-23', 'Wednesday, December 23rd'], ['2027-03-31', 'Wednesday, March 31st'],
        ]) {
            await setClock(page, at + ' 12:00', { freeze: true });
            await showsSoon(want, at);
        }

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
