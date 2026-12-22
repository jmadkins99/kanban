/* The Card edit module: puts Card editor edits back on a board they weren't
 * made on. When the cloud's board lands over this device's while an edit's
 * save isn't in a write the cloud accepted (js/sync.js, applyBoard), the edits are applied on
 * top of the cloud's board, so neither device's change is lost (#231). It
 * never touches the page or reads the clock. Needs no other module.
 *
 *   card = a saved Card: { text, ...its other fields (priority, arrival,
 *     schedule, due, checklist, ...) }, as a board's `notes` hold them
 *   edit = { before, from, list, card }: one save of the Card editor.
 *     `before` is the Card as it was before the edit (null for a new Card),
 *     `from` the title of the List it was in then, `list` the title of the
 *     List the Card is in after it, `card` the Card after it
 *
 * CardEdit.apply(board, edits)  { board, merged, dropped }: a copy of board
 *   with each edit applied in order, the number applied and the edits that
 *   couldn't be, in order; board and edits are not changed. An edit takes
 *   the Card that is its `before` out of the board, wherever it is, and adds
 *   its `card` at the end of the first List titled `list` (the board's order
 *   is the page's to sort). The Card it takes out is the first, in List then
 *   Card order, with all the same fields as `before` (fields that are null
 *   or missing count as the same, and Nullboard's old raw and min flags are
 *   ignored); failing that, the first with the same text, since the other
 *   device may have changed the Card's other fields; failing that, the first
 *   with the same arrival in the first List titled `from`, since it may have
 *   changed its text (only there: a board from before arrivals numbers each
 *   List's Cards 1, 2, 3, so other Lists hold the same ones). So when the
 *   other device changed the same Card's text or its other fields, the edit
 *   wins; when it changed its text and also its Priority (a new arrival) or
 *   its List (a new arrival, in another List), the Card is usually not found
 *   and the edit is dropped. Failing an exact
 *   match, the first Card with the same text is taken, even when the other
 *   device deleted the one edited. A new Card (no
 *   `before`) takes nothing out. An edit is dropped when its `before` isn't
 *   on the board (the other device deleted the Card) or no List has its
 *   title (the other device renamed or deleted the List).
 */
(function () {
  function same(a, b) {
    return key(a) == key(b);
  }

  function key(card) {
    var o = {};
    Object.keys(card).sort().forEach(function (k) {
      if (k != 'raw' && k != 'min' && card[k] != null) o[k] = sorted(card[k]);
    });
    return JSON.stringify(o);
  }

  // Maps' keys in a fixed order: the cloud may hand a Card's maps back in another.
  function sorted(x) {
    if (Array.isArray(x)) return x.map(sorted);
    if (! x || typeof x != 'object') return x;
    var o = {};
    Object.keys(x).sort().forEach(function (k) { o[k] = sorted(x[k]); });
    return o;
  }

  // [list index, Card index] of the first Card that passes test, or null.
  function find(lists, test) {
    for (var i = 0; i < lists.length; i++)
      for (var j = 0; j < (lists[i].notes || []).length; j++)
        if (test(lists[i].notes[j])) return [i, j];
    return null;
  }

  function target(lists, before, from) {
    var i = lists.map(function (l) { return l.title; }).indexOf(from);
    var at = before.arrival != null && i >= 0 ? find([lists[i]], function (n) { return n.arrival == before.arrival; }) : null;
    return find(lists, function (n) { return same(n, before); }) ||
      find(lists, function (n) { return n.text == before.text; }) ||
      (at && [i, at[1]]);
  }

  function apply(board, edits) {
    var b = JSON.parse(JSON.stringify(board));
    var merged = 0, dropped = [];
    edits.forEach(function (e) {
      var list = b.lists.filter(function (l) { return l.title == e.list; })[0];
      var at = e.before ? target(b.lists, e.before, e.from) : null;
      if (! list || (e.before && ! at)) {
        dropped.push(e);
        return;
      }
      if (at) b.lists[at[0]].notes.splice(at[1], 1);
      (list.notes = list.notes || []).push(JSON.parse(JSON.stringify(e.card)));
      merged++;
    });
    return { board: b, merged: merged, dropped: dropped };
  }

  window.CardEdit = { apply: apply };
})();
