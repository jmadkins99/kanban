// The screenshot tool (tests/tools/screens.js on web-test-kit's core) with the
// board screens module: one desktop shot of the board and one phone shot per
// List, each path printed; a seed's clock freezes the page's date; and a page
// that throws fails the run with the page's error; a seed's `progress` is the
// Checklist's progress in localStorage.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const TOOL = path.join(__dirname, '..', 'tools', 'screens.js');
const BOARD = path.join(__dirname, '..', 'tools', 'screens', 'board.js');

// Runs the tool on a module made of `body` (module code, given BOARD's path);
// resolves to { code, out, err, files, dir }.
function run(body) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-screens-'));
    const mod = path.join(dir, 'module.js');
    fs.writeFileSync(mod, `const BOARD = ${JSON.stringify(BOARD)};\n${body}\n`);
    const out = path.join(dir, 'out');
    return new Promise((resolve) => {
        execFile(process.execPath, [TOOL, out, mod], { timeout: 90000 }, (e, stdout, stderr) => {
            const files = fs.existsSync(out) ? fs.readdirSync(out).sort() : [];
            resolve({ code: e ? e.code || 1 : 0, out: stdout, err: stderr, files, dir });
        });
    });
}

const board = { title: 'Shots', lists: [{ title: 'One', notes: [{ text: 'a' }] }, { title: 'Two', notes: [] }, { title: 'Three', notes: [] }] };

(async () => {
    const dates = path.join(os.tmpdir(), `kanban-screens-dates-${process.pid}.txt`);
    const ok = await run(`
        const spec = require(BOARD).boardScreens({ board: ${JSON.stringify(board)}, clock: '2026-12-13 09:30' });
        spec.screens.push({ name: 'date', run: async (page) => {
            require('fs').appendFileSync(${JSON.stringify(dates)}, await page.evaluate(() => NB.board.title + ' ' + NB.board.lists.length + ' ' + $('.wrap .board > .head .text').text()) + '\\n');
        } });
        module.exports = spec;`);
    try {
        assert.strictEqual(ok.code, 0, 'the run failed:\n' + ok.err);
        assert.deepStrictEqual(ok.files, [
            '01-board-desktop.png', '02-list1-phone.png', '03-list2-phone.png', '04-list3-phone.png',
            '05-date-desktop.png', '05-date-phone.png',
        ], 'the desktop board and one phone shot per List');
        for (const f of ok.files) assert.ok(ok.out.includes(path.join(ok.dir, 'out', f)), 'prints ' + f);
        assert.strictEqual(fs.readFileSync(dates, 'utf8'), 'Shots 3 Sunday, December 13th\n'.repeat(2), "the seeded board, with the seed's clock setting its date");
    } finally {
        fs.rmSync(dates, { force: true });
        fs.rmSync(ok.dir, { recursive: true, force: true });
    }

    const withChecklist = { title: 'Shots', lists: [{ title: 'WIP', notes: [{ text: 'a', priority: 'recurring', wip: Date.now(), checklist: ['x', 'y', 'z'], checklistId: 'c1' }] }] };
    const progress = { recs: { c1: { ticked: 2, open: true } }, showing: 'c1' };
    const seen = await run(`
        const spec = require(BOARD).boardScreens({ board: ${JSON.stringify(withChecklist)}, progress: ${JSON.stringify(progress)} });
        spec.screens = [{ name: 'progress', sizes: ['phone'], run: async (page) => {
            const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nullboard.checklist.1')));
            if (JSON.stringify([saved.recs, saved.showing]) != ${JSON.stringify(JSON.stringify([progress.recs, progress.showing]))}) throw new Error('progress was ' + JSON.stringify(saved));
        } }];
        module.exports = spec;`);
    fs.rmSync(seen.dir, { recursive: true, force: true });
    assert.strictEqual(seen.code, 0, "the seed's progress is in localStorage:\n" + seen.err);

    const broken = await run(`
        const spec = require(BOARD).boardScreens({ board: ${JSON.stringify(board)} });
        spec.screens.unshift({ name: 'boom', run: (page) => page.evaluate(() => { setTimeout(() => { throw new Error('boom from the page'); }); }) });
        module.exports = spec;`);
    fs.rmSync(broken.dir, { recursive: true, force: true });
    assert.notStrictEqual(broken.code, 0, 'a page that throws fails the run');
    assert.ok(broken.err.includes('boom from the page'), "the run prints the page's error:\n" + broken.err);
})().catch((e) => { console.error(e); process.exit(1); });
