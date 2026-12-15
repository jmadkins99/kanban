// @serial: asserts the celebration holds the deck for 2 s of real setTimeout time
// A Recurring Card with a Checklist in the Play deck has no DONE. Swiping up on
// its face slides its Step card up in place of the Name, Priority icon and
// timer: the Card's Name small and uppercase at the top, the first Step
// centred in full. Up ticks and shows the next Step, down unticks the one
// before, and down on Step 1 slides back to the face. Up on the last Step sends
// the Card to Done with its XP and the celebration on the Step card, and the
// deck lands as after DONE. The line under the Card reads "Step N of M" on a
// Step card and "N of M" on a face; sideways moves are as ever and return to
// the same Step; down on a face reveals EXIT. A Card without a Checklist is as
// before. Checked on a phone and on a desktop screen.
const assert = require('assert');
const { openApp, sleep, fakeClock, seedBoard } = require('../lib');

const since = new Date(2028, 10, 15, 8).getTime();
const SCHEDULE = { every: 1, start: '2028-11-01', unit: 'weeks' };
const LONG = 'clean the whole house from the top floor down, and take the washing out of the machine';
const STEPS = ['shower', LONG, 'eat dinner'];
const LISTS = [
    { title: 'Backlog', notes: [] },
    { title: 'To-Do', notes: [] },
    { title: 'WIP', notes: [
        { text: 'evening routine', priority: 'recurring', arrival: 1, schedule: SCHEDULE, due: '2028-11-15', wip: since, checklist: STEPS, checklistId: 'c1' },
        { text: 'plain chore', priority: 'recurring', arrival: 2, schedule: SCHEDULE, due: '2028-11-15', wip: since },
    ] },
    { title: 'Done', notes: [] },
];
const SIZES = [
    ['phone', { width: 390, height: 844, isMobile: true, hasTouch: true }],
    ['desktop', { width: 1280, height: 800 }],
];

(async () => {
    const app = await openApp([fakeClock('2028-11-15 10:00', { freeze: true }), seedBoard({ id: 184, title: 'Steps', lists: LISTS })], { demo: false });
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
    const count = () => page.evaluate(() => $('.pd-count').text());
    const view = () => page.evaluate(() => {
        const $s = $('.pd-active'), card = $s.find('.pd-stepcard')[0], stage = $('.pd-stage')[0].getBoundingClientRect();
        const r = card && card.getBoundingClientRect();
        return { count: $('.pd-count').text(), name: $s.find('.pd-name').text(), open: $s.hasClass('pd-step-open'),
            onStage: !!r && r.top >= stage.top - 1 && r.bottom <= stage.bottom + 1 && r.height > 100,
            label: $s.find('.pd-steplabel').text(), caps: card ? getComputedStyle($s.find('.pd-steplabel')[0]).textTransform : '',
            step: $s.find('.pd-step').text(), faceOpacity: getComputedStyle($s.find('.pd-card').first()[0]).opacity,
            doneShown: $('.play-deck-layer').hasClass('pd-done-shown') || getComputedStyle($('.pd-done')[0]).visibility == 'visible',
            exitShown: $('.play-deck-layer').hasClass('pd-exit-shown') };
    });

    try {
        for (const [size, viewport] of SIZES) {
            await page.setViewport(viewport);
            await app.reload();
            await sleep(300);
            const at = (s) => size + ': ' + s;
            await page.evaluate(() => $('.wrap .board .list').eq(2).find('.head .play-deck').click());
            await page.waitForFunction(() => $('.play-deck-layer:visible').length);
            for (let i = 0; i < 2 && (await view()).name != 'evening routine'; i++) await side(-1);
            const other = (await count()).startsWith('1') ? -1 : 1; // the way to the other Card

            let v = await view();
            assert.deepStrictEqual([v.name, v.open, v.count.slice(1)], ['evening routine', false, ' of 2'], at('the face, "N of M"'));

            // Up opens Step 1 in place of the face, with no DONE.
            await up();
            v = await view();
            assert.ok(v.open && v.onStage, at('the Step card is up on the stage'));
            assert.deepStrictEqual([v.label, v.caps, v.step, v.count.startsWith('Step 1 of 3'), v.faceOpacity, v.doneShown],
                ['evening routine', 'uppercase', 'shower', true, '0', false], at('Step 1 in place of the face: ' + JSON.stringify(v)));
            const look = await page.evaluate(() => {
                const c = $('.pd-active .pd-stepcard')[0].getBoundingClientRect(), s = $('.pd-active .pd-step')[0], r = s.getBoundingClientRect(), l = $('.pd-active .pd-steplabel')[0].getBoundingClientRect();
                return { centred: Math.abs(r.left + r.width / 2 - (c.left + c.width / 2)) < 2, labelTop: l.top < c.top + c.height / 4, labelSmall: parseFloat(getComputedStyle($('.pd-active .pd-steplabel')[0]).fontSize) < 20,
                    nameSize: getComputedStyle(s).fontSize == getComputedStyle($('.pd-active .pd-name')[0]).fontSize };
            });
            assert.deepStrictEqual(look, { centred: true, labelTop: true, labelSmall: true, nameSize: true }, at('centred, label small at the top, the deck\'s Name size'));

            // Up again after a reveal attempt: DONE stays away; up ticks and shows the next Step, in full.
            await up();
            v = await view();
            assert.deepStrictEqual([v.step, v.count, v.doneShown], [STEPS[1], 'Step 2 of 3', false], at('Step 2'));
            assert.ok(await page.evaluate(() => { const c = $('.pd-active .pd-stepcard')[0].getBoundingClientRect(), r = $('.pd-active .pd-step')[0].getBoundingClientRect(); return r.top >= c.top && r.bottom <= c.bottom; }), at('a long Step is whole'));

            // Sideways and back keeps the Step.
            await side(other);
            v = await view();
            assert.deepStrictEqual([v.name, v.open, v.count.slice(1)], ['plain chore', false, ' of 2'], at('the next Card, on its face'));
            await side(-other);
            v = await view();
            assert.deepStrictEqual([v.open, v.step, v.count], [true, STEPS[1], 'Step 2 of 3'], at('back on the same Step'));

            // Down unticks, and down on Step 1 returns to the face.
            await down();
            v = await view();
            assert.deepStrictEqual([v.step, v.count, v.exitShown], ['shower', 'Step 1 of 3', false], at('down goes back a Step'));
            await down();
            v = await view();
            assert.deepStrictEqual([v.open, v.exitShown, v.faceOpacity, v.count.slice(1)], [false, false, '1', ' of 2'], at('down on Step 1 returns to the face, EXIT not shown'));
            await up();
            v = await view();
            assert.deepStrictEqual([v.open, v.step], [true, 'shower'], at('up again opens Step 1'));
            await down();
            await down();
            assert.ok((await view()).exitShown, at('down on the face reveals EXIT'));
            await up(); // puts EXIT away

            // A Card without a Checklist is as before: up reveals DONE, no Step card.
            await side(other);
            await up();
            v = await view();
            assert.deepStrictEqual([v.doneShown, v.open], [true, false], at('plain Card: up reveals DONE'));
            await down();
            await side(-other);

            // Up through the Steps: the last sends the Card to Done.
            await up(); await up(); await up();
            v = await view();
            assert.deepStrictEqual([v.step, v.count], ['eat dinner', 'Step 3 of 3'], at('the last Step'));
            const before = await page.evaluate(() => $('.wrap .board .list.done-list .card').length);
            await up();
            const fx = await page.evaluate(() => ({ done: $('.wrap .board .list.done-list .card').length,
                inDone: $('.wrap .board .list.done-list .card .text').toArray().some((t) => $(t).attr('_text') == 'evening routine'),
                badge: $('.pd-active .pd-stepcard .celebrate-badge').text(), xp: $('.wrap .board .list.done-list .card').toArray().map((c) => $(c).data('meta').xp).filter(Boolean).length }));
            assert.deepStrictEqual([fx.done, fx.inDone, /XP$/.test(fx.badge), fx.xp], [before + 1, true, true, 1], at('Done with XP, the celebration on the Step card: ' + JSON.stringify(fx)));
            await page.waitForFunction(() => $('.pd-count').text() == '1 of 1', { timeout: 5000 });
            v = await view();
            assert.deepStrictEqual([v.name, v.open], ['plain chore', false], at('lands on the Card after'));

            // Undo for the next size: put the Card back to WIP, fresh.
            await page.evaluate(() => closePlayDeck());
            await page.evaluate((steps) => {
                const $c = $('.wrap .board .list.done-list .card').filter((_, c) => $(c).find('.text').attr('_text') == 'evening routine');
                moveCardTo($c, $('.wrap .board .list.wip-list'));
                const m = cardMeta($c);
                m.checklist = steps; m.checklistId = 'c1';
                saveBoard();
            }, STEPS);
        }
        assert.deepStrictEqual(app.errors, [], 'no page errors');
        console.log('PASS  checklist-deck');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error('FAIL  checklist-deck:', e.stack); process.exit(1); });
