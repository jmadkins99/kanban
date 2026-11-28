#!/usr/bin/env bash
# Lints the app (index.html and js/) and the tests with eslint.config.js: a
# name used that nothing defines, and in the tests an unused import or
# variable. Then cache-bust.sh: every local ?v= in index.html is the same N,
# and a change under js/, css/ or extras/ raises it above origin/main's. Fast,
# no browser. Exits non-zero on any problem.
set -u
cd "$(dirname "$0")"

[ -d node_modules ] || npm ci --no-audit --no-fund || exit 1

ESLINT=0; ( cd .. && tests/node_modules/.bin/eslint -c tests/eslint.config.js index.html js tests --ignore-pattern "tests/node_modules/" ) || ESLINT=1
CACHE_BUST=0; bash cache-bust.sh || CACHE_BUST=1
[ $ESLINT -eq 0 ] && [ $CACHE_BUST -eq 0 ] && echo "PASS  lint"
