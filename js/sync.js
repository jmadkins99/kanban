/*
 *	Cloud sync: the board and History in Firestore, per Google account.
 *	Follows gym-tracker's js/firebaseInit.js + js/storageRepo.js pattern.
 *
 *	- Only the live site talks to the real Firebase project. Anywhere else
 *	  (localhost, tests, a tunnel) Firebase stays off, unless a developer
 *	  opts in, and then it talks to the local emulators, never production:
 *	    bash tests/emulators.sh                                (Java 21+)
 *	    localStorage.setItem('nullboard.firebaseDev', 'true')  (then reload)
 *	  To see the board listener's order of events, turn on its trace (the
 *	  sync tests do): a `[sync] trace` line in the console per board
 *	  snapshot and per refusal of a board save this page sent.
 *	    localStorage.setItem('nullboard.syncTrace', 'true')    (no reload)
 *	- Signed out, nothing changes: the app runs on localStorage alone.
 *	- Signed in, localStorage stays a full mirror, the board is one document
 *	  and each History day is its own document. A change on one device shows
 *	  up live on the others.
 *	- Each board write carries a new rev, and as its base the rev of the
 *	  board this device's board was made from: the cloud's, once it's on
 *	  this device, or this device's own last write. The rules refuse it
 *	  unless that base is the cloud's current rev (a cloud board from
 *	  before revs takes any write), so a device whose board is behind (a
 *	  frozen tab, no signal, a write queued offline in an earlier session)
 *	  can't overwrite a newer one. After a refusal nothing goes up until
 *	  the cloud's board is on this device, even a save made since.
 *	  The board a refused write rolls back to isn't taken (or saved as a
 *	  revision), even when the refusal comes in a later open: the cloud's
 *	  board, from the server, is.
 *	- So when two devices edit at once, a save made on an older board than
 *	  the cloud's loses, even when it's the later save: the cloud's board
 *	  lands over it once any Card edit ends, and its push, if still
 *	  batched, never goes up. The cloud's board lands as a new revision,
 *	  so Undo gets back what this device had. The exception is the Card
 *	  editor's saves whose push hasn't gone yet: they're applied again on
 *	  top of the cloud's board (js/cardedit.js), which goes up with them
 *	  as a write made on it, so a Card typed while the other device's
 *	  save landed is kept, and wins over that device's change to the same
 *	  Card (#231). So are the ones in a write the cloud refused. One whose
 *	  List is gone, or whose Card it can't match (as when the other device
 *	  deleted it; see js/cardedit.js), is dropped.
 *	- "Made on" goes by content, not by rev: a cloud board whose content
 *	  matches the board this device's board was made from counts as its
 *	  base, whichever device wrote it. So when two devices save the same
 *	  board and one's write is refused, a save it made since goes up if
 *	  its push is still batched: the other device's save is already
 *	  inside it. One whose push already went carries the refused write's
 *	  rev as its base, so it's refused too and kept only in Undo.
 *	- A History day is only created, never replaced: the rules refuse a
 *	  write to a day the cloud already has, so a device that filed a day
 *	  offline (asleep across midnight, say) can't overwrite the one another
 *	  device filed. After a refusal this device takes the cloud's History
 *	  from the server, never the stale copy in its cache.
 *	- Auto-submit waits for sync.boardFresh: the server's board, seen with
 *	  no write of this device's pending. A write queued in an earlier open
 *	  (saved last thing at night with no signal) settles to a board that
 *	  lands over this device's, so a day filed and Done cleared before it
 *	  settled would see Done come back, with the day already filed (#192).
 *	- A refused board write this page sent (not one queued in an earlier
 *	  open), and the cloud's board landing over this device's, go into the
 *	  Auto-submit trace (js/autotrace.js).
 *	- Signing in or out reloads the page, like gym-tracker.
 */
(function () {

	var CONFIG = {
		apiKey:            "AIzaSyDKNPzpJuu5FNkzZ_7quLXknHNJqUkG3D4", // not a secret: the rules guard the data
		authDomain:        "jmadkins-kanban.firebaseapp.com",
		projectId:         "jmadkins-kanban",
		storageBucket:     "jmadkins-kanban.firebasestorage.app",
		messagingSenderId: "575206734941",
		appId:             "1:575206734941:web:dcdb8e05609d32d8c061b4"
	};

	var SDK  = 'https://www.gstatic.com/firebasejs/10.14.1/';
	var LIVE = location.hostname == 'jmadkins99.github.io';
	var DEV  = ! LIVE && localStorage.getItem('nullboard.firebaseDev') == 'true';

	var IMPORTED = 'nullboard.historyImportedFor'; // uid whose cloud History this device mirrors

	function noop() {}
	function trace(line) { if (localStorage.getItem('nullboard.syncTrace') == 'true') console.log('[sync] trace ' + line()); } // line: built only when tracing
	function warn(what) { return function (e) { console.warn('[sync] ' + what + ' failed:', e && (e.code || e.message)); }; }
	function plain(x) { return JSON.parse(JSON.stringify(x)); } // Firestore takes plain objects only

	var sync = window.cloudSync = { boardChanged: noop, cardEdited: noop, dayChanged: noop, dayDeleted: noop, bankXp: noop };

	// Resolves to 'off', 'signed-out' or 'signed-in'.
	sync.ready = (LIVE || DEV) ? init() : Promise.resolve('off');

	function load(name)
	{
		return new Promise(function (resolve, reject) {
			var s = document.createElement('script');
			s.src = SDK + name;
			s.onload = resolve;
			s.onerror = function () { reject(new Error('SDK script failed to load: ' + name)); };
			document.head.appendChild(s);
		});
	}

	function init()
	{
		// app-compat must run before the feature SDKs.
		return load('firebase-app-compat.js')
			.then(function () { return Promise.all([ load('firebase-auth-compat.js'), load('firebase-firestore-compat.js') ]); })
			.then(function () {
				firebase.initializeApp(DEV ? Object.assign({}, CONFIG, { projectId: 'demo-kanban' }) : CONFIG);
				var db = firebase.firestore();

				if (DEV)
				{
					// No "Running in emulator mode" banner: it covers the XP bar, and
					// these are fake accounts on this PC, never production ones.
					firebase.auth().useEmulator('http://127.0.0.1:9099', { disableWarnings: true });
					db.useEmulator('127.0.0.1', 8080);
				}

				db.enablePersistence({ synchronizeTabs: true }).catch(warn('offline persistence'));

				// The first auth callback decides, from cached credentials, so it works offline too.
				return new Promise(function (resolve) {
					var off = firebase.auth().onAuthStateChanged(function (user) { off(); resolve(user); });
				});
			})
			.then(function (user) {
				showMenu(user);
				if (! user)
					return 'signed-out';
				start(user);
				return 'signed-in';
			})
			.catch(function (e) {
				console.warn('[sync] unavailable, staying local-only:', e && e.message);
				return 'off';
			});
	}

	function showMenu(user)
	{
		// Popup, not redirect: redirect breaks on browsers that partition
		// third-party storage when authDomain isn't the app's own domain.
		$('.config .sync-in').toggle(! user).on('click', function () {
			firebase.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider())
				.then(function () { location.reload(); })
				.catch(function (e) {
					if (e && e.code == 'auth/popup-closed-by-user') return;
					alert('Sign-in failed: ' + ((e && e.message) || 'unknown error'));
				});
			return false;
		});

		$('.config .sync-out').toggle(!! user).on('click', function () {
			localStorage.removeItem(IMPORTED);
			firebase.auth().signOut().then(function () { location.reload(); });
			return false;
		});

		if (user && user.email)
			$('.config .sync-out').attr('title', 'Signed in as ' + user.email);
	}

	/*
	 *	signed in
	 */
	function start(user)
	{
		var db      = firebase.firestore();
		var userDoc = db.collection('users').doc(user.uid);
		var boardRef = userDoc.collection('kanban').doc('board');
		var daysCol  = userDoc.collection('history');

		/*
		 *	board
		 */
		var synced = null;  // canon() of the board as the cloud last had it
		var made   = null;  // the rev this device's board was made from, its next write's base (see firestore.rules): the cloud board's once on this device, or its own last write's
		var origin = null;  // canon() of that board: a cloud board with the same content, under any rev, is one this device's board was made from too
		var seen   = null;  // the rev of the cloud board it last saw
		var waiting = null; // canon() of the cloud's board while it waits for a Card edit to end
		var stale  = false; // a write was refused: nothing goes up until the cloud's board is on this device
		var queued = false; // a write of this device's is pending, maybe queued in an earlier open: until the server's board arrives, the cache's may be the one its refusal rolled back to
		var known  = false; // whether the cloud's board is known yet (never push blind)
		var timer  = null;
		var replacePush = false; // the batched push is the one a cloud board landing set off, not a save of this device's
		var edits  = [];    // the Card editor's saves not yet in a board write the cloud accepted (see js/cardedit.js)
		var fresh;          // resolves sync.boardFresh: the server's board has been seen, with no write of this device's pending
		sync.boardFresh = new Promise(function (r) { fresh = r; });

		// A map's keys in a fixed order, at every depth (a Card's Schedule is
		// a map): the live server hands them back in its own order, not the
		// written one, and a board that differs only in that isn't news.
		// A null-prototype copy keeps a key named __proto__ as an ordinary key.
		function sortMapKeys(x)
		{
			if (Array.isArray(x))
				return x.map(sortMapKeys);
			if (! x || typeof x != 'object')
				return x;
			var o = Object.create(null);
			Object.keys(x).sort().forEach(function (k) { o[k] = sortMapKeys(x[k]); });
			return o;
		}

		// The board as compared, in a fixed shape, its maps' keys sorted.
		// It leaves out rev and base, so boards compare, and an echo is
		// spotted, by content alone.
		// It includes the day the board last changed: without it a board from
		// another device arrives undated, and Auto-submit (rollDay) skips it,
		// so Done never clears at midnight.
		function canon(b)
		{
			return JSON.stringify({
				title: b.title || '',
				day:   b.day || null,
				lists: (b.lists || []).map(function (l) {
					return {
						title: l.title || '',
						// Cards are saved as `notes`, Nullboard's name, so old boards, History days and export files load without a migration.
						notes: (l.notes || []).map(function (n) {
							var o = { text: n.text || '' };
							// plus every other per-Card field (Priority, Arrival, WIP and Critical timers, XP,
							// Schedule and Due date), in a fixed key order. Nullboard's raw and
							// collapsed flags are no longer shown, so they're left out.
							Object.keys(n).sort().forEach(function (k) { if (! (k in o) && k != 'raw' && k != 'min' && n[k] != null) o[k] = sortMapKeys(n[k]); });
							return o;
						})
					};
				})
			});
		}

		// The board as it goes up: a new rev, and the rev it was made from.
		// The new rev is the base of this device's next write.
		function nextWrite(c)
		{
			var data = JSON.parse(c);
			data.rev  = boardRef.parent.doc().id; // a random id, no write
			data.base = made;
			data.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
			made   = data.rev;
			origin = c;
			return data;
		}

		function pushBoard()
		{
			clearTimeout(timer);
			timer = null;

			if (! known || stale || ! NB.board)
				return;

			var c = canon(NB.board);
			if (c == synced)
			{
				edits = []; // already in the cloud's board
				return;
			}

			// The edits go up with this board, but are kept until the cloud
			// accepts it: when it's refused (sent while the cloud's board
			// waited for the edit, say, as when the page is hidden), they're
			// applied on top of the cloud's board as it lands.
			var sent = edits.slice();
			synced = c;
			boardRef.set(nextWrite(c)).then(function () {
				edits = edits.filter(function (e) { return sent.indexOf(e) < 0; });
				waiting = null; // a board waiting is one this write was made on
			}, function (e) {
				if (! e || e.code != 'permission-denied')
					return warn('board write')(e);

				// The server refused it: Firestore rolls back its copy and the
				// listener brings in the cloud's board, which applyBoard takes.
				// Unless the cloud's board got here before the refusal did, and
				// is already on this device.
				console.warn("[sync] board write refused: this device's board was stale, so it takes the cloud's");
				stale = made != seen;
				trace(function () { return 'refused: made=' + made + ' seen=' + seen + ' stale=' + stale; });
				AutoTrace.log('refused', { made: made, seen: seen, stale: stale });

				// The cloud's board may already be here, waiting for a Card
				// edit to end (the write went up as the page was hidden): it
				// won't come again, so it's taken once the edit ends.
				if (stale && waiting)
				{
					synced = waiting;
					applyBoard(waiting);
				}
			});
		}

		function applyBoard(c)
		{
			if (synced != c || ! NB.board)
				return;

			// Compared as this device sorts it: a board from a device that
			// sorts another way (a tab still on an older version) can hold
			// this one's content in another order. That isn't news, so it's
			// not redrawn (a redraw throws a phone back to Backlog), nor its
			// order sent back, which that device would sort and send again,
			// without end.
			var sorted = JSON.parse(c);
			orderBoard(sorted);

			if (canon(NB.board) != canon(sorted))
			{
				if ($('.wrap .board .editing').length) // don't yank a card out from under the cursor
				{
					waiting = c;
					return setTimeout(function () { applyBoard(c); }, 1000);
				}
				waiting = null;

				// A save since (often the very edit it waited for) whose push
				// is still batched was made on an older board than the
				// cloud's, so the rules would refuse it. The Card editor's
				// saves are applied again on top of the cloud's board, and
				// that goes up as a write made on it. Any other save is
				// overwritten here, kept only in Undo, and so is a Card edit
				// that can't be applied (its Card or List is gone). Only with
				// no Card edits is that traced as `edit dropped` {}.
				var b = JSON.parse(c);
				if (edits.length)
				{
					var m = CardEdit.apply(b, edits);
					b = m.board;
					m.dropped.forEach(function (e) { AutoTrace.log('edit dropped', { text: (e.card.text || '').slice(0, 40) }); });
					edits = edits.filter(function (e) { return m.dropped.indexOf(e) < 0; }); // kept until they go up, in case another board lands first
					if (m.merged)
						AutoTrace.log('edit merged', { cards: m.merged });
				}
				else if (timer && ! replacePush)
					AutoTrace.log('edit dropped', {});
				clearTimeout(timer);
				timer = null;

				b.format   = NB.blobVersion;
				b.id       = NB.board.id;
				b.revision = NB.board.revision; // saved as the next revision, so Undo steps back
				NB.storage.saveBoard(b);
				openBoard(b.id);
				replacePush = true; // showBoard batched a push of the board just taken
				AutoTrace.log('replaced', { day: b.day || null, done: b.lists.filter(function (l) { return isDoneTitle(l.title); })
					.reduce(function (n, l) { return n + (l.notes || []).length; }, 0) });
			}

			made   = seen;
			origin = c;
			stale  = false;
		}

		// Batched a little: the board saves after every edit.
		sync.boardChanged = function () { clearTimeout(timer); replacePush = false; timer = setTimeout(pushBoard, 1000); };

		// A Card editor save, just after its saveBoard: { before, from, list, card } (see js/cardedit.js).
		sync.cardEdited = function (e) { edits.push(e); };

		// Don't lose the last second of edits when the tab goes away; with
		// offline persistence the write is queued even if it can't send yet.
		window.addEventListener('pagehide', function () { if (timer) pushBoard(); });
		document.addEventListener('visibilitychange', function () { if (document.hidden && timer) pushBoard(); });

		boardRef.onSnapshot({ includeMetadataChanges: true }, function (snap) {
			trace(function () {
				return 'snapshot: hasPendingWrites=' + snap.metadata.hasPendingWrites + ' fromCache=' + snap.metadata.fromCache +
					' rev=' + (snap.exists ? snap.data().rev || null : 'none') + ' stale=' + stale + ' queued=' + queued + ' batched=' + (timer != null);
			});

			if (snap.metadata.hasPendingWrites) // our own write, not news
			{
				queued = true;
				return;
			}

			// The server's board, with no write of ours pending. Not before:
			// a write queued in an earlier open settles to a board of its own
			// (its own, or the cloud's when refused), which lands over
			// anything Auto-submit did meanwhile, such as clearing Done (#192).
			if (! snap.metadata.fromCache) // its callbacks run after this one, once the board is applied
				fresh();

			// A cache board after our own pending write is the one that
			// write's refusal rolled back to, or the write's own board
			// before the server confirms it: wait for the server's. After a
			// reload the refusal's handler is gone and `stale` is never
			// set, so this is what keeps the rolled-back board from being
			// saved as a revision of its own (#108).
			if (queued && snap.metadata.fromCache)
				return;
			queued = false;

			if (! snap.exists)
			{
				if (snap.metadata.fromCache) // a cold cache knows nothing yet
					return;

				// The cloud is empty: this device's board goes up, but only if
				// it's still empty when the write lands. Another device signing
				// in at the same moment may get there first; then its board
				// arrives through this listener instead of being overwritten.
				known = true;
				synced = canon(NB.board);
				var data = nextWrite(synced);
				db.runTransaction(function (t) {
					return t.get(boardRef).then(function (d) { if (! d.exists) t.set(boardRef, data); });
				}).catch(warn('first board upload'));
				return;
			}

			// The board a refused write rolls back to is the one this device
			// last saw, which the refusal proves the cloud has moved on from:
			// wait for the server's. It can come from the cache or, while the
			// cloud's newer board is still on its way, from the server.
			// The refusal's handler runs first: Firestore settles the write
			// before it delivers the rolled-back board.
			var rev = snap.data().rev || null;
			if (stale && (snap.metadata.fromCache || rev == seen))
				return;

			known = true;
			seen = rev;
			var c = canon(snap.data());
			if (c == origin) // our own write's echo, or the same board under another rev
				made = seen;
			if (c == synced)
			{
				// A refused write that matched the cloud's board anyway: any
				// save since was made on the cloud's board, so it goes up.
				if (stale && made == seen)
				{
					stale = false;
					if (canon(NB.board) != c)
						sync.boardChanged();
				}
				return;
			}
			synced = c;
			waiting = null; // an older one, if any, stops waiting
			applyBoard(c);
		}, warn('board listener'));

		/*
		 *	XP bank (xpId -> XP, see xp.js): a merge both ways, so repeating
		 *	it is harmless and two devices' banks simply add up.
		 */
		var xpRef = userDoc.collection('kanban').doc('xp');

		sync.bankXp = function (add) { xpRef.set({ bank: add }, { merge: true }).catch(warn('XP write')); };

		if (window.XP && Object.keys(XP.bank()).length)
			sync.bankXp(XP.bank());

		xpRef.onSnapshot(function (snap) {
			if (snap.exists && window.XP) XP.mergeBank(snap.data().bank);
		}, warn('XP listener'));

		/*
		 *	History
		 */
		var daysStale = false; // a day write was refused: the cache's History is stale until the server's arrives

		function mirrorHistory(snap)
		{
			if (snap.metadata.fromCache && (snap.empty || daysStale)) // a cold cache, not an empty History; or the old one a refused write rolls back to
				return;

			daysStale = false;
			var days = [];
			snap.forEach(function (d) { days.push(d.data()); });
			NB.storage.setJson('history', days);

			if ($('body').hasClass('view-history'))
				renderHistory();
		}

		sync.dayChanged = function (entry) {
			daysCol.doc(entry.day).set(plain(entry)).catch(function (e) {
				if (! e || e.code != 'permission-denied')
					return warn('day write')(e);

				// Until the server's History is here, this device keeps the day
				// it filed, so Auto-submit doesn't take the day as unfiled and
				// send it again.
				console.warn('[sync] day write refused: ' + entry.day + " was already filed, so this device takes the cloud's");
				daysStale = true;
				daysCol.get({ source: 'server' }).then(mirrorHistory, warn('History reload'));
			});
		};
		sync.dayDeleted = function (day) { daysCol.doc(day).delete().catch(warn('day delete')); };

		// Each device's first sign-in imports its History: days the cloud
		// already has win, this device's other days go up. After that the
		// cloud's History is the source of truth and this device mirrors it.
		// The marker is per device, and sign-out clears it, so days logged
		// while signed out still go up on the next sign-in.
		Promise.resolve()
			.then(function () {
				if (localStorage.getItem(IMPORTED) == user.uid)
					return;

				return daysCol.get({ source: 'server' }).then(function (snap) {
					var have = {};
					snap.forEach(function (d) { have[d.id] = true; });

					var ups = loadHistory().filter(function (e) { return ! have[e.day]; });
					var commits = [];

					for (var i = 0; i < ups.length; i += 400) // a batch takes at most 500 writes
					{
						var batch = db.batch();
						ups.slice(i, i + 400).forEach(function (e) { batch.set(daysCol.doc(e.day), plain(e)); });
						commits.push(batch.commit());
					}

					return Promise.all(commits).then(function () {
						localStorage.setItem(IMPORTED, user.uid);
					});
				});
			})
			.then(function () {
				// With metadata changes, so the server's History is noticed even
				// when it matches the cache, and a refusal's wait ends.
				daysCol.onSnapshot({ includeMetadataChanges: true }, mirrorHistory, warn('History listener'));
			})
			.catch(function (e) { console.warn('[sync] History import postponed to the next load:', e && (e.code || e.message)); });
	}

})();
