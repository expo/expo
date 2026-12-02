#!/usr/bin/env bash
set -euo pipefail

platform=$1
feature=${E2E_FEATURE:-all}
case "$platform" in
  ios) build_id=${E2E_IOS_BUILD_ID:-} ;;
  android) build_id=${E2E_ANDROID_BUILD_ID:-} ;;
  *) echo "Unknown E2E platform: $platform" >&2; exit 1 ;;
esac

if [[ -z "$build_id" || -z "${EXPO_TOKEN:-}" ]]; then
  echo "The E2E job needs a build ID from this workflow and an Expo Workflows token." >&2
  exit 1
fi

args=(--target "$platform" --reporter list,junit --trace on --video retain-on-failure)
if [[ "$feature" != all ]]; then
  if [[ ! "$feature" =~ ^[a-z0-9][a-z0-9-]*$ || ! -f "e2e/$feature.e2e.ts" ]]; then
    echo "Unknown E2E feature: $feature. Use a feature file name from e2e/ or all." >&2
    exit 1
  fi
  args+=("e2e/$feature.e2e.ts")
fi

exec pnpm test:e2e:device "${args[@]}"
