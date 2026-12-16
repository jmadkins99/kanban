#!/usr/bin/env bash
# Self-test for what kanban adds to web-test-kit's runner: all.sh (lint, then
# sync alongside the cases under one machine-wide lock, serial cases after
# sync, the failed-case verdict line, a TERM that stops everything), sync.sh's
# use of the lock, a failed npm install, and lib.js's openApp and board-shown
# helper under the runner. The runner itself (lock, shards, filters, serial
# cases, slot Chromes) is tested by the kit's own self-test. Runs in CI's
# runner-selftest job, and by hand: `bash check-runner.sh`.
#
# It never touches the real tests/.last-run/: TEST_OUT_DIR points the runner at
# a temp folder, and TEST_LOCK_FILE points the machine-wide lock into the same
# temp folder, so the self-test never contends with a real suite. The cases in
# selftest-cases are plain node scripts and run without slot Chromes; the ones
# in selftest-open-cases and selftest-reload-cases need Chrome and
# puppeteer-core (`npm install` first).
set -u
cd "$(dirname "$0")" || exit 1

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
FAILED=0

ok()   { echo "  ok   - $1"; }
fail() { echo "  FAIL - $1"; FAILED=1; }

# The environment every runner in this file gets, set in one place.
# TEST_LOCK_FILE: a lock of its own in $WORK (see the top of the file).
LOCK="$WORK/test.lock"
selftest_env() {   # selftest_env <label>: fills ENV_ARGS
    ENV_ARGS=(TEST_CASES_DIR=selftest-cases TEST_OUT_DIR="$WORK/out-$1"
        TEST_JOBS=2 TEST_CASE_TIMEOUT=30 SELFTEST_MARKER="$WORK/marker-$1"
        TEST_LOCK_FILE="$LOCK" TEST_LOCK_POLL=0.2)
}

# runner <label> [VAR=value ...] bash run.sh [args]
# Runs the command with the self-test env; output goes to $WORK/<label>.out and
# the exit code is left in $CODE. A VAR=value given here replaces the default.
CODE=0
runner() {
    local label="$1"; shift
    selftest_env "$label"
    env "${ENV_ARGS[@]}" "$@" > "$WORK/$label.out" 2>&1
    CODE=$?
}
# runner_bg <label> ...: same, in the background; the runner's pid is in $BG_PID.
# `exec` makes the background process the runner itself, so $BG_PID is the pid
# the runner records in the lock as its own $$.
BG_PID=0
runner_bg() {
    local label="$1"
    selftest_env "$label"
    ( exec env "${ENV_ARGS[@]}" "${@:2}" > "$WORK/$label.out" 2>&1 ) &
    BG_PID=$!
}
lock_pid() { sed -n 's/^pid=//p' "$LOCK/info" 2>/dev/null; }
has() { grep -q -- "$2" "$WORK/$1.out"; }   # has <label> <fixed text>
# wait_for <label> <fixed text>: polls a background run's output for up to 15s.
wait_for() { for _ in $(seq 1 75); do has "$1" "$2" && return 0; sleep 0.2; done; return 1; }
# wait_file <path>: polls up to 15s for a non-empty file.
wait_file() { for _ in $(seq 1 75); do [ -s "$1" ] && return 0; sleep 0.2; done; return 1; }
write_lock() { mkdir -p "$LOCK"; printf 'repo=%s\npid=%s\nstarted=%s\n' "$1" "$2" "$3" > "$LOCK/info"; }   # write_lock <repo> <pid> <epoch>

echo "a failed npm install stops run.sh and all.sh before anything runs"
# A bare copy of the scripts with no node_modules and an npm that fails.
T="$WORK/npmfail"; mkdir -p "$T/tests/cases" "$T/bin"
cp ensure-kit.sh run.sh all.sh lint.sh sync.sh proc.sh package.json test-kit.config.sh "$T/tests/"
echo "console.log('RAN');" > "$T/tests/cases/01-x.js"
printf '#!/usr/bin/env bash\necho "npm $*" >> "%s/npm.calls"\nexit 1\n' "$T" > "$T/bin/npm"; chmod +x "$T/bin/npm"
( cd "$T/tests" && PATH="$T/bin:$PATH" TEST_LOCK_FILE="$LOCK" TEST_OUT_DIR="$T/out" bash run.sh > "$WORK/npm-run.out" 2>&1 ); CODE=$?
{ [ "$CODE" != 0 ] && ! grep -q "Running" "$WORK/npm-run.out" && ! grep -q RAN "$WORK/npm-run.out"; } && ok "run.sh stops when npm install fails" || fail "run.sh went on after npm install failed (exit $CODE)"
( cd "$T/tests" && PATH="$T/bin:$PATH" TEST_LOCK_FILE="$LOCK" TEST_OUT_DIR="$T/out" bash all.sh > "$WORK/npm-all.out" 2>&1 ); CODE=$?
{ [ "$CODE" != 0 ] && ! grep -q "Running" "$WORK/npm-all.out" && [ "$(tail -n 1 "$WORK/npm-all.out")" = "FAIL  npm ci" ]; } && ok "all.sh stops when npm ci fails" || fail "all.sh went on after npm ci failed (exit $CODE): $(cat "$WORK/npm-all.out")"

echo "sync.sh takes the machine-wide lock unless all.sh holds it"
mkdir -p "$T/firebase" "$T/tests/node_modules"
# The wrapper needs the pinned kit, so the made-up copy gets this one's files.
cp -r node_modules/web-test-kit "$T/tests/node_modules/"; rm -rf "$T/tests/node_modules/web-test-kit/node_modules"
printf '#!/usr/bin/env bash\nmkdir -p node_modules\nexit 0\n' > "$T/bin/npm"
# The stand-in npx (what runs the emulators) records what the lock looked like.
printf '#!/usr/bin/env bash\ncat "%s/info" > "%s/lock-seen" 2>/dev/null || echo none > "%s/lock-seen"\nexit 0\n' "$LOCK" "$T" "$T" > "$T/bin/npx"; chmod +x "$T/bin/npx"
( cd "$T/tests" && PATH="$T/bin:$PATH" TEST_LOCK_FILE="$LOCK" bash sync.sh > "$WORK/sync-alone.out" 2>&1 ); CODE=$?
{ [ "$CODE" = 0 ] && grep -q "^repo=" "$T/lock-seen" && grep -q "^pid=[0-9]" "$T/lock-seen"; } && ok "standalone sync.sh held the lock while the emulators ran" || fail "standalone sync.sh ran without the lock (exit $CODE): $(cat "$T/lock-seen" 2>/dev/null)"
[ ! -e "$LOCK" ] && ok "and released it" || fail "sync.sh left the lock"
( cd "$T/tests" && PATH="$T/bin:$PATH" TEST_LOCK_FILE="$LOCK" SYNC_ONLY=x bash sync.sh > "$WORK/sync-only.out" 2>&1 ); CODE=$?
{ [ "$CODE" = 0 ] && grep -q "^repo=" "$T/lock-seen"; } && ok "SYNC_ONLY runs take the lock too" || fail "SYNC_ONLY run ran without the lock"
sleep 60 & HOLDER=$!
write_lock kanban "$HOLDER" "$(date +%s)"
( cd "$T/tests" && PATH="$T/bin:$PATH" TEST_LOCK_FILE="$LOCK" TEST_LOCK_POLL=0.2 bash sync.sh > "$WORK/sync-wait.out" 2>&1 ) &
SW_PID=$!
sleep 2
{ ! grep -q PASS "$WORK/sync-wait.out" && grep -q "Waiting for it to finish" "$WORK/sync-wait.out"; } && ok "sync.sh waits while another run holds the lock" || fail "sync.sh did not wait for the held lock"
rm -rf "$LOCK"; kill "$HOLDER" 2>/dev/null
wait "$SW_PID"; grep -q "PASS  sync" "$WORK/sync-wait.out" && ok "and runs once the lock is free" || fail "sync.sh did not run after the lock was freed"
( cd "$T/tests" && PATH="$T/bin:$PATH" TEST_LOCK_FILE="$LOCK" TEST_LOCK_HELD=1 bash sync.sh > "$WORK/sync-held.out" 2>&1 ); CODE=$?
{ [ "$CODE" = 0 ] && grep -q "^none" "$T/lock-seen"; } && ok "with TEST_LOCK_HELD=1 it leaves the lock to its parent" || fail "TEST_LOCK_HELD=1 sync.sh took a lock"
# all.sh runs the real sync.sh: it must not wait on the lock all.sh itself holds.
( cd "$T/tests" && PATH="$T/bin:$PATH" TEST_LOCK_FILE="$LOCK" TEST_LOCK_POLL=0.2 TEST_CASES_DIR=cases TEST_OUT_DIR="$T/out2" TEST_LINT_CMD=true timeout 60 bash all.sh > "$WORK/all-real-sync.out" 2>&1 ); CODE=$?
{ [ "$CODE" = 0 ] && [ "$(tail -n 1 "$WORK/all-real-sync.out")" = "PASS  all" ] && grep -q "PASS  sync/sync.js" "$WORK/all-real-sync.out"; } && ok "all.sh runs sync.sh without deadlocking on its own lock" || fail "all.sh with the real sync.sh: exit $CODE: $(cat "$WORK/all-real-sync.out")"

# ── a failed app open leaves no Chrome ───────────────────────────────────────
echo "when openApp throws, no Chrome from the case is left running"
runner open TEST_CASES_DIR=selftest-open-cases TEST_SLOT_CHROME=1 TEST_JOBS=1 bash run.sh
[ "$CODE" = 0 ] && ok "open-throws case passed" || fail "open-throws case failed (exit $CODE): $(cat "$WORK/out-open/01-open-throws.log" 2>/dev/null)"
grep -q "slot Chrome: nothing left behind" "$WORK/out-open/01-open-throws.log" && ok "on a slot Chrome: no context or page left behind" || fail "slot Chrome check did not run"
grep -q "own Chrome: exited" "$WORK/out-open/01-open-throws.log" && ok "on its own Chrome: the Chrome exited" || fail "own Chrome check did not run"

# ── a board-shown reload is FLAKY ────────────────────────────────────────────
# selftest-reload-cases/01-reload.js hides the board on its first load only, so
# the library's board-shown helper really reloads (about 15 s of real wait) and
# the case passes on its first attempt. The runner must still list it as FLAKY.
echo "a case that passed only after the board-shown helper reloaded is FLAKY"
runner reload TEST_CASES_DIR=selftest-reload-cases TEST_SLOT_CHROME=1 TEST_JOBS=1 GITHUB_ACTIONS=true bash run.sh
[ "$CODE" = 0 ] && ok "the run exits 0" || fail "reload run exit $CODE"
grep -q "^FLAKY" "$WORK/out-reload/summary.txt" && grep -q "01-reload" "$WORK/out-reload/summary.txt" && ok "summary lists the case as FLAKY although it passed first time" || fail "01-reload not listed as FLAKY"
has reload "::warning" && ok "CI annotation printed" || fail "no ::warning annotation for the reload"
grep -q "^RESULT: FLAKY" "$WORK/out-reload/01-reload.log" && ok "the case's file says FLAKY" || fail "01-reload.log does not say FLAKY"

# ── all.sh: lint, then sync alongside the cases, one lock ────────────────────
# Lint and sync are stubs (TEST_LINT_CMD, TEST_SYNC_CMD); the cases are the
# made-up ones. The sync stub logs when it starts and ends.
echo "all.sh runs sync alongside the cases and fails if any part fails"
runner all-ok TEST_CASES="01-pass 03-flaky" TEST_LINT_CMD=true TEST_SYNC_CMD="echo sync-ran" bash all.sh
[ "$CODE" = 0 ] && [ "$(tail -n 1 "$WORK/all-ok.out")" = "PASS  all" ] && ok "everything passing: exit 0, last line PASS  all" || fail "all-passing run: exit $CODE, last line: $(tail -n 1 "$WORK/all-ok.out")"
has all-ok "sync-ran" && ok "sync's output is printed" || fail "sync's output missing"
[ ! -d "$LOCK" ] && ok "the lock is released at the end" || fail "the lock is still held after all.sh"

# A sync stub that prints a reload marker and a setup line: the summary shows
# FLAKY, and sync.log in the last-run folder holds the stub's whole output.
cat > "$WORK/marker-sync.sh" <<'EOF2'
echo "stub sync line one"
echo "setup: signing in A"
echo "FLAKY-MARKER: board-shown reload"
echo "stub sync last line"
EOF2
runner all-marker TEST_CASES="01-pass" TEST_LINT_CMD=true TEST_SYNC_CMD="bash $WORK/marker-sync.sh" bash all.sh
[ "$CODE" = 0 ] && ok "a marker in sync's output does not fail the run" || fail "marker run exit $CODE"
sed -n '/^FLAKY/,$p' "$WORK/out-all-marker/summary.txt" | grep -q "sync.*signing in A" && ok "summary shows sync's FLAKY line, naming the setup step" || fail "summary lacks sync's FLAKY line"
has all-marker "FLAKY" && ok "FLAKY is printed" || fail "FLAKY not printed by all.sh"
[ "$(cat "$WORK/out-all-marker/sync.log" 2>/dev/null)" = "$(bash "$WORK/marker-sync.sh")" ] && ok "sync.log holds the stub's whole output" || fail "sync.log differs from the stub's output"

# Sync really runs alongside a case. Each side waits (up to 10 s) for a file the
# other writes, so the two exit 0 only if they were running at the same time:
# a sync that ran before or after the cases would time out and fail the run.
OVD="$WORK/overlap-cases"; mkdir -p "$OVD"
cat > "$OVD/01-overlap.js" <<'EOF'
const fs = require('fs');
fs.writeFileSync(process.env.OVERLAP_CASE_FILE, 'x');
const began = Date.now();
(function poll() {
    if (fs.existsSync(process.env.OVERLAP_SYNC_FILE)) process.exit(0);
    if (Date.now() - began > 10000) { console.error('sync never started'); process.exit(1); }
    setTimeout(poll, 50);
})();
EOF
cat > "$WORK/overlap-sync.sh" <<'EOF'
: > "$OVERLAP_SYNC_FILE"
for i in $(seq 1 200); do [ -e "$OVERLAP_CASE_FILE" ] && exit 0; sleep 0.05; done
echo "no case ran while sync did"; exit 1
EOF
runner all-overlap TEST_CASES_DIR="$OVD" TEST_LINT_CMD=true TEST_SYNC_CMD="bash $WORK/overlap-sync.sh" \
    OVERLAP_CASE_FILE="$WORK/overlap-case-started" OVERLAP_SYNC_FILE="$WORK/overlap-sync-started" bash all.sh
[ "$CODE" = 0 ] && [ "$(tail -n 1 "$WORK/all-overlap.out")" = "PASS  all" ] && ok "sync and a case ran at the same time, under the one lock (no deadlock)" || fail "overlap run: exit $CODE: $(cat "$WORK/all-overlap.out")"

runner all-sync-fail TEST_CASES="01-pass" TEST_LINT_CMD=true TEST_SYNC_CMD=false bash all.sh
[ "$CODE" = 1 ] && [ "$(tail -n 1 "$WORK/all-sync-fail.out")" = "FAIL  sync" ] && ok "sync failing: exit 1, last line FAIL  sync" || fail "sync-fails run: exit $CODE, last line: $(tail -n 1 "$WORK/all-sync-fail.out")"

runner all-case-fail TEST_CASES="01-pass 02-fail" TEST_LINT_CMD=true TEST_SYNC_CMD=true bash all.sh
[ "$CODE" = 1 ] && [ "$(tail -n 1 "$WORK/all-case-fail.out")" = "FAIL  run: 02-fail.js" ] && ok "a case failing: exit 1, last line names it" || fail "case-fails run: exit $CODE, last line: $(tail -n 1 "$WORK/all-case-fail.out")"

runner all-lint-fail TEST_CASES="01-pass" TEST_LINT_CMD=false TEST_SYNC_CMD=true bash all.sh
[ "$CODE" = 1 ] && [ "$(tail -n 1 "$WORK/all-lint-fail.out")" = "FAIL  lint" ] && ok "lint failing: exit 1, last line FAIL  lint" || fail "lint-fails run: exit $CODE, last line: $(tail -n 1 "$WORK/all-lint-fail.out")"

echo "all.sh: serial cases wait for sync; one slot runs sync and the cases one after the other"
# selftest-serial-cases: 02 and 03 are parallel (0.8 s), 01 is serial. The sync
# stub takes 5 s, longer than the parallel batch, so a serial case that did not
# wait for sync would start inside it.
printf 'echo "start sync" >> "$SERIAL_LOG"\nsleep 5\necho "end sync" >> "$SERIAL_LOG"\n' > "$WORK/logging-sync.sh"
line() { grep -n -x -- "$2" "$1" | head -n 1 | cut -d: -f1; }   # line <file> <exact text>
SLOG="$WORK/all-serial-log"; : > "$SLOG"
runner all-serial TEST_CASES_DIR=selftest-serial-cases SERIAL_LOG="$SLOG" TEST_JOBS=3 TEST_LINT_CMD=true TEST_SYNC_CMD="bash $WORK/logging-sync.sh" bash all.sh
L_SYNC_START=$(line "$SLOG" "start sync"); L_SYNC_END=$(line "$SLOG" "end sync")
L_SERIAL_START=$(line "$SLOG" "start 01-serial"); L_PAR_END=$(line "$SLOG" "end 03-par-b")
{ [ "$CODE" = 0 ] && [ "$(tail -n 1 "$WORK/all-serial.out")" = "PASS  all" ]; } && ok "serial run through all.sh passes" || fail "all-serial run: exit $CODE"
{ [ -n "$L_SYNC_START" ] && [ -n "$L_PAR_END" ] && [ "$L_SYNC_START" -lt "$L_PAR_END" ] && [ "$L_PAR_END" -lt "$L_SYNC_END" ]; } && ok "the parallel cases ran alongside sync" || fail "parallel cases did not overlap sync: $(tr '\n' ',' < "$SLOG")"
{ [ -n "$L_SERIAL_START" ] && [ "$L_SERIAL_START" -gt "$L_SYNC_END" ]; } && ok "the serial case started only after sync ended" || fail "serial case ran while sync did: $(tr '\n' ',' < "$SLOG")"
[ "$(grep -c "^PASSED\|^  PASSED\|/ 3 passed" "$WORK/out-all-serial/summary.txt")" -ge 1 ] && ok "one combined summary covers all three cases" || fail "no combined summary"

SLOG="$WORK/all-one-slot-log"; : > "$SLOG"
runner all-one-slot TEST_CASES_DIR=selftest-serial-cases SERIAL_LOG="$SLOG" TEST_JOBS=1 TEST_LINT_CMD=true TEST_SYNC_CMD="bash $WORK/logging-sync.sh" bash all.sh
L_SYNC_START=$(line "$SLOG" "start sync"); L_SYNC_END=$(line "$SLOG" "end sync")
{ [ "$CODE" = 0 ] && [ -n "$L_SYNC_START" ] && [ "$L_SYNC_END" = "$((L_SYNC_START + 1))" ]; } && ok "TEST_JOBS=1: nothing ran inside sync" || fail "TEST_JOBS=1 overlapped sync (exit $CODE): $(tr '\n' ',' < "$SLOG")"

echo "all.sh: a TERM stops it at once, with sync's whole process tree and the lock"
SLOWC="$WORK/term-cases"; mkdir -p "$SLOWC"
echo "setInterval(() => {}, 1000);" > "$SLOWC/01-hang.js"
printf 'sleep 300 &\necho $! > "$TERM_CHILD_FILE"\nwait\n' > "$WORK/hang-sync.sh"
rm -f "$WORK/term-child"
runner_bg term-all TEST_CASES_DIR="$SLOWC" TEST_JOBS=3 TEST_CASE_TIMEOUT=300 TEST_LINT_CMD=true TEST_SYNC_CMD="bash $WORK/hang-sync.sh" TERM_CHILD_FILE="$WORK/term-child" bash all.sh
wait_file "$WORK/term-child" && ok "sync's grandchild process started" || fail "sync stub never started"
sleep 1
T0=$SECONDS
kill -TERM "$BG_PID" 2>/dev/null
wait "$BG_PID" 2>/dev/null
T_TERM=$((SECONDS - T0))
[ "$T_TERM" -le 8 ] && ok "all.sh ended ${T_TERM}s after the TERM" || fail "all.sh took ${T_TERM}s to stop"
CHILD=$(cat "$WORK/term-child" 2>/dev/null)
if [ -n "$CHILD" ] && kill -0 "$CHILD" 2>/dev/null; then fail "sync's grandchild (pid $CHILD) is still running"; kill -9 "$CHILD" 2>/dev/null; else ok "sync's whole process tree is gone"; fi
[ ! -e "$LOCK" ] && ok "the lock is released" || fail "the lock is still held after the TERM"

echo
if [ "$FAILED" = 0 ]; then
    echo "runner self-test: all checks passed"
else
    echo "runner self-test: FAILED. Runner outputs follow."
    for f in "$WORK"/*.out; do echo "--- $f"; cat "$f"; done
fi
exit "$FAILED"
