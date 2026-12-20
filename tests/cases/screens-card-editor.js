// The Card editor screens module (tests/tools/screens/card-editor.js) shoots
// the open editor at phone and desktop sizes with daily picked, the week strip
// showing Mon to Thu pressed, on the fixed Saturday, plus the phone-only shot
// of its Checklist box scrolled to the bottom.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const TOOL = path.join(__dirname, '..', 'tools', 'screens.js');
const MODULE = path.join(__dirname, '..', 'tools', 'screens', 'card-editor.js');
const probe = path.join(os.tmpdir(), `kanban-card-editor-probe-${process.pid}.txt`);

(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-screens-'));
    const mod = path.join(dir, 'module.js');
    fs.writeFileSync(mod, `const spec = require(${JSON.stringify(MODULE)});
spec.screens.push({ name: 'probe', run: async (page) => {
    require('fs').appendFileSync(${JSON.stringify(probe)}, JSON.stringify(await page.evaluate(() => ({
        editing: $('.card.in-editor').length,
        unit: $('.card.in-editor .sched-unit').val(),
        week: $('.card.in-editor .card-week button').map((i, b) => b.getAttribute('aria-pressed')).get().join(),
        today: $('.wrap .board > .head .text').text(),
    }))) + '\\n');
} });
module.exports = spec;`);
    const out = path.join(dir, 'out');
    try {
        const r = await new Promise((resolve) => execFile(process.execPath, [TOOL, out, mod], { timeout: 90000 }, (e, stdout, stderr) => resolve({ code: e ? e.code || 1 : 0, stderr })));
        assert.strictEqual(r.code, 0, 'the run failed:\n' + r.stderr);
        assert.deepStrictEqual(fs.readdirSync(out).sort(), ['01-card-editor-desktop.png', '01-card-editor-phone.png', '02-card-editor-box-bottom-phone.png', '03-probe-desktop.png', '03-probe-phone.png']);
        const rows = fs.readFileSync(probe, 'utf8').trim().split('\n').map(JSON.parse);
        assert.strictEqual(rows.length, 2, 'once per size');
        for (const row of rows) {
            assert.deepStrictEqual(row, { editing: 1, unit: 'daily', week: 'true,true,true,true,false,false,false', today: 'Saturday, December 19th' });
        }
    } finally {
        fs.rmSync(probe, { force: true });
        fs.rmSync(dir, { recursive: true, force: true });
    }
})().catch((e) => { console.error(e); process.exit(1); });
