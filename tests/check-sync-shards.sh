#!/usr/bin/env bash
# Checks that sync's 3 shards together run every scenario of sync/sync.js
# exactly once, and that `rules` is the last scenario of its shard. Uses
# SYNC_LIST=1, which only lists the selection, so it needs no emulator. Run by
# lint.sh, and by hand after changing the shard numbers in sync/sync.js.
set -u -o pipefail
cd "$(dirname "$0")" || exit 1

list() { env -u SYNC_ONLY -u SYNC_SHARD SYNC_LIST=1 "$@" node sync/sync.js | sed 's/^[0-9]*: //'; }

all=$(list env) || { echo "FAIL  sync shards: could not list the scenarios"; exit 1; }
union=''
for i in 1 2 3; do
    shard=$(list env SYNC_SHARD="$i/3") || { echo "FAIL  sync shards: shard $i/3 did not list"; exit 1; }
    union+="$shard"$'\n'
    [ "$(printf '%s\n' "$shard" | grep -c .)" -gt 0 ] || { echo "FAIL  sync shards: shard $i/3 is empty"; exit 1; }
    if printf '%s\n' "$shard" | grep -qx rules && [ "$(printf '%s\n' "$shard" | tail -n 1)" != rules ]; then
        echo "FAIL  sync shards: rules is not last in shard $i/3"; exit 1
    fi
done
if [ "$(printf '%s\n' "$all" | sort)" != "$(printf '%s' "$union" | sort)" ]; then
    echo "FAIL  sync shards: the shards' scenarios differ from the registry (a scenario missing or run twice)"
    diff <(printf '%s\n' "$all" | sort) <(printf '%s' "$union" | sort)
    exit 1
fi
echo "PASS  sync shards: $(printf '%s\n' "$all" | wc -l | tr -d ' ') scenarios, each in one of 3 shards"
