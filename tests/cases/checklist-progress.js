// A Checklist Card's progress is kept on this device, in localStorage under the
// board, and survives a reload. Swiping sideways away and back, closing and
// reopening the deck, and a reload all land on the same Step card; down from
// Step 1 to the face is remembered, so the Card then lands on its face. A Card
// moved to Done from the board's Card menu loses its progress, and so does one
// whose Checklist is edited. Nothing about it is in the saved board, so it
// doesn't sync. Checked on a phone and on a desktop screen.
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
const NAMES = [];
const WIP = [];
SIZES.forEach(([size]) => ['moved', 'edited', 'kept'].forEach((k) => {
    NAMES.push(`${k} ${size}`);
    WIP.push(routine(`${k} ${size}`, `${k}-${size}`, WIP.length + 1));
}));
const LISTS = [
    { title: 'Backlog', notes: [] },
    { title: 'To-Do', notes: [] },
    { title: 'WIP', notes: WIP },
    { title: 'Done', notes: [] },
];

(async () => {
    const app = await openApp([fakeClock('2028-11-15 10:00', { freeze: true }), seedBoard({ id: 186, title: 'Progress', lists: LISTS })], { demo: false });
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
    const down = () => drag(0, 120);
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('nullboard.checklist.186')));
    const shown = () => page.evaluate(() => { const $s = $('.pd-active'); return $s.hasClass('pd-step-open') ? $s.find('.pd-step').text() : 'face'; });
    const openDeck = async (name) => {
        await page.evaluate(() => $('.wrap .board .list').eq(2).find('.head .play-deck').click());
        await page.waitForFunction(() => $('.play-deck-layer:visible').length);
        const at = await page.evaluate((n) => playDeck.cards.findIndex((c) => $(c).find('.text').attr('_text') == n), name);
        for (let i = 0; i < at; i++) await side(-1);
    };
    const clickAway = async () => { await page.mouse.click(5, await page.evaluate(() => innerHeight - 5)); await sleep(50); await settle(page); };
    const exit = async () => { await page.evaluate(() => $('.pd-exit').click()); await sleep(100); };

    try {
        for (const [size, viewport] of SIZES) {
            await page.setViewport(viewport);
            await app.reload();
            await sleep(300);
            const at = (s) => size + ': ' + s;
            const moved = 'moved ' + size, edited = 'edited ' + size, kept = 'kept ' + size;

            // Up three times (open, tick, tick): Step 3 shown, two ticked, kept and showing.
            await openDeck(kept);
            await up(); await up(); await up();
            assert.strictEqual(await shown(), STEPS[2], at('Step 3'));
            const own = async () => { const st = await saved(); return { rec: st.recs['kept-' + size], showing: st.showing }; };
            assert.deepStrictEqual(await own(), { rec: { ticked: 2, open: true }, showing: 'kept-' + size }, at('written at once'));

            // Sideways away and back shows the same Step.
            const away = await page.evaluate(() => playDeck.index == playDeck.cards.length - 1 ? 1 : -1);
            await side(away);
            assert.strictEqual(await shown(), 'face', at('the next Card, on its face'));
            await side(-away);
            assert.strictEqual(await shown(), STEPS[2], at('back on the same Step'));

            // EXIT, then reopen: the same Step; the flag went but the ticks stayed.
            await exit();
            assert.deepStrictEqual(await own(), { rec: { ticked: 2, open: true }, showing: null }, at('EXIT clears only the flag'));
            await openDeck(kept);
            assert.strictEqual(await shown(), STEPS[2], at('reopened on the same Step'));

            // A reload, then reopen: the same Step again.
            await exit();
            await app.reload();
            await sleep(300);
            await openDeck(kept);
            assert.strictEqual(await shown(), STEPS[2], at('after a reload, the same Step'));

            // Down to the face is remembered.
            await down(); await down(); await down();
            assert.strictEqual(await shown(), 'face', at('back on the face'));
            await exit();
            await openDeck(kept);
            assert.strictEqual(await shown(), 'face', at('lands on its face'));
            await up();
            assert.strictEqual(await shown(), STEPS[0], at('up opens Step 1 again'));
            await up();
            await exit();

            // Moved to Done from the board's Card menu: its progress goes, the other Card's stays.
            await openDeck(moved);
            await up();
            await exit();
            assert.ok(('moved-' + size) in (await saved()).recs, at('it has progress'));
            await page.evaluate((n) => { const $c = $('.wrap .board .card').filter((_, c) => $(c).find('.text').attr('_text') == n); $c.find('.text').trigger('click'); $c.find('[data-cm=right]').click(); }, moved);
            await sleep(100);
            let st = await saved();
            assert.deepStrictEqual(Object.keys(st.recs).filter((k) => k.endsWith(size)).sort(), ['kept-' + size], at('Done drops its progress only'));

            // Editing its Checklist drops its progress.
            await openDeck(edited);
            await up();
            await exit();
            assert.ok(('edited-' + size) in (await saved()).recs, at('it has progress'));
            await editCard(page, await page.evaluate((n) => {
                $('[data-under-test]').removeAttr('data-under-test');
                $('.wrap .board .card').filter((_, c) => $(c).find('.text').attr('_text') == n).attr('data-under-test', '');
                return '[data-under-test]';
            }, edited));
            await page.click('[role=dialog][aria-label="Card editor"] .checklist-text');
            await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
            await page.keyboard.type(' now');
            await clickAway();
            await settle(page);
            st = await saved();
            assert.deepStrictEqual(Object.keys(st.recs).filter((k) => k.endsWith(size)).sort(), ['kept-' + size], at('an edit drops its progress'));

            // Nothing of it rides on the saved board.
            const board = await page.evaluate(() => JSON.stringify(NB.board));
            assert.ok(!/ticked|"open"|showing/.test(board), at('the board holds no progress'));
        }
        assert.deepStrictEqual(app.errors, [], 'no page errors');
        console.log('PASS  checklist-progress');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error('FAIL  checklist-progress:', e.stack); process.exit(1); });
