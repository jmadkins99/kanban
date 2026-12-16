#!/usr/bin/env bash
# Lints the app (index.html and js/) and the tests with eslint.config.js: a
# name used that nothing defines, and in the tests an unused import or
# variable. Then web-test-kit's cache-bust.sh: every local ?v= in index.html is
# the same N, and a change under js/, css/ or extras/ raises it above
# origin/main's (folders in test-kit.config.sh). Fast,
# no browser. Also that the Firebase SDK version js/sync.js loads is the one
# package.json pins for the sync tests' local copy, that sync's shards run each
# scenario once (check-sync-shards.sh), and web-test-kit's shellcheck check
# (warning severity) on the test scripts when it is installed. Exits non-zero on any problem.
set -u
cd "$(dirname "$0")" || exit 1

# Reinstalls the kit when it is missing or not the pinned version (as run.sh does).
# shellcheck source=ensure-kit.sh
source ./ensure-kit.sh

ESLINT=0; ( cd .. && tests/node_modules/.bin/eslint -c tests/eslint.config.js index.html js tests --ignore-pattern "tests/node_modules/" ) || ESLINT=1
CACHE_BUST=0; bash node_modules/web-test-kit/cache-bust.sh || CACHE_BUST=1
APP_SDK=$(grep -o "gstatic.com/firebasejs/[0-9.]*/" ../js/sync.js | head -n 1 | grep -o "[0-9][0-9.]*[0-9]")
TEST_SDK=$(node -p "require('./package.json').devDependencies.firebase")
SYNC_SHARDS=0; bash check-sync-shards.sh || SYNC_SHARDS=1
SDK=0
if [ -z "$APP_SDK" ] || [ "$APP_SDK" != "$TEST_SDK" ]; then
    echo "FAIL  Firebase SDK version: js/sync.js loads '$APP_SDK', tests/package.json pins '$TEST_SDK'"; SDK=1
fi
# Warning-severity check of every test script, in all subfolders (CI asserts
# that shellcheck is installed; the kit's check skips when it is not).
SHELLCHECK=0; bash node_modules/web-test-kit/check-shellcheck.sh || SHELLCHECK=1
[ $ESLINT -eq 0 ] && [ $SDK -eq 0 ] && [ $CACHE_BUST -eq 0 ] && [ $SHELLCHECK -eq 0 ] && [ $SYNC_SHARDS -eq 0 ] && echo "PASS  lint"
