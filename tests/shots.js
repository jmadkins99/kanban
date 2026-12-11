// Screenshots for the screenshot check (AGENTS.md): a board, in each theme,
// at desktop size (1280x800), half-screen desktop size (640x800) and phone
// size (390x844, one shot per List with that List scrolled into view, since a
// phone shows one List per screen). Each shot is the screen as that device
// shows it, not the page below the fold. Device scale factor 2.
//
//   node tests/shots.js <seed-board.json> <out-dir> [--clock "YYYY-MM-DD HH:MM"] [--lists 2,3] [--themes dark,light] [--sizes desktop,half,phone] [--deck <n>]
//
// The seed file holds a board's { title, lists } as seedBoard takes it (an
// `id` is optional). --clock freezes the page's clock at that local time.
// --lists limits the phone shots to the Lists at those positions, counted
// from 1. --themes defaults to dark,light; --sizes to desktop,phone. --deck
// shoots, instead of the board, the Play deck of the List at position n (a
// WIP List with Cards) at each size: open, with DONE revealed and with EXIT
// revealed. Shots are named <size>-<theme>[-list<n>].png, or
// <size>-<theme>-deck-<open|done|exit>.png with --deck; each path written is
// printed. Exits non-zero on a page error, and prints it, and refuses a seed
// Card whose extra fields the app would silently drop (checkSeed).
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { openApp, seedBoard, fakeClock, settle, sleep } = require('./lib');

const SIZES = {
    desktop: { width: 1280, height: 800, deviceScaleFactor: 2 },
    half: { width: 640, height: 800, deviceScaleFactor: 2 },
    phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const THEMES = ['dark', 'light'];
const DEFAULT_SIZES = ['desktop', 'phone'];
const DECK_STATES = ['open', 'done', 'exit'];
const USAGE = 'usage: node tests/shots.js <seed-board.json> <out-dir> [--clock "YYYY-MM-DD HH:MM"] [--lists 2,3] [--themes dark,light] [--sizes desktop,half,phone] [--deck <n>]';

function parseArgs(argv) {
    const pos = [], opt = {};
    for (let i = 0; i < argv.length; i++) {
        const m = /^--(clock|lists|themes|sizes|deck)$/.exec(argv[i]);
        if (!m) { pos.push(argv[i]); continue; }
        if (i + 1 >= argv.length) throw new Error(argv[i] + ' needs a value');
        opt[m[1]] = argv[++i];
    }
    if (pos.length != 2) throw new Error(USAGE);
    const themes = (opt.themes || THEMES.join(',')).split(',');
    for (const t of themes) if (!THEMES.includes(t)) throw new Error('unknown theme: ' + t + ' (dark or light)');
    const lists = opt.lists && opt.lists.split(',').map((n) => {
        if (!/^\d+$/.test(n) || +n < 1) throw new Error('--lists takes List positions from 1, e.g. 2,3: ' + opt.lists);
        return +n;
    });
    const sizes = (opt.sizes || DEFAULT_SIZES.join(',')).split(',');
    for (const z of sizes) if (!SIZES[z]) throw new Error('unknown size: ' + z + ' (' + Object.keys(SIZES).join(', ') + ')');
    if (opt.deck && !/^[1-9]\d*$/.test(opt.deck)) throw new Error('--deck takes a List position from 1: ' + opt.deck);
    return { seed: pos[0], out: pos[1], clock: opt.clock, lists, themes, sizes, deck: opt.deck && +opt.deck };
}

// A Card's extra fields (priority, wip, ...) sit flat on the note, and an
// unknown Priority loads as Low, so a wrong seed would shoot a wrong board
// without a word. Priority's levels come from js/priority.js itself.
function checkSeed(board) {
    const sandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'priority.js'), 'utf8'), sandbox);
    const levels = sandbox.window.Priority.LEVELS;
    board.lists.forEach((list, i) => (list.notes || []).forEach((note, j) => {
        const at = `List ${i + 1}, Card ${j + 1}`;
        if ('meta' in note) throw new Error(`seed: ${at} has a "meta" object; put its fields (priority, wip, ...) flat on the Card`);
        if ('priority' in note && !levels.includes(note.priority)) throw new Error(`seed: ${at} has priority "${note.priority}"; use one of ${levels.join(', ')}`);
    }));
}

(async () => {
    const args = parseArgs(process.argv.slice(2));
    const board = Object.assign({ id: 1 }, JSON.parse(fs.readFileSync(args.seed, 'utf8')));
    checkSeed(board);
    const count = board.lists.length;
    const lists = args.lists || board.lists.map((_, i) => i + 1);
    for (const n of lists) if (n > count) throw new Error(`--lists: no List ${n}, the board has ${count}`);
    if (args.deck > count) throw new Error(`--deck: no List ${args.deck}, the board has ${count}`);
    fs.mkdirSync(args.out, { recursive: true });

    const seeds = [seedBoard(board)];
    if (args.clock) seeds.unshift(fakeClock(args.clock, { freeze: true }));
    const app = await openApp(seeds, { demo: false });
    const { page } = app;
    const pageErrors = () => app.errors.length ? 'page error:\n  ' + app.errors.join('\n  ') : '';
    const failOnErrors = () => { if (pageErrors()) throw new Error(pageErrors()); };
    // The app has only the dark theme; light is the page without its class.
    const showTheme = async (theme) => {
        await page.evaluate((dark) => document.documentElement.classList.toggle('theme-dark', dark), theme == 'dark');
        await page.evaluate(() => document.fonts.ready);
        await sleep(100);
        await settle(page);
    };
    const shoot = async (name) => {
        failOnErrors();
        const file = path.join(args.out, name + '.png');
        await page.screenshot({ path: file });
        console.log(file);
    };

    // The Play deck of the List at position n, open, then with each reveal.
    const shootDeck = async (prefix, n) => {
        const opened = await page.evaluate((i) => {
            const b = $('.wrap .board .list').eq(i).find('.head .play-deck');
            if (!b.is(':visible')) return false;
            b.click();
            return true;
        }, n - 1);
        if (!opened) throw new Error(`--deck: List ${n} shows no play button (it must be a WIP List with Cards)`);
        await page.waitForFunction(() => $('.play-deck-layer:visible').length);
        for (const state of DECK_STATES) {
            await page.evaluate((st) => {
                const L = $('.play-deck-layer').removeClass('pd-exit-shown pd-done-shown');
                if (st != 'open') L.addClass('pd-' + st + '-shown');
            }, state);
            await sleep(500); // the reveal's transitions
            await shoot(`${prefix}-deck-${state}`);
        }
        await page.evaluate(() => history.back());
        await page.waitForFunction(() => !$('.play-deck-layer').length);
    };

    try {
        for (const size of args.sizes) {
            // A change of isMobile reloads the page, so the theme is set after.
            await page.setViewport(SIZES[size]);
            await page.waitForSelector('.wrap .board');
            for (const theme of args.themes) {
                await showTheme(theme);
                if (args.deck) { await shootDeck(`${size}-${theme}`, args.deck); continue; }
                if (size != 'phone') { await shoot(`${size}-${theme}`); continue; }
                for (const n of lists) {
                    const shown = await page.evaluate((i) => {
                        const $lists = $('.wrap .board .lists'), list = $lists.find('.list')[i];
                        $lists[0].scrollLeft = list.offsetLeft - $lists.find('.list')[0].offsetLeft;
                        window.scrollTo(0, 0);
                        const r = list.getBoundingClientRect();
                        return r.left >= -1 && r.right <= window.innerWidth + 1;
                    }, n - 1);
                    if (!shown) throw new Error(`List ${n} does not fit the phone screen`);
                    await sleep(100);
                    await shoot(`${size}-${theme}-list${n}`);
                }
            }
        }
        failOnErrors();
    } catch (e) {
        // A wait that timed out because the page broke says so.
        if (pageErrors() && !e.message.includes(pageErrors())) e.message += '\n' + pageErrors();
        throw e;
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e.message || e); process.exit(1); });
