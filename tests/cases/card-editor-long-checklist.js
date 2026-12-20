// A long Checklist box stops at 35% of the screen height and scrolls inside
// itself. On a screen too short for the whole editor (393x520, a phone with
// the keyboard up), the editor scrolls instead of squeezing its parts: a daily
// Recurring Card with 17 Steps keeps its week strip 44px and Delete 48px.
const assert = require('assert');
const { openApp, sleep, editCard } = require('../lib');

(async () => {
    const app = await openApp(() => {});
    const { page } = app;
    await page.setViewport({ width: 393, height: 520, isMobile: true, hasTouch: true });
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
            const box = document.querySelector('.card.in-editor .checklist-text');
            const ed = document.querySelector('.card.in-editor');
            return { taller: ed.scrollHeight > ed.clientHeight, box: box.getBoundingClientRect().height, boxScrolls: box.scrollHeight > box.clientHeight, vh: innerHeight, week: h('.card-week'), del: h('.card-del') };
        });
        assert.ok(sizes.taller, 'the editor is taller than the screen, so this case can see squeezing');
        assert.strictEqual(sizes.week, 44 + 2, 'the week strip keeps its 44px buttons and 1px borders: ' + sizes.week);
        assert.strictEqual(sizes.del, 48, 'Delete keeps its 48px: ' + sizes.del);
        assert.ok(sizes.box <= sizes.vh * 0.35 + 0.5, 'the Checklist box stops at 35% of the screen height (' + sizes.vh * 0.35 + 'px): ' + sizes.box);
        assert.ok(sizes.boxScrolls, 'the Checklist box scrolls inside itself');
        await page.mouse.click(5, sizes.vh - 5);
        await page.waitForFunction((sel) => !$(sel).hasClass('editing'), { timeout: 5000 }, card)
            .catch(() => { throw new Error('a tap on the dimmed board below the editor closes it'); });
        console.log('PASS');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
