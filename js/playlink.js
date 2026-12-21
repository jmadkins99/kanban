/* The Play link module: which Card a Play link (?play=<name>) names. It never
 * touches the page or reads the clock. Needs no other module.
 *
 *   lists = [{ role, names }]  the board's Lists in order, each with its role
 *     ('wip'|'todo'|'backlog'|'done'|'other', as Due.order takes it) and its
 *     Cards' Names in order
 *
 * PlayLink.find(text, lists)  the Card whose whole Name matches the link's
 *   text, as { list, index } (positions in lists and in that List's names), or
 *   null for none. Underscores in the text read as spaces; the text and each
 *   Name are compared ignoring case and spaces at either end. With several
 *   matches the List's role decides: WIP, then To-Do, then Backlog, then Done,
 *   then any other; within a role the earlier List, then the earlier Card.
 */
(function () {
  var ORDER = ['wip', 'todo', 'backlog', 'done'];

  function key(s) {
    return String(s).trim().toLowerCase();
  }

  function rank(role) {
    var i = ORDER.indexOf(role);
    return i < 0 ? ORDER.length : i;
  }

  function find(text, lists) {
    var want = key(String(text).replace(/_/g, ' '));
    var best = null;
    lists.forEach(function (l, list) {
      l.names.forEach(function (name, index) {
        if (key(name) != want) return;
        if (best == null || rank(l.role) < best.rank) best = { rank: rank(l.role), list: list, index: index };
      });
    });
    return best && { list: best.list, index: best.index };
  }

  window.PlayLink = { find: find };
})();
