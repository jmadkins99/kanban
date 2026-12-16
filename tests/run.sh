#!/usr/bin/env bash
# The test runner is web-test-kit's (pinned in package.json); this thin script
# starts it from this folder. Settings are in test-kit.config.sh.
cd "$(dirname "$0")" || exit 1
# Reinstalls the kit when its installed version is not the pinned tag's.
source ./ensure-kit.sh
exec bash node_modules/web-test-kit/run.sh "$@"
