// The Step list: on the first Card in the Play deck, with its Step card open, a
// right drag opens a read-only sheet of the whole Checklist, the current Step
// centred and the Steps before it dimmed. A vertical drag on it never ticks a
// Step, a left drag closes it back on the same Step card, and a right drag on
// the second Card still moves to the first. A tap on a Step turns the sheet into
// a plain-text box, with Cancel and Save: Save with no change keeps the place, an
// empty box is refused, and a changed Checklist is saved to the Card and starts
// over on Step 1. Checked on a phone.
const assert = require('assert');
const { openApp, sleep, settle, fakeClock, seedBoard, editCard, clickAway } = require('../lib');

const since = new Date(2028, 10, 15, 8).getTime();
const SCHEDULE = { every: 1, start: '2028-11-01', unit: 'weeks' };
const STEPS = Array.from({ length: 18 }, (_, i) => 'step number ' + (i + 1));
const LISTS = [
    { title: 'Backlog', notes: [] },
    { title: 'To-Do', notes: [] },
    { title: 'WIP', notes: [
        { text: 'Morning routine', priority: 'recurring', arrival: 1, schedule: SCHEDULE, due: '2028-11-15', wip: since, checklist: STEPS, checklistId: 'routine' },
        { text: 'Plain card', priority: 'normal', arrival: 2, wip: since },
    ] },
    { title: 'Done', notes: [] },
];

(async () => {
    const app = await openApp([fakeClock('2028-11-15 10:00', { freeze: true }), seedBoard({ id: 197, title: 'Step list', lists: LISTS }), `(${() => {
        if (!localStorage.getItem('nullboard.checklist.197'))
            localStorage.setItem('nullboard.checklist.197', JSON.stringify({ recs: { routine: { ticked: 11, open: true } }, showing: 'routine' }));
    }})()`], { demo: false });
    const { page } = app;
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await app.reload();
    await sleep(300);

    const drag = async (dx, dy, fromY) => {
        const [x, y] = await page.evaluate((fy) => { const r = $('.pd-stage')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + (fy || 200)]; }, fromY);
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let i = 1; i <= 6; i++) { await page.mouse.move(x + dx * i / 6, y + dy * i / 6); await sleep(20); }
        await page.mouse.up();
        await sleep(600);
    };
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('nullboard.checklist.197')).recs.routine);
    const shown = () => page.evaluate(() => { const $s = $('.pd-active'); return $s.hasClass('pd-step-open') ? $s.find('.pd-step').text() : 'face'; });
    const checklist = () => page.evaluate(() => NB.board.lists[2].notes[0].checklist);
    const tapAt = async (sel) => {
        const [x, y] = await page.evaluate((sel) => { const r = $(sel)[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
        await page.mouse.click(x, y);
        await sleep(300);
    };
    const box = () => page.evaluate(() => {
        const b = $('.pd-sl-box')[0], r = (s) => $(s)[0].getBoundingClientRect();
        return {
            editing: $('.pd-steplist').hasClass('pd-sl-editing'), focused: document.activeElement == b, value: b.value, caret: b.selectionStart,
            cancel: $('.pd-sl-cancel').is(':visible'), save: $('.pd-sl-save').is(':visible'),
            cancelWidth: r('.pd-sl-cancel').width, saveWidth: r('.pd-sl-save').width, barTop: r('.pd-sl-bar').top, boxTop: r('.pd-sl-box').top,
        };
    });
    const sheet = () => page.evaluate(() => {
        const read = $('.pd-sl-read')[0], cur = $('.pd-sl-current')[0];
        if (!read) return null;
        const r = read.getBoundingClientRect(), c = cur.getBoundingClientRect();
        return {
            current: $('.pd-sl-current .pd-sl-text').text(), currentCount: $('.pd-sl-current').length,
            past: $('.pd-sl-past').toArray().map((e) => $(e).find('.pd-sl-num').text()).join(','),
            pastOpacity: getComputedStyle($('.pd-sl-past')[0]).opacity,
            centre: Math.abs((c.top + c.height / 2) - (r.top + r.height / 2)),
            head: $('.pd-sl-head').text(), count: $('.pd-sl-count').text(),
            rows: $('.pd-sl-step').length, stripRight: $('.pd-stage')[0].getBoundingClientRect().right - $('.pd-steplist')[0].getBoundingClientRect().right,
        };
    });

    try {
        await page.waitForFunction(() => $('.play-deck-layer:visible').length);
        assert.strictEqual(await shown(), 'step number 12', 'the deck resumes on Step 12');
        assert.strictEqual(await page.evaluate(() => $('.pd-count').text()), 'Step 12 of 18');

        await drag(160, 0);
        let s = await sheet();
        assert.ok(s, 'the right drag opens the Step list');
        assert.strictEqual(s.current, 'step number 12', 'Step 12 is current');
        assert.strictEqual(s.currentCount, 1, 'one current Step');
        assert.strictEqual(s.past, '1,2,3,4,5,6,7,8,9,10,11', 'Steps 1-11 are dimmed');
        assert.strictEqual(s.pastOpacity, '0.4');
        assert.ok(s.centre < 3, 'Step 12 is centred: ' + s.centre);
        assert.strictEqual(s.rows, 18);
        assert.ok(/Morning routine/i.test(s.head) && s.count == 'Step 12 of 18', 'header: ' + s.head);
        assert.strictEqual(Math.round(s.stripRight), 28, 'a 28px strip of the Step card shows');

        await drag(0, -150);
        assert.deepStrictEqual(await saved(), { ticked: 11, open: true }, 'an up drag ticks nothing');
        await drag(0, 150, 100);
        assert.deepStrictEqual(await saved(), { ticked: 11, open: true }, 'a down drag unticks nothing');
        assert.ok(await sheet(), 'a vertical drag leaves the Step list open');

        await drag(-40, 0);
        assert.ok(await sheet(), 'a left drag under 60px leaves it open');
        await drag(-160, 0);
        assert.strictEqual(await sheet(), null, 'a left drag closes it');
        assert.strictEqual(await shown(), 'step number 12', 'back on Step 12');
        assert.deepStrictEqual(await saved(), { ticked: 11, open: true });

        // A tap on Step 14 turns the sheet into the box, the caret at the end of line 14.
        await drag(160, 0, 200);
        assert.ok(await sheet(), 'it opens again');
        await tapAt('.pd-sl-step:eq(13)');
        let e = await box();
        assert.ok(e.editing && e.focused, 'a tap on a Step enters edit mode');
        assert.strictEqual(e.value, STEPS.join('\n'), 'one Step per line');
        assert.strictEqual(e.caret, STEPS.slice(0, 14).join('\n').length, 'the caret is at the end of line 14');
        assert.ok(e.cancel && e.save && e.barTop < e.boxTop, 'Cancel and Save sit above the box');
        assert.strictEqual(Math.round(e.cancelWidth), Math.round(e.saveWidth), 'the buttons are equal');

        await drag(0, -150);
        await drag(0, 150, 100);
        assert.deepStrictEqual(await saved(), { ticked: 11, open: true }, 'a vertical drag in edit mode ticks nothing');
        assert.strictEqual((await box()).editing, true, 'and leaves the box open');
        await page.mouse.click(5, 400);
        await sleep(300);
        assert.strictEqual((await box()).editing, true, 'a tap outside the box neither saves nor closes');

        // Cancel throws the edit away.
        await page.keyboard.type(' typed');
        await page.click('.pd-sl-cancel');
        await sleep(100);
        assert.strictEqual((await box()).editing, false, 'Cancel returns to read-only');
        assert.ok(await sheet(), 'the sheet is still open');
        assert.deepStrictEqual(await checklist(), STEPS, 'the Checklist is unchanged');

        // A tap on the hint puts the caret at the end of the current Step.
        await tapAt('.pd-sl-hint');
        e = await box();
        assert.ok(e.editing, 'a tap on the hint enters edit mode');
        assert.strictEqual(e.caret, STEPS.slice(0, 12).join('\n').length, 'the caret is at the end of Step 12');
        await page.click('.pd-sl-cancel');
        await sleep(100);
        await page.evaluate(() => { $('.pd-sl-read')[0].scrollTop = 0; });
        await tapAt('.pd-sl-head');
        assert.strictEqual((await box()).caret, STEPS.slice(0, 12).join('\n').length, 'a tap on the header too');

        // Save with no change closes the sheet and keeps Step 12.
        await page.click('.pd-sl-save');
        await sleep(600);
        assert.strictEqual(await sheet(), null, 'Save with no change closes the sheet');
        assert.strictEqual(await shown(), 'step number 12', 'and keeps Step 12');
        assert.deepStrictEqual(await saved(), { ticked: 11, open: true });
        assert.deepStrictEqual(await checklist(), STEPS);

        // Deck swipes act again afterwards: a left drag to the second Card, then a right drag back.
        await drag(-160, 0);
        assert.strictEqual(await shown(), 'face', 'the second Card, on its face');
        await drag(160, 0);
        assert.strictEqual(await sheet(), null, 'a right drag on the second Card opens no Step list');
        assert.strictEqual(await shown(), 'step number 12', 'it moved back to the first Card');

        // An empty box is refused: it shakes, stays open, and the Checklist is unchanged.
        await drag(160, 0, 200);
        await tapAt('.pd-sl-step:eq(13)');
        await page.keyboard.down('Control');
        await page.keyboard.press('KeyA');
        await page.keyboard.up('Control');
        await page.keyboard.press('Backspace');
        await page.keyboard.press('Space');
        await page.keyboard.press('Enter');
        await page.click('.pd-sl-save');
        await sleep(40);
        assert.strictEqual(await page.evaluate(() => $('.pd-sl-box').css('position')), 'relative', 'the box shakes (the clock is frozen, so only its start shows)');
        assert.strictEqual((await box()).editing, true, 'an empty box stays open');
        assert.deepStrictEqual(await checklist(), STEPS, 'the Checklist is unchanged');
        assert.deepStrictEqual(await saved(), { ticked: 11, open: true });

        // An edited, an added and a moved line save.
        await page.keyboard.type('step number 1 edited\nstep number 3\n\n  step number 2  \nbrand new step');
        await page.click('.pd-sl-save');
        await page.evaluate(() => $('.pd-sl-save')[0].click()); // a double tap, while the sheet slides out
        await sleep(800);
        const NEW = ['step number 1 edited', 'step number 3', 'step number 2', 'brand new step'];
        assert.strictEqual(await sheet(), null, 'Save closes the sheet');
        assert.strictEqual(await shown(), 'step number 1 edited', 'the deck shows Step 1');
        assert.strictEqual(await page.evaluate(() => $('.pd-count').text()), 'Step 1 of 4');
        assert.deepStrictEqual(await checklist(), NEW, 'the new Checklist is on the Card');
        assert.strictEqual(await saved(), undefined, 'the old progress is gone');
        assert.deepStrictEqual(await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('nullboard.checklist.197')).recs)), [{ ticked: 0, open: true }], 'and the new Checklist starts on Step 1');
        assert.deepStrictEqual(await page.evaluate(() => NB.storage.loadBoard(NB.board.id, NB.board.revision).lists[2].notes[0].checklist), NEW, 'and saved');

        // The Card editor shows it, and undo restores the old one.
        await page.evaluate(() => $('.pd-exit').click());
        await page.waitForFunction(() => !$('.play-deck-layer').length);
        await sleep(300);
        const cardSel = () => page.evaluate(() => {
            $('[data-under-test]').removeAttr('data-under-test');
            $('.wrap .board .card').filter((_, c) => $(c).find('.text').text() == 'Morning routine').attr('data-under-test', '');
            return '[data-under-test]';
        });
        await editCard(page, await cardSel());
        assert.strictEqual(await page.evaluate(() => $('.checklist-text:visible').val()), NEW.join('\n'), 'the Card editor shows the same Checklist');
        await clickAway(page);
        await page.evaluate(() => $('.wrap .board .undo-board').click());
        await settle(page);
        assert.deepStrictEqual(await checklist(), STEPS, 'undo restores the old Checklist');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
