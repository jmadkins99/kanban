// A Recurring Card can carry a Checklist, typed in the Card editor: "Add
// checklist" sits under the Schedule line while Recurring is picked, and
// ticking it opens a box where each line is a Step. Enter starts a line; Tab,
// Esc, a tap outside and Back save and close. Unticking, an empty box or a
// Priority other than Recurring removes the Checklist. The board's Cards show
// nothing of it. Checked at phone and desktop sizes.
const assert = require('assert');
const { openApp, settle, sleep, editCard, pickPriority } = require('../lib');

const EDITOR = '[role=dialog][aria-label="Card editor"]';
const SIZES = [
    ['phone', { width: 390, height: 844, isMobile: true, hasTouch: true }],
    ['desktop', { width: 1280, height: 1000 }],
];

(async () => {
    const app = await openApp(() => {});
    const { page } = app;

    const editorOpen = () => page.evaluate((sel) => $(sel).is(':visible'), EDITOR);
    const meta = (name) => page.evaluate((name) => {
        const n = NB.board.lists.flatMap((l) => l.notes).find((n) => n.text == name);
        return n && { checklist: n.checklist, checklistId: n.checklistId };
    }, name);
    const clickAway = async () => { await page.mouse.click(5, await page.evaluate(() => innerHeight - 5)); await sleep(50); await settle(page); };
    const key = async (k) => { await page.keyboard.press(k); await sleep(100); await settle(page); };
    const boxOf = () => page.evaluate((sel) => {
        const $b = $(sel).find('.checklist-text'), $c = $(sel).find('.checklist-on');
        return { tick: $c.is(':visible'), ticked: $c.prop('checked'), box: $b.is(':visible'), value: $b.val() };
    }, EDITOR);
    const tick = async () => { await page.click(EDITOR + ' .checklist-on'); await sleep(50); };

    try {
        for (const [size, viewport] of SIZES) {
            await page.setViewport(viewport);
            await app.reload();
            await sleep(300);
            const name = 'evening routine ' + size;
            const card = () => page.evaluate((name) => {
                $('[data-under-test]').removeAttr('data-under-test');
                $('.wrap .board .card').filter((_, c) => $(c).find('.text').text() == name).attr('data-under-test', '');
                return '[data-under-test]';
            }, name);
            const reopen = async () => { await editCard(page, await card()); assert.strictEqual(await editorOpen(), true, size + ': the editor opens'); };

            // Only Recurring has it: off by default, under the Schedule line.
            await page.evaluate(() => $('.wrap .board .list').eq(0).find('.add-card').click());
            await sleep(100);
            await page.keyboard.type(name);
            assert.strictEqual((await boxOf()).tick, false, size + ': no "Add checklist" for Low');
            await pickPriority(page, '.in-editor', 'recurring');
            assert.deepStrictEqual(await boxOf(), { tick: true, ticked: false, box: false, value: '' }, size + ': "Add checklist" shows unticked, with no box');
            const under = await page.evaluate((sel) => $(sel).find('.checklist-on').closest('.card-checklist')[0].getBoundingClientRect().top >=
                $(sel).find('.card-schedule')[0].getBoundingClientRect().bottom - 1, EDITOR);
            assert.ok(under, size + ': under the Schedule line');
            await pickPriority(page, '.in-editor', 'critical');
            assert.strictEqual((await boxOf()).tick, false, size + ': hidden for Critical');
            await pickPriority(page, '.in-editor', 'medium');
            assert.strictEqual((await boxOf()).tick, false, size + ': hidden for Medium');
            await pickPriority(page, '.in-editor', 'recurring');

            // Ticking opens the box; it grows with its lines; Enter adds a line.
            await tick();
            assert.deepStrictEqual(await boxOf(), { tick: true, ticked: true, box: true, value: '' }, size + ': ticking opens the box');
            const h0 = await page.evaluate((sel) => $(sel).find('.checklist-text').outerHeight(), EDITOR);
            await page.keyboard.type('  shower ');
            await page.keyboard.press('Enter');
            await page.keyboard.type('clean house');
            await page.keyboard.press('Enter');
            await page.keyboard.press('Enter');
            await page.keyboard.type('eat dinner');
            await page.keyboard.press('Enter');
            await page.keyboard.type('read');
            await page.keyboard.press('Enter');
            await page.keyboard.type('sleep');
            await sleep(100);
            assert.strictEqual(await editorOpen(), true, size + ': Enter in the box does not close the editor');
            const h1 = await page.evaluate((sel) => $(sel).find('.checklist-text').outerHeight(), EDITOR);
            assert.ok(h1 > h0 + 40, size + ': the box grows with its lines: ' + h0 + ' to ' + h1);

            // Tab saves and closes: Steps trimmed, blank lines dropped, with an id.
            await key('Tab');
            assert.strictEqual(await editorOpen(), false, size + ': Tab closes the editor');
            const first = await meta(name);
            assert.deepStrictEqual(first.checklist, ['shower', 'clean house', 'eat dinner', 'read', 'sleep'], size + ': saved Steps');
            assert.ok(typeof first.checklistId == 'string' && first.checklistId.length, size + ': saved with an id');

            // The board's Card shows nothing of it.
            const board = await page.evaluate(async (sel) => {
                const $c = $(sel);
                return { text: $c.find('.text').text(), shown: $c.find('.card-checklist, .checklist-text, .checklist-on').filter(':visible').length };
            }, await card());
            assert.deepStrictEqual(board, { text: name, shown: 0 }, size + ': the board shows nothing of it');

            // It reopens ticked, one Step per line; saving unchanged keeps the id.
            await reopen();
            assert.deepStrictEqual(await boxOf(), { tick: true, ticked: true, box: true, value: 'shower\nclean house\neat dinner\nread\nsleep' }, size + ': reopens as typed');
            await key('Escape');
            assert.strictEqual(await editorOpen(), false, size + ': Esc closes the editor');
            assert.deepStrictEqual(await meta(name), first, size + ': the same Steps keep the id');

            // Spaces and blank lines around the same Steps are still the same Steps.
            await reopen();
            await page.click(EDITOR + ' .checklist-text');
            await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
            await page.keyboard.type('  \n\n');
            await clickAway();
            assert.strictEqual(await editorOpen(), false, size + ': a tap outside closes the editor');
            assert.deepStrictEqual(await meta(name), first, size + ': stray blanks keep the id');

            // A changed Step saves with a new id, by a tap outside and by Back.
            await reopen();
            await page.click(EDITOR + ' .checklist-text');
            await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
            await page.keyboard.type(' well');
            await clickAway();
            const second = await meta(name);
            assert.deepStrictEqual(second.checklist, ['shower', 'clean house', 'eat dinner', 'read', 'sleep well'], size + ': a tap outside saves the edit');
            assert.notStrictEqual(second.checklistId, first.checklistId, size + ': the id is new');

            await reopen();
            await page.click(EDITOR + ' .checklist-text');
            await page.keyboard.down('Control'); await page.keyboard.press('Home'); await page.keyboard.up('Control');
            await page.keyboard.type('x');
            await page.evaluate(() => history.back());
            await sleep(200);
            await settle(page);
            assert.strictEqual(await editorOpen(), false, size + ': Back closes the editor');
            assert.strictEqual((await meta(name)).checklist[0], 'xshower', size + ': Back saves the edit');

            // Unticking removes it, ids included.
            await reopen();
            await tick();
            assert.strictEqual((await boxOf()).box, false, size + ': unticking closes the box');
            await clickAway();
            assert.deepStrictEqual(await meta(name), {}, size + ': unticking removes it');

            // Ticked with an empty box is none.
            await reopen();
            assert.strictEqual((await boxOf()).ticked, false, size + ': it reopens unticked');
            await tick();
            await clickAway();
            assert.deepStrictEqual(await meta(name), {}, size + ': an empty box is no Checklist');

            // Clearing the box removes it.
            await reopen();
            await tick();
            await page.keyboard.type('a\nb');
            await clickAway();
            assert.deepStrictEqual((await meta(name)).checklist, ['a', 'b']);
            await reopen();
            await page.click(EDITOR + ' .checklist-text');
            await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
            await page.keyboard.press('Backspace');
            await clickAway();
            assert.deepStrictEqual(await meta(name), {}, size + ': clearing the box removes it');

            // Leaving Recurring removes it.
            await reopen();
            await tick();
            await page.keyboard.type('a\nb');
            await clickAway();
            assert.deepStrictEqual((await meta(name)).checklist, ['a', 'b']);
            await reopen();
            await pickPriority(page, '.in-editor', 'critical');
            await clickAway();
            assert.deepStrictEqual(await meta(name), {}, size + ': a Priority change removes it');
        }

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
