// A long Checklist makes the Card editor taller than the screen. It then
// scrolls instead of squeezing its parts: at iPhone 15 Pro size (393x852), a
// daily Recurring Card with 17 Steps keeps its week strip 44px and Delete 48px.
const assert = require('assert');
const { openApp, sleep, editCard } = require('../lib');

(async () => {
    const app = await openApp(() => {});
    const { page } = app;
    await page.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true });
    try {
        await page.evaluate(() => {
            const steps = Array.from({ length: 17 }, (_, i) => 'Step ' + (i + 1) + ': a made-up routine line that is long enough to wrap onto a second line');
            const days = [true, true, true, true, false, false, false];
            NB.board.lists[0].notes = [{ text: 'long routine', priority: 'recurring', schedule: { unit: 'daily', start: '2028-12-01', days }, checklist: steps }];
            NB.storage.saveBoard(NB.board);
        });
        await app.reload();
        await sleep(300);
        const card = '.wrap .board .list:nth-child(1) .card:nth-child(1)';
        await editCard(page, card);
        const sizes = await page.evaluate(() => {
            const h = (s) => document.querySelector('.card.in-editor ' + s).getBoundingClientRect().height;
            const ed = document.querySelector('.card.in-editor');
            return { week: h('.card-week'), del: h('.card-del'), taller: ed.scrollHeight > ed.clientHeight };
        });
        assert.ok(sizes.taller, 'the editor is taller than the screen, so it scrolls');
        assert.strictEqual(sizes.week, 44 + 2, 'the week strip keeps its 44px buttons and 1px borders: ' + sizes.week);
        assert.strictEqual(sizes.del, 48, 'Delete keeps its 48px: ' + sizes.del);
        console.log('PASS');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
