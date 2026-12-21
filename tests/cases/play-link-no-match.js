// A Play link that matches no Card opens the board as usual, with a short
// message naming what was looked for (underscores read as spaces). The message
// goes away by itself, and the address loses its `play` parameter.
const assert = require('assert');
const { openApp, sleep, fakeClock, seedBoard, settle, advanceClock } = require('../lib');

(async () => {
    const lists = [{ title: 'Backlog', notes: [{ text: 'Office routine' }] }, { title: 'To-Do', notes: [] }, { title: 'WIP', notes: [{ text: 'first', wip: 1 }] }, { title: 'Done', notes: [] }];
    const app = await openApp([fakeClock('2028-11-15 10:00', { freeze: true }), seedBoard({ id: 228, title: 'Link', lists })], { demo: false, query: '?play=office_routine_2' });
    try {
        await sleep(300);
        await settle(app.page);
        const page = app.page;
        const message = () => page.evaluate(() => { const e = $('.flash:visible'); return e.length ? e.text() : null; });

        assert.ok(await page.evaluate(() => $('.wrap .board').is(':visible')), 'the board shows');
        assert.strictEqual(await message(), "No Card named 'office routine 2'", 'the message names what was looked for');
        assert.strictEqual(await page.evaluate(() => location.search), '', 'the play parameter is gone');

        await advanceClock(page, 2000);
        await sleep(400);
        assert.notStrictEqual(await message(), null, 'still there after 2 s');
        await advanceClock(page, 6000);
        await sleep(400);
        assert.strictEqual(await message(), null, 'gone by itself after 8 s');
        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
    console.log('PASS  play-link-no-match');
})().catch((e) => { console.error('FAIL  play-link-no-match:', e.stack); process.exit(1); });
