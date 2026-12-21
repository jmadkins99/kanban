// The Play link module (js/playlink.js) picks the Card a Play link's text
// names. Each row is one call, run inside the loaded page.
const assert = require('assert');
const { openApp, sleep } = require('../lib');

// PlayLink.find(text, lists): [what it shows, text, lists, expected { list, index } or null]
// lists = [{ role, names }]
const L = (role, ...names) => ({ role, names });
const FIND = [
    ['underscores read as spaces', 'office_routine', [L('todo', 'Office routine')], { list: 0, index: 0 }],
    ['case is ignored in the link', 'OFFICE_Routine', [L('todo', 'office routine')], { list: 0, index: 0 }],
    ['case is ignored in the Name', 'office_routine', [L('todo', 'OFFICE Routine')], { list: 0, index: 0 }],
    ['spaces at either end of the Name are ignored', 'office_routine', [L('todo', '  Office routine ')], { list: 0, index: 0 }],
    ['spaces and underscores at either end of the link are ignored', '_office_routine_', [L('todo', 'Office routine')], { list: 0, index: 0 }],
    ['a longer Name does not match', 'office_routine', [L('todo', 'Office routine 2', 'Big office routine')], null],
    ['a Name with a Group name matches', 'kanban:_group_cards', [L('todo', 'other', 'Kanban: group cards')], { list: 0, index: 1 }],
    ['no Card matches', 'nothing', [L('todo', 'Office routine'), L('wip')], null],
    ['no Cards at all', 'x', [], null],
    ['WIP wins over To-Do', 'a', [L('todo', 'a'), L('wip', 'a')], { list: 1, index: 0 }],
    ['To-Do wins over Backlog', 'a', [L('backlog', 'a'), L('todo', 'a')], { list: 1, index: 0 }],
    ['Backlog wins over Done', 'a', [L('done', 'a'), L('backlog', 'a')], { list: 1, index: 0 }],
    ['Done wins over another List', 'a', [L('other', 'a'), L('done', 'a')], { list: 1, index: 0 }],
    ['within one List the earlier Card wins', 'a', [L('todo', 'b', 'a', 'A')], { list: 0, index: 1 }],
    ['within one role the earlier List wins', 'a', [L('todo', 'a'), L('todo', 'a')], { list: 0, index: 0 }],
];

(async () => {
    const app = await openApp(null, { demo: false });
    const { page } = app;
    await sleep(200);

    try {
        for (const [label, text, lists, expected] of FIND) {
            assert.deepStrictEqual(await page.evaluate((t, l) => PlayLink.find(t, l), text, lists), expected, label);
        }
        assert.deepStrictEqual(await page.evaluate(() => { const l = [{ role: 'todo', names: ['a'] }]; PlayLink.find('a', l); return l; }),
            [{ role: 'todo', names: ['a'] }], 'the lists passed in are never changed');
        assert.deepStrictEqual(app.errors, [], 'no page errors');
        console.log('PASS  play-link-rules');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
