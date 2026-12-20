// Refuses a seed board the app would load wrong without a word. A Card's extra
// fields (priority, wip, ...) sit flat on the note, and an unknown Priority
// loads as Low, so a wrong seed would shoot a wrong board. Priority's levels
// come from js/priority.js itself.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function checkSeed(board) {
    if (!board || !Array.isArray(board.lists)) throw new Error('seed: the board needs a `lists` array');
    const sandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'priority.js'), 'utf8'), sandbox);
    const levels = sandbox.window.Priority.LEVELS;
    board.lists.forEach((list, i) => (list.notes || []).forEach((note, j) => {
        const at = `List ${i + 1}, Card ${j + 1}`;
        if ('meta' in note) throw new Error(`seed: ${at} has a "meta" object; put its fields (priority, wip, ...) flat on the Card`);
        if ('priority' in note && !levels.includes(note.priority)) throw new Error(`seed: ${at} has priority "${note.priority}"; use one of ${levels.join(', ')}`);
    }));
}

module.exports = { checkSeed };
