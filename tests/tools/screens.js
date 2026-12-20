// The screenshot tool for the screenshot check (AGENTS.md): kanban's hook for
// web-test-kit's screenshot core (lib/screens.js), which shoots each screen of
// a screens module at phone (390x844, DPR 2) and desktop (1280x900) sizes.
//
//   node tests/tools/screens.js <out-dir> <screens-module>
//   node tests/tools/screens.js <out-dir> tests/tools/screens/board.js
//
// The screens modules live in tests/tools/screens/. A module's `seed` is
//
//   { board: { title, lists },    // the board to open, as seedBoard takes it
//                                 // (`id` optional); checked by check-seed.js
//     clock: 'YYYY-MM-DD HH:MM',  // optional: the page's clock stands still
//                                 // at this local time
//     progress: { recs, showing } } // optional: the Checklist's progress, the
//                                 // value of `nullboard.checklist.<board id>`,
//                                 // e.g. {"recs":{"<checklistId>":{"ticked":11,
//                                 // "open":true}},"showing":"<checklistId>"}
//
// Each size starts from that board in an otherwise empty localStorage. It
// serves the repo on its own port and refuses a page not on 127.0.0.1, so it
// never touches real data. A screen's `run(page, h)` gets, beside the kit's
// helpers, `settle(page)` and `showList(page, n)` (scrolls List n, from 1,
// into view, as the phone shows one List per screen). Files are
// `NN-<name>-<size>.png`, each path printed. A page error fails the run and
// is printed, also when it made a screen time out.
const path = require('path');
const { main } = require('web-test-kit/lib/screens');
const { start } = require('web-test-kit/lib/server');
const { launch: launchKit } = require('web-test-kit/lib/browser').createBrowser();
const { seedBoard, fakeClock, settle, sleep } = require('../lib');
const { checkSeed } = require('./check-seed');

const ROOT = path.join(__dirname, '..', '..');
const errors = [];
const pageErrors = () => errors.length ? 'page error:\n  ' + errors.join('\n  ') : '';

// Scrolls List n (from 1) into view; throws when it does not fit the screen.
async function showList(page, n) {
    const shown = await page.evaluate((i) => {
        const $lists = $('.wrap .board .lists'), list = $lists.find('.list')[i];
        if (!list) return null;
        $lists[0].scrollLeft = list.offsetLeft - $lists.find('.list')[0].offsetLeft;
        window.scrollTo(0, 0);
        const r = list.getBoundingClientRect();
        return r.left >= -1 && r.right <= window.innerWidth + 1;
    }, n - 1);
    if (shown == null) throw new Error(`no List ${n} on the board`);
    if (!shown) throw new Error(`List ${n} does not fit the screen`);
    await sleep(100);
}

// Every page records its errors and accepts confirm() as a user clicking OK.
async function launch() {
    const browser = await launchKit();
    const newPage = browser.newPage.bind(browser);
    browser.newPage = async () => {
        const page = await newPage();
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('dialog', (d) => d.accept());
        return page;
    };
    return browser;
}

// The kit reloads after this, so the scripts take effect on that load: the
// board replaces everything the first load stored (once per page, so a
// screen's own reload keeps what it did), and the clock is faked on every load.
async function seed(page, s) {
    if (!s || !s.board) throw new Error('the screens module needs a `seed` with a `board`');
    checkSeed(s.board);
    // The clear runs first, so the clock starts at the seed's time on each size.
    await page.evaluateOnNewDocument(`{
        if (!sessionStorage.getItem('screens.seeded')) {
            sessionStorage.setItem('screens.seeded', '1');
            localStorage.clear();
        }
    }`);
    if (s.clock) await page.evaluateOnNewDocument(fakeClock(s.clock, { freeze: true }));
    const board = Object.assign({ id: 1 }, s.board);
    await page.evaluateOnNewDocument(seedBoard(board));
    if (s.progress) await page.evaluateOnNewDocument(`{
        if (!sessionStorage.getItem('screens.progress')) {
            sessionStorage.setItem('screens.progress', '1');
            localStorage.setItem('nullboard.checklist.${board.id}', ${JSON.stringify(JSON.stringify(s.progress))});
        }
    }`);
}

async function waitForApp(page) {
    await page.waitForSelector('.wrap .board');
    await page.evaluate(() => document.fonts.ready);
    await settle(page);
}

async function checkPage(page) {
    if (new URL(page.url()).hostname !== '127.0.0.1') throw new Error('page is not on 127.0.0.1: ' + page.url());
}

main({
    start: async () => {
        const server = await start({ root: ROOT });
        return { url: server.url + '/index.html', stop: () => server.stop() };
    },
    launch,
    checkPage,
    seed,
    waitForApp,
    helpers: { settle, showList },
}).then(() => {
    if (pageErrors()) throw new Error(pageErrors());
}, (e) => {
    if (pageErrors() && !String(e.message).includes(pageErrors())) e.message += '\n' + pageErrors();
    throw e;
}).catch((e) => { console.error(e.message || e); process.exit(1); });
