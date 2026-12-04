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

OBSERVE_E2E_LOG_DIR=$(mktemp -d)
export OBSERVE_E2E_LOG_DIR
export OBSERVE_E2E_CLI="$PWD/scripts/log-eas-cli.sh"
collect_logs() {
  mkdir -p .e2e/cli
  mv "$OBSERVE_E2E_LOG_DIR"/* .e2e/cli/
  rmdir "$OBSERVE_E2E_LOG_DIR"
}
trap collect_logs EXIT

args=(--target "$target" --exclude-tag local-only --reporter list,junit --trace on --video on)
if [[ -n "${OBSERVE_E2E_TEST_FILTER:-}" ]]; then
  args+=(--grep "$OBSERVE_E2E_TEST_FILTER")
fi

echo "Testing $target build $build_id"
{
  printf '$ pnpm test:e2e:device'
  printf ' %q' "${args[@]}"
  printf '\n'
  pnpm test:e2e:device "${args[@]}"
} 2>&1 | tee "$OBSERVE_E2E_LOG_DIR/runner.log"
