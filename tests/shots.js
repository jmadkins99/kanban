// Screenshots for the screenshot check (AGENTS.md): a board, in each theme,
// at desktop size (1280x800) and at phone size (390x844, one shot per List
// with that List scrolled into view, since a phone shows one List per
// screen). Each shot is the screen as that device shows it, not the page
// below the fold. Device scale factor 2.
//
//   node tests/shots.js <seed-board.json> <out-dir> [--clock "YYYY-MM-DD HH:MM"] [--lists 2,3] [--themes dark,light]
//
// The seed file holds a board's { title, lists } as seedBoard takes it (an
// `id` is optional). --clock freezes the page's clock at that local time.
// --lists limits the phone shots to the Lists at those positions, counted
// from 1. --themes defaults to dark,light. Shots are named
// <size>-<theme>[-list<n>].png; each path written is printed. Exits non-zero
// on a page error, and prints it.
const fs = require('fs');
const path = require('path');
const { openApp, seedBoard, fakeClock, settle, sleep } = require('./lib');

const SIZES = {
    desktop: { width: 1280, height: 800, deviceScaleFactor: 2 },
    phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const THEMES = ['dark', 'light'];
const USAGE = 'usage: node tests/shots.js <seed-board.json> <out-dir> [--clock "YYYY-MM-DD HH:MM"] [--lists 2,3] [--themes dark,light]';

function parseArgs(argv) {
    const pos = [], opt = {};
    for (let i = 0; i < argv.length; i++) {
        const m = /^--(clock|lists|themes)$/.exec(argv[i]);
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
    return { seed: pos[0], out: pos[1], clock: opt.clock, lists, themes };
}

(async () => {
    const args = parseArgs(process.argv.slice(2));
    const board = Object.assign({ id: 1 }, JSON.parse(fs.readFileSync(args.seed, 'utf8')));
    const count = board.lists.length;
    const lists = args.lists || board.lists.map((_, i) => i + 1);
    for (const n of lists) if (n > count) throw new Error(`--lists: no List ${n}, the board has ${count}`);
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

    try {
        for (const [size, viewport] of Object.entries(SIZES)) {
            // A change of isMobile reloads the page, so the theme is set after.
            await page.setViewport(viewport);
            await page.waitForSelector('.wrap .board');
            for (const theme of args.themes) {
                await showTheme(theme);
                if (size == 'desktop') { await shoot(`${size}-${theme}`); continue; }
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
