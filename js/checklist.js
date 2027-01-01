/* The Checklist module: a Recurring Card's Steps, from plain values. It never
 * touches the page or reads the clock; callers apply what it decides (see
 * stopEditing, saveStepList and submitDay in index.html).
 *
 * A Card's Checklist is stored on it as
 *   checklist:   ['shower', 'clean house', ...]  its Steps, in order
 *   checklistId: a string, new whenever the Checklist is created or its Steps change
 * and a Card without them has no Checklist.
 *
 * Checklist.parse(text)  the Card editor's box text as Steps: one per line,
 *   spaces trimmed, blank lines dropped; [] for an empty box
 * Checklist.edited(card, picked)  what saving the Card editor, or the Play
 *   deck's Step list, does to the Checklist, where card is the Card's saved fields (never changed) and
 *   picked = { priority, on, text, newId }: the picked Priority, whether
 *   "Add checklist" is ticked (always true from the Step list, which refuses
 *   an empty box itself), the box text, and an id for the caller to
 *   have ready, used only if the Checklist is new or changed
 *   → { steps, id, changed }. steps and id are null for no Checklist (not
 *   Recurring, unticked, or an empty box); changed: they differ from the Card's
 * Checklist.isTemp(step)  whether a Step, already trimmed, is a Temp Step: the word
 *   TEMP first, in all caps ("TEMPERATURE" is another word)
 * Checklist.finished(card, newId)  what the midnight Auto-submit does to the
 *   Checklist of a Recurring Card in Done: its Temp Steps go.
 *   newId is used only if any did
 *   → { steps, id, changed }. steps and id are null for a Card with no Checklist;
 *   changed: a Temp Step went. The card passed in is never changed
 * Checklist.swipe(rec, dir, count)  what an up or down swipe does in the Play
 *   deck on a Checklist Card of count Steps. rec is its progress,
 *   { ticked, open }: how many Steps are ticked and whether its Step card is
 *   open (null for none yet); dir is 'up' or 'down'.
 *   → { rec, view, step }, rec being the new progress (never the one passed in,
 *   which is not changed) and step a Step number from 1. view is 'step' (the
 *   Step card shows Step `step`), 'face' (back on the Card's face; step is 1),
 *   'exit' (down on the face: reveal EXIT, rec unchanged; step is the Step the
 *   next up swipe would show) or 'finish' (up on the last Step: the Card goes
 *   to Done, rec null as its progress is gone; step is count)
 * Checklist.progress(state, action)  the progress kept on this device, as one
 *   state = { recs: { id: { ticked, open } }, showing, place } (null for none yet):
 *   a record per Checklist id; showing, the id of the Card whose Step card
 *   the deck was showing, or null; and place, the deck's position in WIP while
 *   it is open, or null. action is
 *     { type: 'swipe', id, dir, count }  Checklist.swipe on that Card's record
 *     { type: 'shown', id, at }  the deck landed on Card id at position at (id
 *                                null: a Card with no Checklist)
 *     { type: 'played', id } a Play link opened the Card: its record becomes no
 *                            Steps ticked, Step card open, and it is the one showing
 *     { type: 'done', id }   the Card entered Done
 *     { type: 'edited', id } the Card's Checklist was edited; id is the old one
 *     { type: 'closed' }     EXIT, Back, or WIP emptied under the deck
 *   → { state, view, step } (view and step only for a swipe, as swipe gives
 *   them). The state passed in is never changed. There is no date in it: it never
 *   expires by day.
 * Checklist.resume(state, ids)  what opening the app does about the saved
 *   progress, ids being the Checklist ids of the Cards now in WIP (undefined
 *   for a Card without one)
 *   → { at, state }: at is the position in WIP to reopen the Play deck on (the
 *   Card whose Step card it was showing, if it is still in WIP; otherwise its
 *   place, held to the last Card), or null to open the board; state is the
 *   progress to keep, which drops that Card's record and the showing flag when
 *   the Card is gone, and the place when WIP is empty. A state saved before the
 *   place was kept has none, which counts as null. The state passed in is never
 *   changed.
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

  function isTemp(step)
  {
    return /^TEMP\b/.test(step);
  }

  function finished(card, newId)
  {
    if (! card.checklist)
      return { steps: null, id: null, changed: false };
    var steps = card.checklist.filter(function (s) { return ! isTemp(s); });
    var changed = steps.length < card.checklist.length;
    return { steps: steps, id: changed ? newId : card.checklistId, changed: changed };
  }

  function swipe(rec, dir, count)
  {
    var ticked = rec ? rec.ticked : 0;
    var open = rec ? rec.open : false;
    if (! open)
    {
      if (dir == 'down')
        return { rec: rec && { ticked: ticked, open: false }, view: 'exit', step: ticked + 1 };
      return { rec: { ticked: ticked, open: true }, view: 'step', step: ticked + 1 };
    }
    if (dir == 'up')
    {
      if (ticked + 1 >= count)
        return { rec: null, view: 'finish', step: count };
      return { rec: { ticked: ticked + 1, open: true }, view: 'step', step: ticked + 2 };
    }
    if (ticked > 0)
      return { rec: { ticked: ticked - 1, open: true }, view: 'step', step: ticked };
    return { rec: { ticked: 0, open: false }, view: 'face', step: 1 };
  }

  function progress(state, action)
  {
    var recs = {};
    Object.keys(state ? state.recs : {}).forEach(function (id) { recs[id] = state.recs[id]; });
    var showing = state ? state.showing : null;
    var place = state && state.place !== undefined ? state.place : null;
    var out = {};
    switch (action.type)
    {
      case 'swipe':
        var r = swipe(recs[action.id], action.dir, action.count);
        if (r.rec) recs[action.id] = r.rec; else delete recs[action.id];
        if (r.view == 'step') showing = action.id;
        else if (r.view != 'exit') showing = null;
        out = { view: r.view, step: r.step };
        break;
      case 'shown':
        showing = action.id !== null && recs[action.id] && recs[action.id].open ? action.id : null;
        place = action.at;
        break;
      case 'played':
        recs[action.id] = { ticked: 0, open: true };
        showing = action.id;
        break;
      case 'done':
      case 'edited':
        delete recs[action.id];
        if (showing == action.id) showing = null;
        break;
      case 'closed':
        showing = null;
        place = null;
        break;
    }
    out.state = { recs: recs, showing: showing, place: place };
    return out;
  }

  function resume(state, ids)
  {
    if (! state)
      return { at: null, state: state };
    var showing = state.showing === undefined ? null : state.showing;
    if (showing !== null && ids.indexOf(showing) >= 0)
      return { at: ids.indexOf(showing), state: state };
    if (showing !== null)
      state = progress(state, { type: 'done', id: showing }).state;
    var place = state.place === undefined ? null : state.place;
    if (place !== null && ! ids.length)
      return { at: null, state: progress(state, { type: 'closed' }).state };
    return { at: place === null ? null : Math.min(place, ids.length - 1), state: state };
  }

  window.Checklist = { parse: parse, edited: edited, isTemp: isTemp, finished: finished, swipe: swipe, progress: progress, resume: resume };
})();
