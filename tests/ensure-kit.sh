# shellcheck shell=bash
# Sourced by run.sh and lint.sh from the tests folder: reinstalls when the
# installed web-test-kit's version is not the pinned tag's (also when
# node_modules or the kit is missing), and exits 1 if the install fails.
pin="$(sed -n 's/.*"web-test-kit": *"[^#]*#v\([^"]*\)".*/\1/p' package.json)"
have="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' node_modules/web-test-kit/package.json 2>/dev/null | head -n1)"
[ "$have" = "$pin" ] || npm install --silent --no-audit --no-fund || exit 1
