/* The Checklist module: a Recurring Card's Steps, from plain values. It never
 * touches the page or reads the clock; callers apply what it decides (see
 * stopEditing in index.html).
 *
 * A Card's Checklist is stored on it as
 *   checklist:   ['shower', 'clean house', ...]  its Steps, in order
 *   checklistId: a string, new whenever the Checklist is created or its Steps change
 * and a Card without them has no Checklist.
 *
 * Checklist.parse(text)  the Card editor's box text as Steps: one per line,
 *   spaces trimmed, blank lines dropped; [] for an empty box
 * Checklist.edited(card, picked)  what saving the Card editor does to the
 *   Checklist, where card is the Card's saved fields (never changed) and
 *   picked = { priority, on, text, newId }: the picked Priority, whether
 *   "Add checklist" is ticked, the box text, and an id for the caller to
 *   have ready, used only if the Checklist is new or changed
 *   → { steps, id, changed }. steps and id are null for no Checklist (not
 *   Recurring, unticked, or an empty box); changed: they differ from the Card's
 */
(function () {
  function parse(text)
  {
    return String(text).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length; });
  }

  function same(a, b)
  {
    return a.length == b.length && a.every(function (s, i) { return s == b[i]; });
  }

  function edited(card, picked)
  {
    var steps = picked.priority == 'recurring' && picked.on ? parse(picked.text) : [];
    var was = card.checklist || [];
    if (! steps.length)
      return { steps: null, id: null, changed: was.length > 0 };
    if (same(steps, was))
      return { steps: steps, id: card.checklistId, changed: false };
    return { steps: steps, id: picked.newId, changed: true };
  }

  window.Checklist = { parse: parse, edited: edited };
})();
