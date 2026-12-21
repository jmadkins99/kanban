// Shared test plumbing: a static server for the repo, a headless Chrome, and
// a page opened on the app. Each case gets its own server port and its own
// browser context (on the runner's slot Chrome, or a Chrome of its own when run
// by hand), so localStorage never leaks between cases.

const fs = require('fs');
const path = require('path');
const { start: serve } = require('web-test-kit/lib/server');
const { createBrowser } = require('web-test-kit/lib/browser');

const ROOT = path.join(__dirname, '..');

// Nullboard's old demo board (3 lists, 30 cards), which most cases are
// written against. A first visit now starts with 4 empty lists instead.
const DEMO = require('./fixtures/demo-board.json');

// The kit's Chrome launch (also what the runner's slot Chromes use) and its
// launch(): under run.sh a browser context on the slot's Chrome (TEST_CHROME_WS),
// run by hand a Chrome of its own. close() ends the context or the Chrome.
const { launch } = createBrowser();

// Waits for the board after a page load. Under heavy load (sync's emulators
// and three case Chromes at once) a load was seen to finish without the board
// ever showing, so a sync setup step died after Puppeteer's 30 s default. The
// cause was not found (the app's scripts are local; a dropped request is the
// likeliest; the sync pages also load the Firebase SDK, which the page opener
// serves from the local copy, see serveSdkLocally), and waiting longer cannot
// help a script that never arrived, so: wait 15 s, then reload once and give
// the board 30 s more. The reload prints a FLAKY-MARKER line, which the case
// runner and sync.sh report as FLAKY, so it never hides a flake.
async function boardShown(page) {
    try {
        await page.waitForSelector('.wrap .board', { timeout: 15000 });
    } catch (e) {
        if (e.name !== 'TimeoutError') throw e;
        console.log('FLAKY-MARKER: board-shown reload, the board did not appear within 15 s');
        await page.reload({ waitUntil: 'load' });
        await page.waitForSelector('.wrap .board', { timeout: 30000 });
    }
}

// The Firebase SDK the sync pages load from Google's CDN is answered from the
// `firebase` npm package, pinned at the version js/sync.js loads (lint checks
// they match), so a slow CDN can't hold back a page's load event. A request
// the local copy can't answer (another version or file, e.g. from an older
// commit under the skew test) goes to the network, with one line saying so.
// pinnedSdkFallbacks lists the pinned version's requests that did: sync fails
// on any.
const SDK_CDN = 'https://www.gstatic.com/firebasejs/';
const SDK_VERSION = require('./package.json').devDependencies.firebase;
const SDK_DIR = path.join(__dirname, 'node_modules', 'firebase');
// The bytes come from node_modules, so serve only the version installed there
// (a stale install after a pin bump then fails sync's network check).
const SDK_INSTALLED = require('firebase/package.json').version;
const pinnedSdkFallbacks = [];

async function serveSdkLocally(page) {
    await page.setRequestInterception(true);
    page.on('request', (req) => {
        if (req.isInterceptResolutionHandled()) return;
        const url = req.url();
        if (!url.startsWith(SDK_CDN)) return req.continue();
        const [version, file, ...rest] = url.slice(SDK_CDN.length).split('?')[0].split('/');
        const local = path.join(SDK_DIR, file || '');
        if (version === SDK_INSTALLED && !rest.length && /^firebase-[a-z-]+-compat\.js$/.test(file) && fs.existsSync(local))
            return req.respond({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(local) });
        console.log('Firebase SDK request not served locally: ' + url);
        if (version === SDK_VERSION) pinnedSdkFallbacks.push(url);
        return req.continue();
    });
}

// Opens the app. `seed` (optional; a function, script text, or a list of them
// run in order) runs before the app's own scripts on every load, e.g. to put
// History entries into localStorage (see fakeClock, seedBoard). confirm() dialogs are
// accepted, as a user clicking OK would. Then the demo board replaces the
// first-visit board, unless `demo: false`. `root` serves the app from
// another folder, such as a worktree of an older commit (sync/skew.js).
async function openApp(seed, { demo = true, root = ROOT, query = '' } = {}) {
    const server = await serve({ root });
    const errors = [];
    let browser;
    try {
        browser = await launch();
        const page = await browser.newPage();
        await serveSdkLocally(page);
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('dialog', (d) => d.accept());
        for (const s of [].concat(seed || [])) await page.evaluateOnNewDocument(s);
        const url = `${server.url}/index.html${query}`;
        await page.goto(url, { waitUntil: 'load' });
        await boardShown(page);
        if (demo) {
            await page.evaluate((b) => {
                b.id = NB.board.id;
                b.revision = NB.board.revision;
                NB.storage.saveBoard(b);
                openBoard(b.id);
            }, JSON.parse(JSON.stringify(DEMO)));
        }
        return {
            page,
            errors,
            async reload() {
                await page.reload({ waitUntil: 'load' });
                await boardShown(page);
            },
            async close() {
                await browser.close();
                await server.stop();
            },
        };
    } catch (e) {
        // A failed open must not leak the Chrome it launched. The page's own
        // errors (a script that threw before the board showed) say why.
        if (errors.length) e.message += '\npage errors:\n  ' + errors.join('\n  ');
        if (browser) await browser.close().catch(() => {});
        await server.stop();
        throw e;
    }
}

// The auth emulator takes unsigned custom tokens, so a test can be any uid.
function token(uid) {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({
        iss: 'firebase-auth-emulator@example.com', sub: 'firebase-auth-emulator@example.com',
        aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
        iat: now, exp: now + 3600, uid,
    }) + '.';
}

// How long a case waits for the page to show something, in ms.
const WAIT_MS = 10000;

// Lets jQuery animations (opacity fades before a removal) finish.
const settle = (page) => page.evaluate((timeout) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('settle: animations still running after ' + timeout + ' ms')), timeout);
    $(':animated').promise().done(() => setTimeout(() => { clearTimeout(t); resolve(); }, 50));
}), WAIT_MS);

// Moves Card `index` of List `list` (negative counts from the end) `steps`
// Lists over, negative to the left, the way a person does: a tap on the Card,
// then the left or right arrow in its menu, once per List.
const moveCard = (page, list, index, steps) => page.evaluate((list, index, steps) => {
    const card = $('.wrap .board .list').eq(list).find('.card').eq(index)[0];
    if (!card) throw new Error(`no Card ${index} in List ${list}`);
    for (let i = 0; i < Math.abs(steps); i++) {
        $(card).find('.text').trigger('click');
        $(card).find(steps < 0 ? '[data-cm=left]' : '[data-cm=right]').trigger('click');
    }
}, list, index, steps);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// '2028-11-15 10:00' (seconds optional) as Date's local-time arguments.
const localParts = (at) => {
    const m = /^(\d{4})-(\d\d)-(\d\d)(?: (\d\d):(\d\d)(?::(\d\d))?)?$/.exec(at);
    if (!m) throw new Error('not a local time: ' + at);
    return [+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)];
};

// A seed for openApp that fakes the page's clock. It reads `start` (local,
// e.g. '2028-11-15 10:00'; omitted, the real time) when the page loads, or
// the time setClock last set, which a reload keeps, and runs on from there,
// unless setClock froze it: a frozen clock stands still until the case moves
// it, so a timer shows exactly what the case set, however slow the machine.
// With { freeze: true } the first load starts frozen at `start`. A reload
// before any setClock starts over at `start`.
// The real Date stays reachable as window.RealDate.
const fakeClock = (start, { freeze = false } = {}) => `{
    const Real = Date, start = ${JSON.stringify(start ? localParts(start) : null)};
    let at = null, frozen = false;
    try { at = +localStorage.getItem('test.clock') || null; frozen = localStorage.getItem('test.frozen') == '1'; } catch (e) {}
    const first = at || (start ? new Real(...start).getTime() : Real.now());
    window.clockSkew = first - Real.now();
    window.clockFrozen = (at ? frozen : ${JSON.stringify(freeze)}) ? first : null;
    const now = () => window.clockFrozen != null ? window.clockFrozen : Real.now() + window.clockSkew;
    window.Date = class extends Real {
        constructor(...a) { super(...(a.length ? a : [now()])); }
        static now() { return now(); }
    };
    window.RealDate = Real;
}`;

// Sets the faked clock (see fakeClock) to `at`, local like '2028-11-16 00:00'
// or in ms, now and after a reload. With { freeze: true } it then stands still.
const setClock = (page, at, { freeze = false } = {}) => page.evaluate((at, freeze) => {
    const t = Array.isArray(at) ? new window.RealDate(...at).getTime() : at;
    localStorage.setItem('test.clock', String(t));
    if (freeze) localStorage.setItem('test.frozen', '1'); else localStorage.removeItem('test.frozen');
    window.clockSkew = t - window.RealDate.now();
    window.clockFrozen = freeze ? t : null;
}, typeof at == 'string' ? localParts(at) : at, freeze);

// Moves the faked clock on by `ms`, keeping it frozen if it was. The app's own
// 250 ms tick picks it up, so wait for the screen to show the result.
const advanceClock = async (page, ms) => {
    const frozen = await page.evaluate(() => window.clockFrozen != null);
    await setClock(page, (await page.evaluate(() => Date.now())) + ms, { freeze: frozen });
};

// A case whose result depends on real elapsed time (a CSS animation's length,
// say) can't use the fake clock and must not run in parallel with others, where
// load would skew it. It says so on a line near the top, with the reason:
//     // @serial: <reason>
// The runner runs such cases alone, after the parallel batch.

// The tab coming back into view, as after a laptop wakes: the app runs its
// minute's tick (Auto-submit, Recurring Cards moving to To-Do) at once.
const wake = async (page) => {
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await sleep(100);
    await settle(page);
};

// A seed for openApp that saves `board` ({ id, title, lists, day? }) to
// localStorage as the board to open, and `history` (optional, a list of
// History days) as History, on the first load only. A Backlog Card whose Due
// date has come moves on to To-Do at the first minute tick (Due.dayBegins),
// unless its `arrival` is on or after the start of that day.
const seedBoard = (board, history) => `(${(board, history) => {
    if (localStorage.getItem('nullboard.last_board')) return;
    board = Object.assign({ format: 20190412, revision: 1 }, board);
    localStorage.setItem('nullboard.board.' + board.id + '.' + board.revision, JSON.stringify(board));
    localStorage.setItem('nullboard.board.' + board.id + '.meta', JSON.stringify({ title: board.title, current: board.revision, history: [board.revision] }));
    localStorage.setItem('nullboard.board.' + board.id, String(board.revision));
    localStorage.setItem('nullboard.last_board', String(board.id));
    if (history) localStorage.setItem('nullboard.history', JSON.stringify(history));
}})(${JSON.stringify(board)}, ${JSON.stringify(history || null)})`;

// A click on empty page, which ends editing and saves.
const clickAway = async (page) => { await page.mouse.click(1270, 990); await sleep(50); await settle(page); };

// Picks `priority` ('Critical', any case) in the Card editor, open on the
// Card at selector `card`: a click on that Priority's button.
const pickPriority = async (page, card, priority) => {
    const button = `${card} .prio-pick button[data-priority=${priority.toLowerCase()}]`;
    await page.waitForSelector(button, { visible: true, timeout: WAIT_MS });
    await page.click(button);
    await sleep(50);
};

// Waits until the Card at selector `card` has class `cls`: what each click
// in editCard leads to, so a slow machine (a busy CI runner, two suites at
// once) waits for it instead of clicking on.
const cardHas = (page, card, cls) =>
    page.waitForFunction((sel, cls) => $(sel).hasClass(cls), { timeout: WAIT_MS }, card, cls);

// Opens the Card at selector `card` in the Card editor, the way a person
// does: a tap on it, then Edit in its menu, once the menu has slid in.
const editCard = async (page, card) => {
    await page.click(card + ' .text');
    await cardHas(page, card, 'cm-open');
    await sleep(450);
    await page.click(card + ' [data-cm=edit]');
    await cardHas(page, card, 'editing');
    await sleep(100);
};

// Changes the Priority of the Card at selector `card`: Edit, the Priority,
// then a click away to save.
const setPriority = async (page, card, priority) => {
    await editCard(page, card);
    await pickPriority(page, card, priority);
    await clickAway(page);
};

// A touch drag from (x, y) by (dx, dy) in 6 moves, through CDP, so each one
// is a new touch pointer with its own id. The mouse always has pointer id 1,
// so a drag that never heard its release would match the next mouse drag
// and hide the bug; gesture fixes are tested with this. dx = dy = 0 is a tap.
const touchDrag = async (page, x, y, dx, dy) => {
    const cdp = await page.createCDPSession();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 6 && (dx || dy); i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 6, y: y + dy * i / 6 }] });
        await sleep(20);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
};

// Taps the way an iPhone does, which Chrome's touch emulation doesn't: iOS
// keeps :hover on the last element tapped until the next tap, even when the
// page changes under it, and each tap first moves :hover to its target. If
// that makes anything appear (a menu opening on :hover, say), the tap stops
// there and no click follows. Call after each load: it turns every :hover
// rule into [data-ios-hover], which it then sets on the tapped element and
// its ancestors. Returns tap(selector), which resolves to 'click' or 'hover'.
const iosTapper = async (page) => {
    await page.evaluate(() => {
        const walk = (rules) => [...rules].forEach((r) => {
            if (r.cssRules) walk(r.cssRules);
            if (r.selectorText && r.selectorText.includes(':hover')) r.selectorText = r.selectorText.replace(/:hover/g, '[data-ios-hover]');
        });
        [...document.styleSheets].forEach((s) => { try { walk(s.cssRules); } catch (e) {} }); // cross-origin fonts
    });
    const shown = () => page.evaluate(() => {
        window.iosIds = window.iosIds || 0;
        return [...document.querySelectorAll('body *')].map((e) => {
            e.iosId = e.iosId || ++window.iosIds;
            return e.getClientRects().length && getComputedStyle(e).visibility != 'hidden' ? e.iosId : 0;
        }).filter(Boolean);
    });
    return async (selector) => {
        const box = await (await page.$(selector)).boundingBox();
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        const before = new Set(await shown());
        await page.evaluate((x, y) => {
            const hit = document.elementFromPoint(x, y);
            document.querySelectorAll('[data-ios-hover]').forEach((e) => e.removeAttribute('data-ios-hover'));
            for (let e = hit; e; e = e.parentElement) e.setAttribute('data-ios-hover', '');
        }, x, y);
        if ((await shown()).some((id) => ! before.has(id)))
            return 'hover';
        await page.touchscreen.tap(x, y);
        return 'click';
    };
};

module.exports = { pinnedSdkFallbacks, WAIT_MS, launch, openApp, token, settle, moveCard, sleep, fakeClock, setClock, advanceClock, wake, seedBoard, clickAway, pickPriority, editCard, setPriority, iosTapper, touchDrag };
