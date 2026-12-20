// @serial: asserts the celebration holds the deck for 2 s of real setTimeout time
// The Play deck: a play button just right of a WIP List's title, on WIP Lists
// only and hidden while the List is empty, opens a full-screen layer showing
// the List's top Card (whole Name, Priority icon, live WIP timer, "1 of M")
// and nothing else of the board. A tap on the Card does nothing. Back closes
// the deck without leaving an entry behind, a board redraw (as a remote sync
// does) closes it, and a reload reopens it on the same Card. The board's keys don't
// act while it's open. Checked on a phone and on a desktop screen.
// Cards are saved as `notes`, Nullboard's name, so old boards, History days and export files load without a migration.
const assert = require('assert');
const { openApp, moveCard, sleep, fakeClock, advanceClock } = require('../lib');

const LONG = 'A very long Card name that must be shown whole, never cut to two lines: ' + 'word '.repeat(30).trim();

(async () => {
    const app = await openApp(fakeClock('2028-11-15 10:00', { freeze: true }));
    const { page } = app;
    await page.setViewport({ width: 1280, height: 800 });
    await sleep(300);

    const listButtons = () => page.evaluate(() => $('.wrap .board .list').toArray().map((l) => $(l).find('.head .play-deck').is(':visible')));
    const layer = () => page.evaluate(() => $('.play-deck-layer:visible').length);
    const entry = () => page.evaluate(() => navigation.currentEntry.index);
    const stateIsDeck = () => page.evaluate(() => !!(history.state && history.state.playDeck));
    const gone = () => page.waitForFunction(() => !$('.play-deck-layer').length && !(history.state && history.state.playDeck));

    try {
        // The button is on the WIP List only, hidden while it's empty.
        await page.evaluate(() => { setText($('.wrap .board .list').eq(2).find('.head .text'), 'WiP'); saveBoard(); });
        assert.deepStrictEqual(await listButtons(), [false, false, true], 'only WIP, with Cards, shows it');
        const n = await page.evaluate(() => $('.wrap .board .list').eq(2).find('.card').length);
        for (let i = 0; i < n; i++) await moveCard(page, 2, 0, -1);
        assert.deepStrictEqual(await listButtons(), [false, false, false], 'hidden while WIP is empty');
        for (let i = 0; i < 3; i++) await moveCard(page, 1, 0, 1);
        assert.deepStrictEqual(await listButtons(), [false, false, true], 'appears when a Card enters');

        // The button is a real one named "Play deck", right of the title, in the day's accent.
        const btn = await page.evaluate(() => {
            const b = $('.wrap .board .list').eq(2).find('.head .play-deck')[0];
            const t = $(b).siblings('.text')[0].getBoundingClientRect(), r = b.getBoundingClientRect();
            return { tag: b.tagName, name: b.getAttribute('aria-label'), svg: !!b.querySelector('svg path'),
                after: r.left >= t.right - 1, near: r.left - t.right < 30, color: getComputedStyle(b).color,
                accent: (() => { const p = document.createElement('i'); p.style.color = 'var(--accent-hi)'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; })() };
        });
        assert.strictEqual(btn.tag, 'BUTTON');
        assert.strictEqual(btn.name, 'Play deck');
        assert.ok(btn.svg && btn.after && btn.near, 'an SVG triangle just right of the title ' + JSON.stringify(btn));
        assert.strictEqual(btn.color, btn.accent, 'in the day\'s accent');

        // The top Card of WIP: a long Name and a Critical Priority, so it ranks first.
        await page.evaluate((long) => {
            const c = $('.wrap .board .list').eq(2).find('.card').last();
            setText(c.find('.text'), long);
            setPriority(c, 'critical');
            saveBoard();
        }, LONG);
        const top = await page.evaluate(() => $('.wrap .board .list').eq(2).find('.card').first().find('.text').attr('_text'));
        assert.strictEqual(top, LONG, 'the Critical Card is first');

        const deckAt = async (kind) => {
            const tap = kind == 'phone' ? (sel) => page.tap(sel) : (sel) => page.click(sel);
            const before = await entry();
            await tap('.wrap .board .list:nth-child(3) .head .play-deck');
            await page.waitForFunction(() => $('.play-deck-layer:visible').length);

            // The top Card, whole.
            const shown = await page.evaluate(() => ({
                name: $('.pd-active .pd-name').text(), count: $('.pd-count').text(), prio: !!$('.pd-active .pd-prio svg.prio-critical').length,
                label: $('.pd-active .pd-prio').attr('aria-label'), timer: $('.pd-active .pd-timer').text(),
                fits: (() => { const a = $('.pd-active .pd-name')[0].getBoundingClientRect(), b = $('.pd-active .pd-card')[0].getBoundingClientRect(); return a.top >= b.top && a.bottom <= b.bottom; })(),
            }));
            assert.strictEqual(shown.name, LONG, 'the whole Name');
            assert.ok(shown.fits, 'the whole Name is on the Card');
            assert.strictEqual(shown.count, '1 of 3');
            assert.ok(shown.prio && /Critical/.test(shown.label), 'its Priority icon');
            assert.ok(/^\d+m \d+s$/.test(shown.timer), 'its live WIP timer: ' + shown.timer);

            // Nothing else is on the screen, and the Card has the width it should.
            const look = await page.evaluate(() => {
                const vw = innerWidth, vh = innerHeight, L = $('.play-deck-layer')[0], out = [];
                for (let x = 1; x < vw; x += vw / 8) for (let y = 1; y < vh; y += vh / 8)
                    if (!L.contains(document.elementFromPoint(x, y))) out.push([x, y]);
                const c = $('.pd-active .pd-card')[0].getBoundingClientRect(), r = L.getBoundingClientRect();
                return { out, vw, bg: getComputedStyle(L).backgroundColor, card: c.width, mid: c.left + c.width / 2, full: r.width == vw && r.height == vh, outside: !$('.wrap').find(L).length };
            });
            assert.deepStrictEqual(look.out, [], 'the layer covers the whole screen');
            assert.ok(look.full && look.outside, 'full screen, outside .wrap');
            assert.strictEqual(look.bg, 'rgb(5, 5, 16)', 'opaque, the dark background');
            if (kind == 'phone') assert.ok(look.card >= look.vw * 0.9, 'the Card nearly fills a phone: ' + look.card);
            else {
                // On desktop the Card follows the window, full screen and half screen, and its text grows with it.
                const fill = () => page.evaluate(() => {
                    const c = $('.pd-active .pd-card')[0].getBoundingClientRect(), px = (s) => parseFloat(getComputedStyle($(s)[0]).fontSize);
                    const n = $('.pd-active .pd-name')[0].getBoundingClientRect();
                    return { vw: innerWidth, card: c.width, mid: c.left + c.width / 2, fits: n.top >= c.top && n.bottom <= c.bottom, name: px('.pd-active .pd-name'), timer: px('.pd-active .pd-timer'), prio: $('.pd-active .pd-prio')[0].offsetWidth };
                });
                const big = await fill();
                await page.setViewport({ width: 640, height: 800 });
                await sleep(100);
                const half = await fill();
                await page.setViewport({ width: 1280, height: 800 });
                await sleep(100);
                for (const size of [big, half]) {
                    assert.ok(size.card >= size.vw - 40 && Math.abs(size.mid - size.vw / 2) < 2, 'the Card nearly fills the window: ' + JSON.stringify(size));
                    assert.ok(size.fits, 'the whole Name is on the Card: ' + JSON.stringify(size));
                }
                assert.ok(big.name > 40 && big.timer > 15 && big.prio > 28, 'the text reads bigger on a big window: ' + JSON.stringify(big));
                assert.ok(half.name < big.name && half.timer < big.timer && half.prio < big.prio, 'and scales with the window: ' + JSON.stringify([big, half]));
            }

            // The Card keeps the touch for the gesture, since nothing scrolls inside it; the board under the layer is out of Tab's reach.
            assert.deepStrictEqual(await page.evaluate(() => [getComputedStyle($('.pd-active .pd-card')[0]).touchAction, $('body > :not(.play-deck-layer)').toArray().every((el) => el.inert)]), ['none', true], 'the Card owns the touch and the board is inert');

            // A tap on the Card does nothing, and no Card menu comes.
            const rev = await page.evaluate(() => NB.board.revision);
            const c = await page.evaluate(() => { const r = $('.pd-active .pd-card')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
            if (kind == 'phone') await page.touchscreen.tap(c[0], c[1]); else await page.mouse.click(c[0], c[1]);
            await sleep(450);
            assert.strictEqual(await layer(), 1, 'still open');
            assert.strictEqual(await page.evaluate(() => $('.pd-active .pd-name').text() + $('.pd-count').text() + $('.play-deck-layer .cm-panel').length + NB.board.revision), LONG + '1 of 3' + '0' + rev);

            // A real drag down past the threshold reveals EXIT, a short slow one springs back.
            const exitShown = () => page.evaluate(() => $('.play-deck-layer').hasClass('pd-exit-shown') && getComputedStyle($('.pd-exit')[0]).visibility == 'visible');
            const drag = async (dy, pause, steps = 6) => {
                const [x, y] = await page.evaluate(() => { const r = $('.pd-active .pd-card')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + 200]; });
                await page.mouse.move(x, y);
                await page.mouse.down();
                for (let i = 1; i <= steps; i++) { await page.mouse.move(x, y + dy * i / steps); await sleep(pause); }
                await page.mouse.up();
                await sleep(450);
            };
            await drag(30, 60);
            assert.ok(!await exitShown(), 'a short slow drag reveals nothing');
            assert.deepStrictEqual(await page.evaluate(() => [$('.pd-slot.pd-active')[0].style.transform, $('.pd-slot.pd-active')[0].getBoundingClientRect().top - $('.pd-stage')[0].getBoundingClientRect().top]), ['', 0], 'and the Card springs back');
            await drag(100, 60);
            assert.ok(await exitShown(), 'a drag down past the threshold reveals EXIT');
            const pos = await page.evaluate(() => { const e = $('.pd-exit')[0].getBoundingClientRect(), c = $('.pd-active .pd-card')[0].getBoundingClientRect(); return { above: e.bottom <= c.top + 1, txt: $('.pd-exit').text(), font: getComputedStyle($('.pd-exit')[0]).fontWeight + getComputedStyle($('.pd-exit')[0]).fontSize }; });
            assert.ok(pos.above && pos.txt == 'EXIT' && pos.font == '60014px', 'EXIT sits above the Card ' + JSON.stringify(pos));
            assert.strictEqual(await layer(), 1, 'revealing never closes');

            // Dragging back up hides it, and so does a tap elsewhere, neither closes.
            await drag(-100, 60);
            assert.ok(!await exitShown(), 'a drag back up hides EXIT');
            await drag(100, 60);
            assert.ok(await exitShown());
            await page.evaluate(() => $('.play-deck-layer')[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
            await sleep(300);
            assert.ok(!await exitShown() && await layer() == 1, 'a tap elsewhere hides EXIT');
            await drag(100, 60);
            const [px, py] = await page.evaluate(() => { const r = $('.pd-active .pd-card')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + 200]; });
            if (kind == 'phone') await page.touchscreen.tap(px, py); else await page.mouse.click(px, py);
            await sleep(300);
            assert.ok(!await exitShown() && await layer() == 1, 'a tap on the Card hides EXIT');

            // Real sideways drags: left is next, right is previous, the ends spring back.
            const swipe = async (dx, wait = 450) => {
                const [x, y] = await page.evaluate(() => { const r = $('.pd-stage')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + 200]; });
                await page.mouse.move(x, y);
                await page.mouse.down();
                for (let i = 1; i <= 6; i++) { await page.mouse.move(x + dx * i / 6, y); await sleep(20); }
                await page.mouse.up();
                await sleep(wait);
            };
            const at = () => page.evaluate(() => ({ count: $('.pd-count').text(), name: $('.pd-active .pd-name').text(),
                home: Math.round($('.pd-active')[0].getBoundingClientRect().left - $('.pd-stage')[0].getBoundingClientRect().left), rail: $('.pd-rail')[0].style.transform,
                slots: $('.pd-slot').length }));
            await swipe(-150);
            let s = await at();
            assert.strictEqual(s.count, '2 of 3', 'a drag left shows the next Card');
            assert.notStrictEqual(s.name, LONG);
            assert.ok(s.home == 0 && s.rail == '', 'the rail has slid home ' + JSON.stringify(s));
            const second = s.name;
            await swipe(150);
            s = await at();
            assert.ok(s.count == '1 of 3' && s.name == LONG, 'a drag right goes back');
            await swipe(-150, 0);
            await swipe(-150, 0);
            await sleep(450);
            s = await at();
            assert.ok(s.count == '3 of 3' && s.name != second && s.home == 0, 'two quick swipes move two Cards ' + JSON.stringify(s));
            await swipe(-150);
            s = await at();
            assert.ok(s.count == '3 of 3' && s.home == 0 && s.rail == '', 'a drag left on the last Card springs back ' + JSON.stringify(s));
            await swipe(150);
            await drag(100, 60);
            assert.ok(await exitShown(), 'EXIT revealed on the second Card');
            await swipe(150);
            assert.ok(!await exitShown() && (await at()).count == '1 of 3', 'moving hides EXIT');

            if (kind == 'desktop')
            {
                // A second input device doesn't replace the drag, and a cancelled drag springs back without committing.
                const ptr = (type, id, primary, dx, dy, kind = '') => page.evaluate((type, id, primary, dx, dy, kind) => {
                    HTMLElement.prototype.setPointerCapture = () => {};
                    const r = $('.pd-stage')[0].getBoundingClientRect();
                    $('.pd-stage')[0].dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, isPrimary: primary, clientX: r.left + r.width / 2 + dx, clientY: r.top + 200 + dy, pointerType: kind }));
                }, type, id, primary, dx, dy, kind);
                await ptr('pointerdown', 1, true, 0, 0, 'touch');
                await ptr('pointermove', 1, true, -200, 0, 'touch');
                await ptr('pointerdown', 2, false, -200, 0, 'touch');
                await ptr('pointerdown', 3, true, -200, 0, 'mouse'); // the mouse is primary of its own type
                await ptr('pointerup', 1, true, -200, 0, 'touch');
                await sleep(450);
                assert.strictEqual((await at()).count, '2 of 3', 'a second finger or device leaves the first one\'s drag alone');
                await ptr('pointerup', 3, true, -200, 0, 'mouse');
                await sleep(450);
                assert.strictEqual((await at()).count, '2 of 3', 'and the ignored one moves nothing when it lifts');

                // A quick short move that then rests is no flick.
                await ptr('pointerdown', 1, true, 0, 0);
                await ptr('pointermove', 1, true, -40, 0);
                await sleep(250);
                await ptr('pointerup', 1, true, -40, 0);
                await sleep(450);
                s = await at();
                assert.ok(s.count == '2 of 3' && s.home == 0, 'a drag that rested before release is no flick ' + JSON.stringify(s));
                await ptr('pointerdown', 1, true, 0, 0);
                await ptr('pointermove', 1, true, 200, 0);
                await ptr('pointercancel', 1, true, 200, 0);
                await sleep(450);
                s = await at();
                assert.ok(s.count == '2 of 3' && s.home == 0 && s.rail == '', 'a cancelled drag springs back and commits nothing ' + JSON.stringify(s));

                // Grabbing the rail mid-slide stops it where it is, and the pending slide frame doesn't clear it.
                const grabbed = await page.evaluate(async () => {
                    movePlayDeck(-1);
                    const r = $('.pd-stage')[0].getBoundingClientRect();
                    $('.pd-stage')[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, isPrimary: true, clientX: r.left + 100, clientY: r.top + 200 }));
                    const at = () => $('.pd-rail')[0].style.transform;
                    const first = at();
                    await new Promise((res) => setTimeout(res, 120));
                    const out = { first, later: at() };
                    $('.pd-stage')[0].dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, isPrimary: true, clientX: r.left + 50, clientY: r.top + 200 }));
                    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
                    out.dragged = at();
                    $('.pd-stage')[0].dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1, isPrimary: true }));
                    return out;
                });
                assert.ok(/^translateX\((-?\d+)/.test(grabbed.first) && grabbed.first == grabbed.later, 'the rail stays where the grab found it ' + JSON.stringify(grabbed));
                const px0 = parseFloat(grabbed.first.match(/-?[\d.]+/)[0]);
                assert.ok(Math.abs(parseFloat(grabbed.dragged.match(/-?[\d.]+/)[0]) - (px0 - 50)) < 1, 'and the first move carries on from there ' + JSON.stringify(grabbed));
                await sleep(450);
                assert.strictEqual((await at()).count, '1 of 3');

                // A long swipe's slide carries on from where the finger let go, taking time in proportion to what's left.
                const released = (frac, grabbedAt = 0) => page.evaluate(async (frac, grabbedAt) => {
                    const frames = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
                    const st = $('.pd-stage')[0], r = st.getBoundingClientRect(), y = r.top + 200, x = r.left + r.width / 2;
                    const ev = (type, cx) => st.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, isPrimary: true, clientX: cx, clientY: y }));
                    const d = frac * st.offsetWidth;
                    if (grabbedAt) // as if the finger caught the rail mid-slide
                        $('.pd-rail').css({ transition: 'none', transform: 'translateX(' + grabbedAt + 'px)' });
                    ev('pointerdown', x);
                    ev('pointermove', x + d / 2);
                    ev('pointermove', x + d); // released before a frame paints this move
                    ev('pointerup', x + d);
                    const rail = $('.pd-rail')[0], full = st.offsetWidth + PD_GAP;
                    const at = new DOMMatrix(getComputedStyle(rail).transform).m41;
                    await frames();
                    return { at, full, moved: Math.round(d) + grabbedAt, secs: parseFloat(getComputedStyle(rail).transitionDuration) };
                }, frac, grabbedAt);
                for (const [frac, grabbedAt] of [[-0.7, 0], [0.7, 0], [-0.2, 0], [-0.3, -100]])
                {
                    await sleep(450);
                    const f = await released(frac, grabbedAt);
                    assert.ok(Math.abs(f.at - (Math.sign(-frac) * f.full + f.moved)) < 1.5, 'the slide starts at the release offset, not a full Card-width away ' + JSON.stringify(f));
                    assert.ok(Math.abs(f.secs - 0.3 * Math.abs(f.at) / f.full) < 0.005, 'and takes 0.3s for a full Card-width, less for what\'s left ' + JSON.stringify(f));
                }
                await sleep(450);
                // A move from a rail already offset the other way starts no more than one Card-width out, since only the new Card's neighbours are on the rail.
                const clamped = await page.evaluate(() => {
                    const full = $('.pd-stage')[0].offsetWidth + PD_GAP;
                    movePlayDeck(-1, -full / 2);
                    movePlayDeck(-1, -full / 2);
                    return { at: new DOMMatrix(getComputedStyle($('.pd-rail')[0]).transform).m41, full };
                });
                assert.ok(Math.abs(clamped.at + clamped.full) < 1, 'the slide starts at most one Card-width away ' + JSON.stringify(clamped));
                await sleep(450);
            }

            // Tapping EXIT closes the deck and leaves no extra entry.
            await drag(100, 60);
            assert.ok(await exitShown());
            await tap('.pd-exit');
            await gone();
            assert.strictEqual(await entry(), before, 'EXIT took its entry back');
            assert.strictEqual(await page.evaluate(() => $('.wrap .board').length), 1, 'the board is as it was');
            assert.ok(await page.evaluate(() => $('body > *').toArray().every((el) => !el.inert)), 'and reachable again');
            await tap('.wrap .board .list:nth-child(3) .head .play-deck');
            await page.waitForFunction(() => $('.play-deck-layer:visible').length);

            // Back closes it and leaves no entry behind.
            assert.ok(await stateIsDeck() && await entry() == before + 1, 'opening pushes an entry');
            await page.evaluate(() => history.back());
            await gone();
            assert.strictEqual(await entry(), before, 'Back took its entry');

            // A board redraw closes it, taking its entry too.
            await tap('.wrap .board .list:nth-child(3) .head .play-deck');
            await page.waitForFunction(() => $('.play-deck-layer:visible').length);
            await page.evaluate(() => openBoard(NB.board.id));
            await gone();
            assert.strictEqual(await entry(), before, 'a redraw took the entry back');
            assert.deepStrictEqual(await listButtons(), [false, false, true]);
        };

        await deckAt('desktop');

        // The same on a phone, then the timer in days.
        await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
        await app.reload();
        await sleep(300);
        assert.strictEqual(await layer(), 1, 'the redraw didn\'t count as leaving, so the reload reopened the deck');
        await page.evaluate(() => $('.pd-exit').click());
        await gone();
        assert.deepStrictEqual(await listButtons(), [false, false, true]);
        await deckAt('phone');

        // The board's keys don't act: Esc would close the Card editor, which is open under a deck forced open.
        await page.evaluate(() => $('.wrap .board .list').eq(2).find('.card').first().find('.text').trigger('click'));
        await page.evaluate(() => $('.wrap .board .list').eq(2).find('.card').first().find('[data-cm=edit]').trigger('click'));
        await page.waitForFunction(() => $('.card.in-editor').length);
        await page.evaluate(() => openPlayDeck($('.wrap .board .list').eq(2)));
        await page.keyboard.press('Escape');
        await sleep(100);
        assert.ok(await page.evaluate(() => $('.card.in-editor').length == 1), 'Esc does nothing to the board');
        assert.strictEqual(await layer(), 1);

        // Its timer counts days like the board's.
        await advanceClock(page, 25 * 3600 * 1000);
        await page.waitForFunction(() => $('.pd-active .pd-timer').text() == '1d 1h 0m');
        const deckCard = await page.evaluate(() => $('.pd-active .pd-name').text());
        await app.reload();
        await sleep(300);
        assert.strictEqual(await layer(), 1, 'a reload reopens the deck');
        assert.strictEqual(await page.evaluate(() => $('.pd-active .pd-name').text()), deckCard, 'on the same Card');
        await page.evaluate(() => $('.pd-exit').click());
        await gone();

        // DONE: a real drag up reveals it and moves nothing; tapping it finishes the Card
        // with its XP and the celebration on the deck's Card, then the deck lands.
        await page.evaluate(() => { setText($('.wrap .board .list').eq(0).find('.head .text'), 'Done'); moveCardTo($('.wrap .board .list').eq(1).find('.card').first(), $('.wrap .board .list').eq(2)); moveCardTo($('.wrap .board .list').eq(1).find('.card').first(), $('.wrap .board .list').eq(2)); saveBoard(); });
        const doneCount = () => page.evaluate(() => $('.wrap .board .list.done-list .card').length);
        const wipCount = () => page.evaluate(() => $('.wrap .board .list.wip-list .card').length);
        const shownNow = () => page.evaluate(() => $('.pd-count').text() + ' ' + $('.pd-active .pd-name').text());
        const doneShown = () => page.evaluate(() => $('.play-deck-layer').hasClass('pd-done-shown') && getComputedStyle($('.pd-done')[0]).visibility == 'visible' && !$('.play-deck-layer').hasClass('pd-exit-shown'));
        const drag = async (dx, dy) => {
            const [x, y] = await page.evaluate(() => { const r = $('.pd-stage')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + 200]; });
            await page.mouse.move(x, y);
            await page.mouse.down();
            for (let i = 1; i <= 6; i++) { await page.mouse.move(x + dx * i / 6, y + dy * i / 6); await sleep(20); }
            await page.mouse.up();
            await sleep(450);
        };
        const revealed = () => page.evaluate(() => ['pd-done-shown', 'pd-exit-shown'].filter((c) => $('.play-deck-layer').hasClass(c)));
        const swipeUp = async () => { await drag(0, -120); assert.ok(await doneShown(), 'a drag up reveals DONE'); };
        const entryBefore = await entry();
        await page.tap('.wrap .board .list:nth-child(3) .head .play-deck');
        await page.waitForFunction(() => $('.play-deck-layer:visible').length);
        const doneBefore = await doneCount();
        assert.strictEqual(await shownNow(), '1 of 5 ' + LONG);
        await page.evaluate(() => { const $l = $('.wrap .board .list').eq(2); $l.find('.cards').append($l.find('.card').first()); }); // the board reorders under the deck, unsaved
        // Mid drag up, the Card's top stays put and its foot rises, damped as the drag down is, so DONE's reveal doesn't leap.
        const midUp = await page.evaluate(async () => {
            const st = $('.pd-stage')[0], r = st.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 200;
            const ev = (type, cy) => st.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, isPrimary: true, clientX: x, clientY: cy }));
            const box = () => $('.pd-active .pd-card')[0].getBoundingClientRect();
            const before = box();
            ev('pointerdown', y);
            ev('pointermove', y - 100);
            await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
            const during = box();
            ev('pointercancel', y - 100);
            return { top: Math.round(during.top - before.top), foot: Math.round(before.bottom - during.bottom), left: $('.pd-slot.pd-active')[0].style.bottom };
        });
        assert.deepStrictEqual(midUp, { top: 0, foot: 20, left: '' }, 'a drag up raises only the Card\'s foot, damped, and leaves nothing behind');
        await sleep(450);
        await swipeUp();
        assert.ok(await page.evaluate(() => { const d = $('.pd-done')[0].getBoundingClientRect(), c = $('.pd-active .pd-card')[0].getBoundingClientRect(), s = getComputedStyle($('.pd-done')[0]); const probe = (prop, v) => { const p = document.createElement('i'); p.style[prop] = v; document.body.append(p); const r = getComputedStyle(p)[prop]; p.remove(); return r; }; return d.top >= c.bottom - 1 && $('.pd-done').text() == 'DONE' && s.backgroundColor == probe('background-color', 'var(--accent)') && s.fontWeight == '600' && s.fontSize == '14px'; }), 'DONE sits below the Card, in the log button font');
        const doneLayout = () => page.evaluate(() => {
            const s = $('.pd-stage')[0].getBoundingClientRect(), c = $('.pd-active .pd-card')[0].getBoundingClientRect(), d = $('.pd-done')[0].getBoundingClientRect();
            const inside = (sel, box) => { const el = $('.pd-active ' + sel)[0], r = el.getBoundingClientRect(); return el.offsetWidth > 0 && getComputedStyle(el).visibility == 'visible' && r.top >= box.top && r.bottom <= box.bottom && r.left >= box.left && r.right <= box.right; };
            return { prio: inside('.pd-prio', s) && $('.pd-active .pd-prio svg').length == 1, timer: inside('.pd-timer', s) && $('.pd-active .pd-timer').text() != '', name: inside('.pd-name', c), doneBelow: d.top >= c.bottom - 1 && d.bottom <= innerHeight };
        });
        const inView = { prio: true, timer: true, name: true, doneBelow: true };
        assert.deepStrictEqual(await doneLayout(), inView, 'with DONE shown, the Priority icon and timer stay in view and the Name stays whole');
        for (const [width, height] of [[640, 800], [1280, 800]]) {
            await page.setViewport({ width, height, isMobile: true, hasTouch: true }); // same emulation, so the page doesn't reload
            await sleep(450);
            assert.deepStrictEqual(await doneLayout(), inView, 'the same at ' + width + '×' + height);
        }
        await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
        await sleep(450);
        assert.deepStrictEqual([await doneCount(), await wipCount()], [doneBefore, 5], 'revealing moves nothing');
        await drag(0, 120); // the first touch only puts DONE away
        assert.deepStrictEqual(await revealed(), [], 'it puts DONE away and shows no EXIT');
        await drag(0, 120);
        assert.ok(await page.evaluate(() => $('.play-deck-layer').hasClass('pd-exit-shown') && !$('.play-deck-layer').hasClass('pd-done-shown')), 'only one of DONE and EXIT shows');
        await drag(0, -120); // the first touch only puts EXIT away
        assert.deepStrictEqual(await revealed(), [], 'it puts EXIT away and shows no DONE');
        await swipeUp();

        await page.tap('.pd-done');
        assert.deepStrictEqual([await doneCount(), await wipCount()], [doneBefore + 1, 4], 'the Card is in Done');
        assert.ok(await page.evaluate((long) => $('.wrap .board .list.done-list .card .text').toArray().some((t) => $(t).attr('_text') == long), LONG), 'the Card shown, not the one now first in WIP');
        const fx = await page.evaluate(() => ({ badge: $('.pd-active .pd-card .celebrate-badge').text(), flash: $('.celebrate-flash').length,
            xp: $('.wrap .board .list.done-list .card').toArray().map((c) => $(c).data('meta').xp).filter(Boolean).length }));
        assert.deepStrictEqual(fx, { badge: '+2500 XP', flash: 1, xp: 1 }, 'XP and the celebration on the deck\'s Card');
        await page.waitForFunction(() => $('.pd-count').text() == '1 of 4', { timeout: 5000 });
        assert.ok(!(await shownNow()).includes(LONG), 'it lands on the first Card');
        const wipFirst = () => page.evaluate(() => getText($('.wrap .board .wip-list .card').first().find('.text')));
        assert.ok((await shownNow()).endsWith(' ' + await wipFirst()), 'WIP\'s first Card as WIP is ordered now');
        assert.strictEqual(await page.evaluate(() => $('.celebrate-badge').length), 0);

        // The last position lands on the first Card too.
        await drag(-150, 0);
        await drag(-150, 0);
        await drag(-150, 0);
        assert.ok((await shownNow()).startsWith('4 of 4'));
        const lastName = await page.evaluate(() => $('.pd-active .pd-name').text());
        await swipeUp();
        await page.tap('.pd-done');
        await sleep(1000);
        assert.ok((await shownNow()).startsWith('4 of 4'), 'the celebration holds the deck for its 2 seconds');
        const held = async (type, dx) => page.evaluate((type, dx) => {
            HTMLElement.prototype.setPointerCapture = () => {};
            const r = $('.pd-stage')[0].getBoundingClientRect();
            $('.pd-stage')[0].dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, isPrimary: true, clientX: r.left + r.width / 2 + dx, clientY: r.top + 200 }));
        }, type, dx);
        await held('pointerdown', 0); // a drag held across the landing
        await held('pointermove', -200); // leftward, so a drag that survived would move on from the first Card
        await page.waitForFunction(() => $('.pd-count').text() == '1 of 3', { timeout: 5000 });
        await held('pointerup', -200);
        await sleep(450);
        assert.ok((await shownNow()).startsWith('1 of 3'), 'a drag held across the landing leaves what landed alone');
        assert.ok(!(await shownNow()).includes(lastName), 'the first Card');
        assert.ok((await shownNow()).endsWith(' ' + await wipFirst()), 'WIP\'s first Card again');
        await drag(-150, 0);
        await drag(-150, 0);
        assert.ok((await shownNow()).startsWith('3 of 3'), 'back to the last Card');

        // A sideways swipe during the celebration moves on at once: right to the Card before, left to the one after.
        await swipeUp();
        await page.tap('.pd-done');
        await drag(150, 0);
        assert.strictEqual((await shownNow()).slice(0, 6), '2 of 2', 'right moved to the Card before at once');
        await drag(150, 0);
        await swipeUp();
        await page.tap('.pd-done');
        await drag(-150, 0);
        assert.strictEqual((await shownNow()).slice(0, 6), '1 of 1', 'left moved to the Card after at once');
        await page.evaluate(() => { window.shownSlot = $('.pd-active')[0]; });
        await sleep(2400);
        assert.strictEqual((await shownNow()).slice(0, 6), '1 of 1', 'and the landing never fires after');
        assert.ok(await page.evaluate(() => $('.pd-active')[0] === window.shownSlot), 'nor redraws the Card');
        assert.strictEqual(await layer(), 1);

        // Finishing the last WIP Card closes the deck after the celebration, leaving no extra entry.
        await swipeUp();
        await page.tap('.pd-done');
        assert.strictEqual(await layer(), 1, 'still there during the celebration');
        await page.waitForFunction(() => !$('.play-deck-layer').length);
        await sleep(300); // after the reload the entry itself still holds the earlier deck's state
        assert.strictEqual(await entry(), entryBefore, 'closed with no extra entry');
        assert.deepStrictEqual([await doneCount(), await wipCount()], [doneBefore + 5, 0]);
        assert.strictEqual(await page.evaluate(() => $('.wrap .board').length), 1);

        assert.deepStrictEqual(app.errors, []);
        console.log('PASS  play-deck');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error('FAIL  play-deck:', e.stack); process.exit(1); });
