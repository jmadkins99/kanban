# Running kanban's tests

Run everything from this folder (`cd tests`). `npm ci` runs by itself when `node_modules` is missing or lacks a package that `package.json` names. CI is the gate: its required `test` job joins lint, the E2E cases in 4 shards, sync in 3 shards and the runner self-test.

A run can take minutes, and a slow one is not stuck. Wait for it to finish, in the foreground or in one blocking wait, instead of stopping it. Rough times on CI: lint about 15 seconds, a case shard under a minute, `check-runner.sh` about 2 minutes, `sync.sh` about 3.5 minutes (a CI sync shard about 1.5) and `all.sh` about 3 minutes. Locally they take longer, plus any wait for the machine-wide lock while another run holds it.

## The E2E cases: `run.sh`

`bash run.sh <pattern>` runs the cases in `cases/` whose name contains the pattern; a pattern that matches nothing is an error. With no pattern it runs every case, so locally pass a pattern and run only the cases your change touches. The header comment of `run.sh` explains why running the cases in parallel is safe (one Chrome per slot, one browser context per case), so it is not repeated here. The last line of the output is the verdict: `PASS` or `FAIL  cases: a.js b.js`.

Environment variables:

- `TEST_JOBS=n` sets the number of parallel slots (default 4). Use `TEST_JOBS=1` for a failure that looks timing-dependent.
- `TEST_CASES="a b"` selects exact case names. An empty or unknown list is an error.
- `TEST_SHARD=i/n` runs every n-th case starting at the i-th. CI uses `TEST_SHARD=1/4` to `4/4`.

A case that depends on real elapsed time, and so can't use the fake clock, carries `// @serial: <reason>` on one of its first lines. The runner runs those alone after the parallel batch (and, in `all.sh`, after sync has finished).

A case run by hand with `node cases/x.js` launches its own Chrome.

### Reading a run

After a failure, read `tests/.last-run/` instead of rerunning, and never pipe a run through `tail` or `head`, because the files hold everything. `summary.txt` is the text the run ended with, and there is one `<case>.log` per case (the first attempt, then the retry if there was one). A full run (`all.sh`) also keeps sync's output as `sync.log` there: on a pass that is only sync's verdict line, the scenario list (with `SYNC_ONLY`) and any FLAKY lines, and on a failure its full output, emulator log included.

A case that failed once and passed on its retry is reported as FLAKY. So is a case that passed first time but whose output has a `FLAKY-MARKER:` line: the board-shown helper in `lib.js` prints it when the board did not appear within 15 s and it had to reload the page. Look into every FLAKY report, because the reload would otherwise hide a lost script or a slow page. Under GitHub Actions each FLAKY case also becomes a warning annotation.

### The machine-wide lock

Only one suite runs at a time on this machine. `run.sh`, `sync.sh` and `all.sh` take a lock directory named `machine-test-run.lock` in the user's temp folder, shared with gym-tracker. A second run prints who holds the lock and waits. The convention is documented in `run.sh`.

### The runner's twin

gym-tracker's `tests/run.sh` is the twin of this runner (this one was copied from it, and the lock section must stay identical). A fix to either one should be checked against the other.

## `check-runner.sh`: the runner's self-test

`bash check-runner.sh` runs `run.sh` against the made-up cases in the `selftest-*` folders and checks the exit codes, the printed summary and the last-run files. It never touches the real `.last-run/` or the real lock. CI runs it as `runner-selftest`. Run it after changing `run.sh`, `all.sh`, `proc.sh`, `slot-chrome.js` or `launch()` in `lib.js`.

## `lint.sh`

`bash lint.sh` is fast and needs no browser. It runs:

- ESLint on `index.html`, `js/` and `tests/`: a name that nothing defines (for example a caller of a deleted function) and, in `tests/`, an unused import or variable.
- `cache-bust.sh`: every local `?v=` in `index.html` is the same N, and a change under `js/`, `css/` or `extras/` raises it above `origin/main`'s. Its self-test is `check-cache-bust.sh`.
- A check that the Firebase SDK version `js/sync.js` loads is the version `package.json` pins (see below).
- shellcheck at warning severity on every `*.sh` under `tests/`, subfolders included (not `node_modules`). Locally, if `shellcheck` is not on the PATH, lint prints `skip  shellcheck (not on PATH)` and still passes, so install shellcheck to get the same check as CI. CI has a step that only asserts shellcheck is installed (`shellcheck --version`), and `lint.sh` does the one scan, so a missing shellcheck fails CI.

## Cloud sync: `sync.sh`

`bash sync.sh` runs `sync/sync.js` inside `firebase emulators:exec` (auth and Firestore emulators with this repo's `firestore.rules`) and needs Java 21+. It prints `PASS` or `FAIL` and, on failure, the emulators' log. That log is kept in `tests/sync-emulators.log` after a pass too, and it holds every page's `[sync]` lines, the board listener's trace included (sync turns the trace on), so read it there instead of making a passing run fail to see them.

`SYNC_ONLY=<text> bash sync.sh` runs sync's shared setup (sign-ins, first upload, History import) plus only the scenarios whose name contains `<text>`, each from its own fresh board. Every run lists the scenarios it ran, each with its shard (`scenario: live board [shard 1/3]`), and the emulator log has a `scenario done:` line with each one's seconds.

CI runs sync as 3 shards: `SYNC_SHARD=i/3 bash sync.sh` runs shard i's scenarios, and with `SYNC_ONLY` the ones in both. Each scenario's shard number is its first argument in `sync/sync.js`, picked from measured times so the shards take about the same (about 50s each plus about 20s of shared setup); rebalance by editing the numbers. A shard number outside 1-3, an empty selection or a `SYNC_SHARD` that isn't `i/3` fails loudly, and `rules` stays last in its shard. `check-sync-shards.sh` (run by `lint.sh`, no emulator) checks that the shards together run each scenario once. The setup prints a `setup:` line before each step and each scenario prints a `scenario:` line, so a log says where it was.

Each `FLAKY-MARKER:` line in sync's output becomes a `FLAKY  sync: board-shown reload in <setup step or scenario>` line after the verdict. In `all.sh`, sync's output is printed after the cases, saved as `.last-run/sync.log`, and its FLAKY lines are added to `summary.txt`.

### Forcing an event order

A sync bug that hangs on which of two Firestore events lands first (a write's refusal, the server's board) may never show on a fast local machine. Force the order instead of rerunning. The SDK talks to the emulators over `fetch`, not `XMLHttpRequest`, and passes `Request` objects, so read the URL as `req.url`. To make the listener lose a race, wrap `window.fetch` with `page.evaluateOnNewDocument` before a reload and hold requests to `/Listen/channel` for a few seconds from the first one. The scenario `stale save sent next open` does this.

### The local Firebase SDK copy

The sync pages load the Firebase SDK from Google's CDN. To keep a slow CDN from holding back a page's load event, `lib.js` answers requests for the pinned version's compat builds from the `firebase` npm package in `node_modules`, but only when the installed package's version equals the requested one (a stale `node_modules` after a pin bump is not served). The version is pinned in `package.json` and `lint.sh` fails if it differs from the one `js/sync.js` loads, so bump the two together. A request the local copy can't answer (another version or file, such as one from an older commit under the skew test) goes to the network and prints `Firebase SDK request not served locally: <url>`. `sync.js` fails if a request for the pinned version reached the network.

## `sync/skew.sh <commit>`: version skew

`bash sync/skew.sh <commit>` runs a phone on this checkout against a tab still on `<commit>` (an older version) and checks that they don't trade the board back and forth. Use it for a sync change that a device on an older version might undo (#90). It makes a worktree of `<commit>` outside the repo, prints only `GREEN  skew <commit>` or `RED  skew <commit>` with what went wrong, and needs Java 21+.

## `all.sh`: the whole suite

`bash all.sh` runs everything locally in one go. CI does not run it: it runs lint, the cases in 4 shards, sync and the runner self-test as separate jobs (see `.github/workflows/tests.yml`). It runs lint first, then the parallel cases and sync at the same time (sync takes one of the `TEST_JOBS` slots), then the serial cases. With `TEST_JOBS=1` sync runs first and then the cases, one after the other. Its last line is the verdict, `PASS  all` or `FAIL  <suites>`, such as `FAIL  run: a.js sync`. It takes about 3 minutes, so run it only when Josh asks or when a change reaches every case. The header comment of `all.sh` has the details.

## `emulators.sh`: sign-in by hand

`bash emulators.sh` starts the Firebase emulators for trying sign-in and sync on localhost without touching the real project. Then run `localStorage.setItem('nullboard.firebaseDev', 'true')` in the page's console and reload. Stopping it in the background with TaskStop can leave node and java processes on ports 9099 (auth) and 8080 (Firestore): check their command lines, then kill them by PID.

Port 8003 is kanban's dev server. gym-tracker uses 8000 and public-gym-app 8001.

## `style-diff.js`: a CSS refactor meant to change no look

Run it on a CSS refactor meant to change no look (folding rules, moving a section, deleting dead selectors). With an older checkout made by `git worktree add ../kanban-before origin/main`, `node style-diff.js ../../kanban-before` compares every element's computed style on a seeded board in both checkouts, in the board, editor, title-edit, all-hover and print states. It prints each difference and ends with `diffs <n>`. When the only differences are the intended ones, that counts as the tests covering the change for the web-app playbook's screenshot check. Remove the worktree afterwards.

## TDD seams

The seams are agreed in advance: a rule's row in its module's table (for example `cases/due-date-rules.js`), E2E wiring checks only, and the runner self-test for the runner. See the Tests sections of `CODING_STANDARDS.md`.
