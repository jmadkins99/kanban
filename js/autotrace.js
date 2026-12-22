/* The Auto-submit trace: the last 200 things Auto-submit, sync and the Card
 * editor did to the board, kept on this device so a day whose Done wasn't cleared
 * leaves evidence (#192). The ≡ menu's "Auto-submit trace" shows it, to
 * read and copy.
 *
 * It is stored in localStorage under 'nullboard.autoSubmitTrace' as a list
 * of events, oldest first, each { at, ev, ...detail }: `at` the time as an
 * ISO string (UTC), `ev` what happened. index.html and js/sync.js log:
 *   filed       a day went into History    { day, done: Cards in Done }
 *   cleared     a Done Card was removed    { text }
 *   to wait     a Recurring Card in Done went back for its next Due date
 *               (to Backlog, or To-Do when that's today)  { text }
 *   saved       the save after clearing Done  { day: the board's day }
 *   refused     the cloud refused a board write this page sent  { made, seen, stale }.
 *               A write queued in an earlier open and refused in this one
 *               isn't traced (its handler is gone); its board shows up as
 *               `replaced`
 *   replaced    the cloud's board landed over this device's  { day, done }
 *   restored    the page came back from the back-forward cache  { day }
 *   card saved  the Card editor saved a Card's change  { text: its first 40 characters }
 *   edit dropped  a save this device made, not sent yet, was overwritten by
 *               the cloud's board landing (the `replaced` that follows); it's
 *               kept only in Undo. {} for a save outside the Card editor
 *               (a move, a delete), traced only when no Card editor save
 *               was waiting with it; { text } for a Card editor save that
 *               couldn't be applied on the cloud's board (its Card or List
 *               was gone there; see js/cardedit.js)
 *   edit merged  Card editor saves not in a write the cloud accepted were applied on top of the
 *               cloud's board as it landed (the `replaced` that follows),
 *               which then goes up with them  { cards: how many }
 *
 * AutoTrace.add(list, event, max)  list with event appended, keeping only
 *   the newest max events; list is not changed
 * AutoTrace.format(list)  the list as text, one event per line:
 *   "<at> <ev> <detail as JSON>", the JSON left out for an event without detail
 * AutoTrace.log(ev, detail)  appends { at: now, ev, ...detail } to the stored
 *   trace, keeping the newest AutoTrace.MAX. Never throws: a trace that
 *   can't be read or saved is dropped, never in the way of Auto-submit.
 * AutoTrace.read()  the stored list ([] for none or unreadable)
 */
(function () {

	var KEY = 'nullboard.autoSubmitTrace';
	var MAX = 200; // Card saves are traced too, so keep a few days of them

	function add(list, event, max)
	{
		return list.concat([ event ]).slice(-max);
	}

	function format(list)
	{
		return list.map(function (e) {
			var detail = {};
			Object.keys(e).forEach(function (k) { if (k != 'at' && k != 'ev') detail[k] = e[k]; });
			var json = Object.keys(detail).length ? ' ' + JSON.stringify(detail) : '';
			return e.at + ' ' + e.ev + json;
		}).join('\n');
	}

	function read()
	{
		try
		{
			var list = JSON.parse(localStorage.getItem(KEY));
			return Array.isArray(list) ? list : [];
		}
		catch (e)
		{
			return [];
		}
	}

	function log(ev, detail)
	{
		try
		{
			var event = Object.assign({ at: new Date().toISOString(), ev: ev }, detail);
			localStorage.setItem(KEY, JSON.stringify(add(read(), event, MAX)));
		}
		catch (e) { /* the trace is evidence only, never in the way */ }
	}

	window.AutoTrace = { MAX: MAX, add: add, format: format, log: log, read: read };

})();
