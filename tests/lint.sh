#!/usr/bin/env bash
# Lints the app (index.html and js/) and the tests with eslint.config.js: a
# name used that nothing defines, and in the tests an unused import or
# variable. Then cache-bust.sh: every local ?v= in index.html is the same N,
# and a change under js/, css/ or extras/ raises it above origin/main's. Fast,
# no browser. Also that the Firebase SDK version js/sync.js loads is the one
# package.json pins for the sync tests' local copy, that sync's shards run each
# scenario once (check-sync-shards.sh), and shellcheck (warning
# severity) on the test scripts when it is installed. Exits non-zero on any problem.
set -u
cd "$(dirname "$0")" || exit 1

[ -d node_modules ] || npm ci --no-audit --no-fund || exit 1

ESLINT=0; ( cd .. && tests/node_modules/.bin/eslint -c tests/eslint.config.js index.html js tests --ignore-pattern "tests/node_modules/" ) || ESLINT=1
CACHE_BUST=0; bash cache-bust.sh || CACHE_BUST=1
APP_SDK=$(grep -o "gstatic.com/firebasejs/[0-9.]*/" ../js/sync.js | head -n 1 | grep -o "[0-9][0-9.]*[0-9]")
TEST_SDK=$(node -p "require('./package.json').devDependencies.firebase")
SYNC_SHARDS=0; bash check-sync-shards.sh || SYNC_SHARDS=1
SDK=0
if [ -z "$APP_SDK" ] || [ "$APP_SDK" != "$TEST_SDK" ]; then
    echo "FAIL  Firebase SDK version: js/sync.js loads '$APP_SDK', tests/package.json pins '$TEST_SDK'"; SDK=1
fi
# Warning-severity check of every test script, in all subfolders (CI asserts
# that it is installed, then this is its one scan).
SHELLCHECK=0
if command -v shellcheck >/dev/null 2>&1; then
    find . -name node_modules -prune -o -name '*.sh' -print0 | xargs -0 shellcheck -S warning || SHELLCHECK=1
else
    echo "skip  shellcheck (not on PATH)"
fi
[ $ESLINT -eq 0 ] && [ $SDK -eq 0 ] && [ $CACHE_BUST -eq 0 ] && [ $SHELLCHECK -eq 0 ] && [ $SYNC_SHARDS -eq 0 ] && echo "PASS  lint"
