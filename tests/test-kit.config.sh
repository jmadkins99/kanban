#!/usr/bin/env bash
# The kit runner's settings for kanban (see web-test-kit's README). The runner
# sources this file; it is not run.
# shellcheck disable=SC2034 # the kit's runner reads these after sourcing this file
KIT_LOCK_REPO=kanban
KIT_NUMBERED_CASES=0                          # cases are named, not numbered
KIT_SERIAL=1                                  # `// @serial: <why>` cases run alone, after the batch
KIT_FAILED_CASES_LINE=1                       # a failed run ends `FAIL  cases: a.js b.js`
KIT_HOLD_LOCK=1                               # all.sh holds the lock through a holder run
KIT_LOCK_HELD=1                               # ...and the runs it starts do not wait on it
KIT_SERIAL_GATE=1                             # serial cases wait for sync (all.sh's gate file)
KIT_FLAKY_MARKER='FLAKY-MARKER:'              # lib.js's board-shown reload
KIT_NOMATCH_LOCK_CHECK=1
KIT_CACHE_BUST_DIRS=(js css extras)
