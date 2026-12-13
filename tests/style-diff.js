// Computed-style diff for a CSS refactor meant to change no look (#150). It
// opens the same seeded board in an older checkout and in this one, records
// every element's computed style (and ::before, ::after, ::placeholder) in
// several states, and prints each property that differs.
//
//   git worktree add ../kanban-before origin/main
//   node tests/style-diff.js ../kanban-before
//
// States, each at 1280x800 and 700x800: the board, a Card's editor open,
// a List title being edited, every :hover and :focus rule applied to every
// element at once (rewritten as attributes), and the board with print media.
// Elements are keyed by their path of tag, classes and index among siblings
// with the same tag and classes, so a removed element shows as gone without
// shifting unlike siblings. The root is just HTML, so a class on <html>
// changes its styles, not every key. The last
// line is `diffs <n>`; it exits 1 when n > 0 and 2 on a page error.
const path = require('path');
const { openApp, sleep, settle, fakeClock, seedBoard, editCard } = require('./lib');

const since = new Date(2028, 1, 23, 8).getTime();
const LISTS = [
    { title: 'Backlog', notes: [
        { text: 'water plants [link](http://x.y)', priority: 'recurring', arrival: 1, schedule: { every: 1, start: '2028-02-01', unit: 'weeks' }, due: '2028-02-29' },
    ] },
    { title: 'To-Do', notes: [
        { text: 'call bank', priority: 'critical', arrival: 2, criticalSince: since },
        { text: 'buy milk http://a.b', priority: 'medium', arrival: 3 },
        { text: 'group', priority: 'low', arrival: 5, raw: true },
        { text: 'in group', priority: 'low', arrival: 6 },
    ] },
    { title: 'WIP', notes: [{ text: 'write report', priority: 'low', arrival: 7, wip: since }] },
    { title: 'Done', notes: [] },
];
const VIEWPORTS = [['desk', 1280, 800], ['narrow', 700, 800]];

// dump(page) -> { elementKey[::pseudo]: { property: value } } for the page now.
const dump = (page) => page.evaluate(() => {
    const out = {};
    const key = (e) => {
        const p = [];
        for (; e && e != document.documentElement; e = e.parentElement) {
            const cls = (n) => typeof n.className == 'string' && n.className.trim() ? '.' + n.className.trim().split(/\s+/).sort().join('.') : '';
            const same = e.parentElement ? [...e.parentElement.children].filter((n) => n.tagName == e.tagName && cls(n) == cls(e)) : [e];
            p.unshift(e.tagName + cls(e) + '#' + same.indexOf(e));
        }
        return ['HTML', ...p].join('>');
    };
    for (const e of [document.documentElement, ...document.querySelectorAll('body *')]) {
        for (const pseudo of [null, '::before', '::after', '::placeholder']) {
            if (pseudo == '::placeholder' && !/INPUT|TEXTAREA/.test(e.tagName)) continue;
            const cs = getComputedStyle(e, pseudo);
            const o = {};
            for (let i = 0; i < cs.length; i++) o[cs[i]] = cs.getPropertyValue(cs[i]);
            for (const v of ['--fs', '--fs-head', '--ui', '--group-line']) o[v] = cs.getPropertyValue(v);
            out[key(e) + (pseudo || '')] = o;
        }
    }
    return out;
});

// hoverAll(page): every :hover and :focus rule now matches every element.
const hoverAll = (page) => page.evaluate(() => {
    const walk = (rules) => [...rules].forEach((r) => {
        if (r.cssRules) walk(r.cssRules);
        if (r.selectorText && /:hover|:focus/.test(r.selectorText))
            r.selectorText = r.selectorText.replace(/:hover/g, '[data-h]').replace(/:focus-visible|:focus/g, '[data-f]');
    });
    [...document.styleSheets].forEach((s) => { try { walk(s.cssRules); } catch { /* cross-origin sheet */ } });
    document.querySelectorAll('*').forEach((e) => { e.setAttribute('data-h', ''); e.setAttribute('data-f', ''); });
});

const still = async (page, ms) => { await sleep(ms); await settle(page); };

// snapshot(root) -> { '<viewport>:<state>': dump } for the checkout at root.
async function snapshot(root) {
    const result = {};
    for (const [vp, width, height] of VIEWPORTS) {
        const app = await openApp([fakeClock('2028-02-23 10:00', { freeze: true }), seedBoard({ id: 96, title: 'Heights', lists: LISTS })], { demo: false, root });
        const { page } = app;
        try {
            await page.setViewport({ width, height });
            await still(page, 500);
            result[vp + ':board'] = await dump(page);
            await page.emulateMediaType('print');
            await still(page, 300);
            result[vp + ':print'] = await dump(page);
            await page.emulateMediaType(null);
            await editCard(page, '.wrap .board .list:nth-child(2) .card:nth-child(1)');
            await still(page, 400);
            result[vp + ':editor'] = await dump(page);
            await page.keyboard.press('Escape');
            await still(page, 400);
            await page.evaluate(() => $('.board .list:nth-child(1) > .head .text').click());
            await still(page, 300);
            result[vp + ':headedit'] = await dump(page);
            await page.keyboard.press('Escape');
            await still(page, 300);
            await hoverAll(page);
            await still(page, 600);
            result[vp + ':allhover'] = await dump(page);
            if (app.errors.length) throw new Error('page error in ' + root + ': ' + app.errors.join('; '));
        } finally {
            await app.close();
        }
    }
    return result;
}

// diff(a, b) -> lines, one per element gone or new or property changed.
function diff(a, b) {
    const lines = [];
    for (const state of Object.keys(a)) {
        const A = a[state], B = b[state] || {};
        for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
            if (!A[k] || !B[k]) { lines.push(state + ' ' + k + ' ' + (A[k] ? 'gone' : 'new')); continue; }
            for (const p of new Set([...Object.keys(A[k]), ...Object.keys(B[k])]))
                if (A[k][p] !== B[k][p]) lines.push(state + ' ' + k + ' ' + p + ' ' + JSON.stringify(A[k][p]) + ' -> ' + JSON.stringify(B[k][p]));
        }
    }
    return lines;
}

(async () => {
    if (process.argv.length != 3) { console.error('usage: node tests/style-diff.js <before-checkout>'); process.exit(2); }
    const before = await snapshot(path.resolve(process.argv[2]));
    const after = await snapshot(path.join(__dirname, '..'));
    const lines = diff(before, after);
    lines.forEach((l) => console.log(l));
    console.log('diffs', lines.length);
    process.exit(lines.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
