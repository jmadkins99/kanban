// The board has one look: dark, sized from the screen (#150). Nullboard's
// light theme and its Font size, Line height and List width settings are
// gone, and any of them saved earlier is cleared on load and no longer
// changes the board. UI preferences keep only kanban's own XP bars row.
const assert = require('assert');
const { openApp } = require('../lib');

// What an older version left in localStorage: a light theme, a font, and
// sizes chosen in UI preferences.
const OLD_PREFS = () => {
    if (!localStorage.getItem('nullboard.config'))
        localStorage.setItem('nullboard.config', JSON.stringify({ theme: null, fontName: 'Georgia', fontSize: 16, lineHeight: 30, listWidth: 300, maxUndo: 50 }));
};

(async () => {
    const app = await openApp(`(${OLD_PREFS})()`);
    const { page } = app;
    try {
        const r = await page.evaluate(() => ({
            stored: JSON.parse(localStorage.getItem('nullboard.config')),
            fs: $('html').css('--fs').trim(),
            lh: parseFloat(getComputedStyle(document.body).lineHeight),
            lw: Math.round($('.wrap .board .list')[0].getBoundingClientRect().width),
            rows: $('.config .f-prefs tr').map((_, t) => t.className).get(),
        }));

        for (const k of ['theme', 'fontName', 'fontSize', 'lineHeight', 'listWidth'])
            assert.ok(!(k in r.stored), `the saved "${k}" is cleared`);
        assert.strictEqual(r.stored.maxUndo, 50, 'other settings stay');
        assert.strictEqual(r.fs, '11.00', 'the font size follows the 1080p screen');
        assert.strictEqual(r.lh, 13.75, 'the line height follows the font size');
        assert.strictEqual(r.lw, 282, 'the List width follows the font size');
        assert.deepStrictEqual(r.rows, ['ui-xp'], 'UI preferences hold only the XP bars row');

        assert.deepStrictEqual(app.errors, [], 'no page errors');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
