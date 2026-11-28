#!/usr/bin/env bash
# The cache-busting check, run by lint.sh. Every local <script src> and
# <link rel=stylesheet> in index.html carries the same ?v=N, so a browser never
# runs a new index.html against a cached old js/, css/ or extras/ file. Fails,
# naming the cause, when:
#   1. the local ?v= numbers differ, or a local script or stylesheet has none;
#   2. a file under js/, css/ or extras/ differs from the merge base with
#      origin/main (committed or not, untracked included) and N is not greater
#      than N on origin/main. A change to index.html alone needs no bump.
# Check 2 is skipped on branch main and where origin/main can't be found; CI's
# lint job checks out with fetch-depth: 0 so that it is there.
# Usage: bash cache-bust.sh [repo root], by default this script's repo.
# Self-test: check-cache-bust.sh.
set -u
cd "${1:-$(dirname "$0")/..}" || exit 1
BASE=origin/main
DIRS=(js css extras)

fail() { echo "FAIL  cache-bust: $1"; FAILED=1; }
FAILED=0

# assets: reads an index.html on stdin and prints "<path><TAB><N>" for each
# local script and stylesheet, N empty when the path has no ?v=N.
assets() {
    local tag url
    grep -oE '<(script|link)[[:space:]][^>]*>' | while IFS= read -r tag; do
        if [[ $tag == '<link'* ]]; then
            [[ $tag =~ rel=\"?stylesheet ]] || continue
            [[ $tag =~ href=\"([^\"]*)\" ]] || continue
        else
            [[ $tag =~ src=\"([^\"]*)\" ]] || continue
        fi
        url=${BASH_REMATCH[1]}
        [[ $url =~ ^([a-zA-Z][a-zA-Z0-9+.-]*:|//) ]] && continue   # https:, data:, //host
        if [[ $url =~ ^([^?#]*)\?(.*&)?v=([0-9]+)(&|#|$) ]]; then
            printf '%s\t%s\n' "${BASH_REMATCH[1]}" "${BASH_REMATCH[3]}"
        else
            printf '%s\t\n' "${url%%[?#]*}"
        fi
    done
}

# Check 1: one N for every local script and stylesheet.
LIST=$(assets < index.html)
N=""
if [ -z "$LIST" ]; then
    fail "found no local <script src> or <link rel=stylesheet> in index.html"
else
    while IFS=$'\t' read -r path v; do
        [ -n "$v" ] || fail "index.html: $path has no ?v=N"
    done <<< "$LIST"
    VERSIONS=$(cut -f2 <<< "$LIST" | grep . | sort -un)
    if [ "$(grep -c . <<< "$VERSIONS")" -gt 1 ]; then
        fail "index.html's ?v= numbers differ; set them all to one N:"
        while IFS=$'\t' read -r path v; do
            [ -n "$v" ] && echo "        $path?v=$v"
        done <<< "$LIST"
    fi
    N=$(tail -n 1 <<< "$VERSIONS")
fi

# Check 2: a change under js/, css/ or extras/ raises N above origin/main's.
if [ "$(git symbolic-ref --short -q HEAD)" = main ]; then
    :   # on main itself there is nothing to compare with
elif ! git rev-parse -q --verify "$BASE^{commit}" > /dev/null; then
    echo "note  cache-bust: no $BASE here, so the ?v= bump check is skipped"
elif MB=$(git merge-base "$BASE" HEAD); then
    CHANGED=$( { git diff --name-only "$MB" -- "${DIRS[@]}"
                 git ls-files --others --exclude-standard -- "${DIRS[@]}"; } | sort -u)
    MAIN_N=$(git show "$BASE:index.html" 2> /dev/null | assets | cut -f2 | grep . | sort -n | tail -n 1)
    if [ -n "$CHANGED" ] && [ -n "$MAIN_N" ] && [ -n "$N" ] && [ "$N" -le "$MAIN_N" ]; then
        COUNT=$(grep -c . <<< "$CHANGED")
        MORE=""; [ "$COUNT" -gt 1 ] && MORE=" and $((COUNT - 1)) more"
        fail "$(head -n 1 <<< "$CHANGED")$MORE changed since $BASE, but ?v= is $N and $BASE's is $MAIN_N: bump every ?v= to $((MAIN_N + 1))"
    fi
else
    echo "note  cache-bust: HEAD shares no history with $BASE, so the ?v= bump check is skipped"
fi

exit $FAILED
