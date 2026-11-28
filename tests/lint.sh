#!/usr/bin/env bash
# Lints the app (index.html and js/) and the tests with eslint.config.js: a
# name used that nothing defines, and in the tests an unused import or
# variable. Then cache-bust.sh: every local ?v= in index.html is the same N,
# and a change under js/, css/ or extras/ raises it above origin/main's. Fast,
# no browser. Also shellcheck (warning severity) on the test scripts when it
# is installed. Exits non-zero on any problem.
set -u
cd "$(dirname "$0")" || exit 1

[ -d node_modules ] || npm ci --no-audit --no-fund || exit 1

ESLINT=0; ( cd .. && tests/node_modules/.bin/eslint -c tests/eslint.config.js index.html js tests --ignore-pattern "tests/node_modules/" ) || ESLINT=1
CACHE_BUST=0; bash cache-bust.sh || CACHE_BUST=1
# Warning-severity check of every test script (CI always has shellcheck).
SHELLCHECK=0
if command -v shellcheck >/dev/null 2>&1; then
    shellcheck -S warning ./*.sh sync/*.sh || SHELLCHECK=1
else
    echo "skip  shellcheck (not on PATH)"
fi
[ $ESLINT -eq 0 ] && [ $CACHE_BUST -eq 0 ] && [ $SHELLCHECK -eq 0 ] && echo "PASS  lint"
