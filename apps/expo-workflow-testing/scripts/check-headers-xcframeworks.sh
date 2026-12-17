#!/bin/bash
# Checks that `et prebuild` wrote the compile-only headers xcframework of every product that sets
# `headersXCFramework: true` in its package's spm.config.json.
#
# Usage:
#   check-headers-xcframeworks.sh <package> [<package> ...]
#
# Packages are directory names under packages/, as passed to `et prebuild`.
# Set REPO_ROOT to check another tree; it defaults to the repository that holds this script.
#
# The expected path mirrors getHeadersXCFrameworkPath() in tools/src/prebuilds/HeadersXCFramework.ts
# and Package.buildPath in tools/src/Packages.ts. Internal packages have no output version prefix.

set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "Usage: $0 <package> [<package> ...]" >&2
  exit 2
fi

REPO_ROOT="${REPO_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)}"
BUILD_DIR="$REPO_ROOT/packages/precompile/.build"

FOUND=()
MISSING=()

folder_of_npm_name() {
  local package_json
  for package_json in "$REPO_ROOT"/packages/*/package.json; do
    if [ "$(jq -r '.name // empty' "$package_json")" = "$1" ]; then
      basename "$(dirname "$package_json")"
      return
    fi
  done
}

# `et prebuild` also builds unbuilt dependencies (expo-modules-core pulls in expo-modules-jsi),
# so check every package that has build output, not only the ones passed in.
PACKAGES=("$@")
for config in "$REPO_ROOT"/packages/*/spm.config.json; do
  dir=$(basename "$(dirname "$config")")
  name=$(jq -r --arg dir "$dir" '.name // $dir' "$REPO_ROOT/packages/$dir/package.json")
  if [ -d "$BUILD_DIR/$name/output" ] && [[ " $* " != *" $dir "* ]]; then
    PACKAGES+=("$dir")
  fi
done

for pkg in "${PACKAGES[@]}"; do
  config="$REPO_ROOT/packages/$pkg/spm.config.json"
  if [ ! -f "$config" ]; then
    folder=$(folder_of_npm_name "$pkg")
    if [ -n "$folder" ]; then
      echo "Error: cannot find packages/$pkg/spm.config.json, so the headers xcframeworks of $pkg cannot be checked. This script takes folder names under packages/: pass $folder, not $pkg." >&2
      exit 2
    fi
    if [ -f "$REPO_ROOT/packages/expo-modules-autolinking/external-configs/ios/$pkg/spm.config.json" ]; then
      echo "Skipping $pkg: external package; this check covers packages/ only."
      continue
    fi
    echo "Error: cannot check the headers xcframeworks of $pkg: it is not a folder under packages/ with an spm.config.json, and not an external package in packages/expo-modules-autolinking/external-configs/ios/. Check the spelling, or leave out a package that has no spm.config.json." >&2
    exit 2
  fi

  npm_name=$(jq -r --arg dir "$pkg" '.name // $dir' "$REPO_ROOT/packages/$pkg/package.json")
  products=$(jq -r '.products[]? | select(.headersXCFramework == true) | .name' "$config")
  if [ -z "$products" ]; then
    echo "Skipping $pkg: no product sets headersXCFramework."
    continue
  fi

  for product in $products; do
    xcframework="$BUILD_DIR/$npm_name/output/headers/xcframeworks/${product}Headers.xcframework"
    if [ -f "$xcframework/Info.plist" ]; then
      echo "Found   $pkg: ${xcframework#"$REPO_ROOT"/}"
      FOUND+=("$xcframework")
    else
      echo "Missing $pkg: ${xcframework#"$REPO_ROOT"/}"
      MISSING+=("$pkg: ${product}Headers.xcframework")
    fi
  done
done

if [ "${#MISSING[@]}" -gt 0 ]; then
  {
    echo ""
    echo "Error: ${#MISSING[@]} headers xcframework(s) are missing or have no Info.plist:"
    printf '  - %s\n' "${MISSING[@]}"
    echo "Cause: \`et prebuild\` did not write the headers stand-in for a product that sets"
    echo "headersXCFramework: true, or it wrote it to another path."
    echo "Next step: read the prebuild log for the \"Wrote <Product>Headers.xcframework\" line of each"
    echo "product above. If the path changed, update this script to match"
    echo "getHeadersXCFrameworkPath() in tools/src/prebuilds/HeadersXCFramework.ts."
  } >&2
  exit 1
fi

if [ "${#FOUND[@]}" -eq 0 ]; then
  echo "No product of these packages sets headersXCFramework. Nothing to check."
else
  echo "All ${#FOUND[@]} headers xcframework(s) found."
fi
