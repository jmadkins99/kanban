// A long Checklist box stops at 35% of the screen height and scrolls inside
// itself, at iPhone 15 Pro size (393x852), and a tap on the dimmed board below
// the editor closes it. On a screen too short for the whole editor (393x520, a
// phone with the keyboard up), the editor scrolls instead of squeezing its
// parts: a daily Recurring Card with 17 Steps keeps its week strip 44px and
// Delete 48px.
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
        const measure = () => page.evaluate(() => {
            const h = (s) => document.querySelector('.card.in-editor ' + s).getBoundingClientRect().height;
            const box = document.querySelector('.card.in-editor .checklist-text');
            const ed = document.querySelector('.card.in-editor');
            return { taller: ed.scrollHeight > ed.clientHeight, box: box.getBoundingClientRect().height, boxScrolls: box.scrollHeight > box.clientHeight, vh: innerHeight, week: h('.card-week'), del: h('.card-del') };
        });

        await editCard(page, card);
        const tall = await measure();
        assert.ok(tall.box <= tall.vh * 0.35 + 0.5, 'the Checklist box stops at 35% of the screen height (' + tall.vh * 0.35 + 'px): ' + tall.box);
        assert.ok(tall.boxScrolls, 'the Checklist box scrolls inside itself');
        await page.mouse.click(5, tall.vh - 5);
        await page.waitForFunction((sel) => !$(sel).hasClass('editing'), { timeout: 5000 }, card)
            .catch(() => { throw new Error('a tap on the dimmed board below the editor closes it'); });

        await page.setViewport({ width: 393, height: 520, isMobile: true, hasTouch: true });
        await sleep(200);
        await editCard(page, card);
        const short = await measure();
        assert.ok(short.taller, 'the editor is taller than the screen, so this case can see squeezing');
        assert.strictEqual(short.week, 44 + 2, 'the week strip keeps its 44px buttons and 1px borders: ' + short.week);
        assert.strictEqual(short.del, 48, 'Delete keeps its 48px: ' + short.del);
        console.log('PASS');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
