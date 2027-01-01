// The terminal look of the text fields (js/termfield.js): a layer over each
// field draws its text, the cursor, a chevron per line, TEMP and the bar. It
// wraps exactly as the field does, follows typing, the caret, a selection and
// scrolling, keeps the whole cursor in view at the bottom of a long Checklist,
// is sized again when the window narrows, and is gone in the frame the field hides. Undo still works. Checked in the
// Card editor at phone and desktop sizes, and in the Step list.
const assert = require('assert');
const { openApp, sleep, editCard, seedBoard } = require('../lib');

const LONG = 'a made-up routine line that is long enough to wrap onto a second line, with averyveryverylongwordthatcannotfitonanyrowofthefieldatall in it';
const STEPS = ['Shower', 'TEMP ' + LONG, 'TEMPERATURE check', ...Array.from({ length: 12 }, (_, i) => i + ' ' + LONG)];
const note = (text, more) => ({ text, priority: 'recurring', schedule: { unit: 'weeks', every: 1, start: '2028-12-01' }, checklist: STEPS, checklistId: 'c1', ...more });
const LISTS = [
    { title: 'Backlog', notes: [note('Morning routine')] },
    { title: 'WIP', notes: [note('Evening routine', { wip: 1, checklistId: 'c2' })] },
    { title: 'Done', notes: [] },
];
const SIZES = [
    ['phone', { width: 390, height: 844, isMobile: true, hasTouch: true }],
    ['desktop', { width: 1280, height: 1000 }],
];

(async () => {
    const app = await openApp(seedBoard({ id: 301, title: 'Fields', lists: LISTS }), { demo: false });
    const { page } = app;
    const frame = () => page.evaluate(() => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 30)));
    // What the layer after the field `sel` draws, and how it sits on the field.
    const drawn = async (sel) => {
        await frame();
        return page.evaluate((sel) => {
            const box = $(sel)[0], layer = box.nextElementSibling;
            if (!layer || !layer.matches('.term-layer')) return null;
            const $l = $(layer), text = $l.find('.term-text')[0], rect = (e) => e.getBoundingClientRect();
            const b = rect(box), l = rect(layer), view = rect($l.find('.term-view')[0]), cur = $l.find('.term-cursor')[0];
            const rows = $l.find('.term-line').get();
            // The height the field's text needs, which only a field too short for it tells.
            const height = box.style.height;
            box.style.height = 0;
            const needs = box.scrollHeight;
            box.style.height = height;
            return {
                text: rows.map((r) => r.textContent.replace(/\u200b/g, '')).join('\n') == box.value,
                over: ['left', 'top', 'width', 'height'].every((k) => Math.abs(b[k] - l[k]) < 0.6),
                wraps: text.offsetHeight == needs,
                cut: needs > box.clientHeight,
                scrolled: Math.abs(rect(text).top - view.top + box.scrollTop) < 0.6,
                now: rows.findIndex((r) => r.matches('.term-now')),
                cursor: cur ? cur.textContent : null,
                cursorWhole: !!cur && rect(cur).top >= view.top && rect(cur).bottom <= view.bottom,
                temps: $l.find('.term-temp').get().map((t) => t.textContent),
                bar: $l.find('.term-bar > span').get().map((s) => s.textContent),
            };
        }, sel);
    };
    const fits = (d, what) => assert.deepStrictEqual([d.text, d.over, d.wraps, d.scrolled], [true, true, true, true], what + ': the layer lies exactly over the field: ' + JSON.stringify(d));
    const caret = (sel, from, to = from) => page.evaluate((sel, from, to) => { const b = $(sel)[0]; b.focus(); b.setSelectionRange(from, to); }, sel, from, to);
    const layers = () => page.evaluate(() => $('.term-layer').length);

    try {
        for (const [size, viewport] of SIZES) {
            await page.setViewport(viewport);
            await app.reload();
            await sleep(300);
            const NAME = '.card.in-editor > .edit', BOX = '.card.in-editor .checklist-text';
            await page.evaluate(() => { $('.wrap .board .lists')[0].scrollLeft = 0; });
            await editCard(page, '.wrap .board .list:nth-child(1) .card:nth-child(1)');
            assert.ok(await page.evaluate(() => [...document.fonts].some((f) => /Fira Code/.test(f.family) && f.status == 'loaded')), size + ': the repo serves the font');

            // The name: its List and "Card name" on the bar, the caret at its end.
            let d = await drawn(NAME);
            fits(d, size + ' name');
            assert.deepStrictEqual([d.bar, d.cursor], [['Backlog', 'Card name', ''], '\u200b'], size + ': the name');
            await caret(NAME, 3);
            assert.strictEqual((await drawn(NAME)).cursor, 'n', size + ': the cursor follows the caret');
            await caret(NAME, 1, 5);
            assert.strictEqual((await drawn(NAME)).cursor, null, size + ': no cursor in a selection');
            // An emoji of several code points stays one character under the cursor.
            await caret(NAME, 0);
            await page.keyboard.type('\u{1F468}\u200D\u{1F469}\u200D\u{1F467} ');
            await caret(NAME, 0);
            d = await drawn(NAME);
            fits(d, size + ' emoji');
            assert.strictEqual(d.cursor, '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}', size + ': an emoji is not split');

            // A long name still shows whole once the window narrows.
            await page.keyboard.type(LONG);
            await page.setViewport({ ...viewport, width: 340 });
            d = await drawn(NAME);
            fits(d, size + ' narrowed');
            assert.strictEqual(d.cut, false, size + ': the narrowed name is not cut off');
            await page.setViewport(viewport);

            // The Checklist: its Steps counted, only a Temp Step's TEMP marked.
            await caret(BOX, 0);
            d = await drawn(BOX);
            fits(d, size + ' Checklist');
            assert.deepStrictEqual([d.bar, d.temps, d.now], [['Backlog', 'Checklist', '15 steps'], ['TEMP'], 0], size + ': the Checklist');
            await caret(BOX, 'Shower\nTE'.length);
            d = await drawn(BOX);
            assert.deepStrictEqual([d.temps.join(''), d.cursor, d.now], ['TEMP', 'M', 1], size + ': TEMP stays marked with the cursor in it');
            await page.evaluate((s) => { $(s)[0].scrollTop = 130; }, BOX);
            fits(await drawn(BOX), size + ' scrolled');

            // Typing at the bottom: the whole cursor shows, and undo is the browser's.
            await page.evaluate((s) => { const b = $(s)[0]; b.setSelectionRange(b.value.length, b.value.length); }, BOX);
            await page.keyboard.press('Enter');
            await page.keyboard.type('one more');
            d = await drawn(BOX);
            fits(d, size + ' typed');
            assert.deepStrictEqual([d.bar[2], d.cursorWhole, d.now], ['16 steps', true, 15], size + ': a typed line');
            await page.keyboard.down('Control'); await page.keyboard.press('KeyZ'); await page.keyboard.up('Control');
            d = await drawn(BOX);
            fits(d, size + ' undone');
            assert.ok(!await page.evaluate((s) => $(s).val().endsWith('one more'), BOX), size + ': undo takes the typing back');

            // Unticking hides the box, and closing hides both, by the next paint.
            await page.click('.card.in-editor .checklist-on');
            await frame();
            assert.strictEqual(await layers(), 1, size + ': only the name has a layer once the Checklist is unticked');
            await page.click('.card.in-editor .checklist-on');
            fits(await drawn(BOX), size + ' ticked again');
            await page.evaluate((n, b, steps) => { $(n).val('Morning routine'); $(b).val(steps); }, NAME, BOX, STEPS.join('\n')); // closing saves them, for the next size
            const left = await page.evaluate(() => new Promise((r) => {
                leaveCardEditor();
                requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r($('.term-layer').length); c.port2.postMessage(0); });
            }));
            assert.strictEqual(left, 0, size + ': no layer is left after the first frame');
        }

        // The Step list's box, opened on a Step far down.
        await page.evaluate(() => {
            $('.wrap .board .list .head .play-deck:visible').first().click();
            pdProgress({ type: 'swipe', id: 'c2', dir: 'up', count: 15 });
            openStepList();
            editStepList(9);
        });
        await sleep(500);
        const d = await drawn('.pd-sl-box');
        fits(d, 'Step list');
        assert.deepStrictEqual([d.bar, d.now, d.cursorWhole], [['WIP', 'Checklist', '15 steps'], 9, true], 'the Step list box');
        await page.evaluate(() => cancelStepListEdit());
        await frame();
        assert.strictEqual(await layers(), 0, 'Cancel takes the layer away');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
        console.log('PASS');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
