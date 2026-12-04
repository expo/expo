#!/usr/bin/env bash
set -euo pipefail

target=${1:-}
case "$target" in
  ios) build_id=${OBSERVE_TESTER_IOS_BUILD_ID:?Set OBSERVE_TESTER_IOS_BUILD_ID to the iOS simulator build ID.} ;;
  android) build_id=${OBSERVE_TESTER_ANDROID_BUILD_ID:?Set OBSERVE_TESTER_ANDROID_BUILD_ID to the Android APK build ID.} ;;
  *) echo "Unknown E2E platform: $target. Choose ios or android." >&2; exit 1 ;;
esac

OBSERVE_E2E_PROJECT_ID=$(node -p 'require("./app.json").expo.extra.eas.projectId')
export OBSERVE_E2E_PROJECT_ID
export OBSERVE_E2E_NAVIGATION=router

args=(--target "$target" --exclude-tag local-only --reporter list,junit --trace on --video retain-on-failure)
if [[ -n "${OBSERVE_E2E_TEST_FILTER:-}" ]]; then
  args+=(--grep "$OBSERVE_E2E_TEST_FILTER")
fi

echo "Testing $target build $build_id"
exec pnpm test:e2e:device "${args[@]}"
