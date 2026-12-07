#!/usr/bin/env bash
set -euo pipefail

target=${1:-}
feature=${E2E_FEATURE:-all}
case "$target" in
  ios|android|--validate-feature) ;;
  *) echo "Unknown E2E platform: $target" >&2; exit 1 ;;
esac

if [[ "$feature" != all ]] &&
   [[ ! "$feature" =~ ^[a-z0-9][a-z0-9-]*$ || ! -f "e2e/$feature.e2e.ts" ]]; then
  echo "Unknown E2E feature: $feature. Use a feature file name from e2e/ or all." >&2
  exit 1
fi

if [[ "$target" == --validate-feature ]]; then
  exit 0
fi

build_id_var="ROUTER_TESTER_$(tr '[:lower:]' '[:upper:]' <<< "$target")_BUILD_ID"
if [[ -z "${!build_id_var:-}" ]]; then
  echo "$build_id_var is not set, so e2e would use a local device. Set it to the ID of a finished Expo Build." >&2
  exit 1
fi

args=(--target "$target" --reporter list,junit --trace on --video retain-on-failure)
if [[ "$feature" != all ]]; then
  args+=("e2e/$feature.e2e.ts")
fi

exec pnpm test:e2e:device "${args[@]}"
