#!/bin/bash
set -euo pipefail

# Runs the "Build ExpoModulesJSI" phase. Expo's SwiftPM plugin adds the phase to apps that consume
# Expo modules through Swift Package Manager, and prebuild copies it to framework targets such as
# the expo-brownfield framework. The plugin's launcher in that phase resolves react-native and this
# package at build time, then runs this script with RN_DIR set to the react-native package.
#
# npm ships ExpoModulesJSI as a headers-only XCFramework, because the framework must be compiled
# against the app's React Native. Swift packages compile against those headers; this phase builds
# the real ExpoModulesJSI.framework and puts it where the target links it. An app target also
# embeds and signs it.

: "${RN_DIR:?RN_DIR must point at the react-native package of the app}"
JSI_DIR="$(cd "$(dirname "$0")/../.." && pwd)"

case "${PLATFORM_NAME:-}" in
  iphoneos) SLICE=ios-arm64 ;;
  iphonesimulator) SLICE=ios-arm64_x86_64-simulator ;;
  *)
    echo "error: ExpoModulesJSI cannot be built for the platform '${PLATFORM_NAME:-}'. Swift Package Manager support in Expo covers iOS and the iOS Simulator only. Build for one of those." >&2
    exit 1
    ;;
esac

# One per build folder, so Clean Build Folder rebuilds it. Every configuration in the folder
# shares it: build-xcframework.sh always builds Release.
JSI_ROOT="$OBJROOT/ExpoModulesJSI"

# build-xcframework.sh reads headers from a CocoaPods-shaped Headers/Public tree. A SwiftPM app has
# no Pods, so stage one from React Native's source and the SwiftPM artifacts in build/xcframeworks.
STAGE="$JSI_ROOT/pods-stage"
PUBLIC="$STAGE/Headers/Public"
XCFRAMEWORKS="$SRCROOT/build/xcframeworks"
REACT_HEADERS="$XCFRAMEWORKS/ReactNativeHeaders.xcframework/$SLICE/Headers"
# When React Native is built from source, its headers are a source target instead.
REACT_SOURCE_HEADERS="$XCFRAMEWORKS/ReactNativeHeadersTarget/include"
if [ ! -d "$REACT_HEADERS" ] && [ -d "$REACT_SOURCE_HEADERS" ]; then
  REACT_HEADERS="$REACT_SOURCE_HEADERS"
fi
DEPENDENCIES_HEADERS="$XCFRAMEWORKS/ReactNativeDependenciesHeaders.xcframework/$SLICE/Headers"
for required in "$REACT_HEADERS/hermes/hermes.h" "$DEPENDENCIES_HEADERS/folly"; do
  if [ ! -e "$required" ]; then
    echo "error: ExpoModulesJSI could not be built because $required is missing. It comes from React Native's Swift Package Manager artifacts, which are not set up for this app. Run \`node $RN_DIR/scripts/setup-apple-spm.js update\` from the app root (the directory above $SRCROOT), then build again." >&2
    exit 1
  fi
done

# Targets in the same build folder, such as an app and the expo-brownfield framework, each run
# this phase and share JSI_ROOT, the framework in BUILT_PRODUCTS_DIR and the dSYM folder. Xcode can
# run their phases in parallel, so the rest of this script runs again under lockf. The kernel holds
# the lock and releases it when the holder exits, even when the holder is killed. -k keeps the file:
# without it, lockf deletes the file while a waiter can still lock the deleted copy.
LOCK="$JSI_ROOT/build.lock"
if [ -z "${EXPO_JSI_LOCK_HELD:-}" ]; then
  LOCK_TIMEOUT_SECONDS="${EXPO_JSI_LOCK_TIMEOUT_SECONDS:-900}"
  mkdir -p "$JSI_ROOT"
  if ! /usr/bin/lockf -k -s -t 0 "$LOCK" true; then
    echo "Waiting for another Build ExpoModulesJSI phase in this build folder to finish"
  fi
  status=0
  EXPO_JSI_LOCK_HELD=1 /usr/bin/lockf -k -t "$LOCK_TIMEOUT_SECONDS" "$LOCK" "$BASH" "$0" "$@" ||
    status=$?
  # 75 is EX_TEMPFAIL: lockf timed out and did not run the script.
  if [ "$status" -eq 75 ]; then
    echo "error: ExpoModulesJSI could not be built because another Build ExpoModulesJSI phase held the lock $LOCK for ${LOCK_TIMEOUT_SECONDS}s. Wait for the other build in this build folder to finish, or stop it, then build again." >&2
    exit 1
  fi
  exit "$status"
fi

stage_link() {
  mkdir -p "$(dirname "$PUBLIC/$2")"
  ln -sfn "$1" "$PUBLIC/$2"
}
# Also listed in tools/src/prebuilds/CustomBuild.ts (RN_HEADER_POD_LAYOUT) and in
# packages/expo-modules-jsi/apple/Package.swift (headerSearchPaths). A header root added to one must
# be added to the others, or SwiftPM apps fail at build time with a missing header.
stage_link "$RN_DIR/ReactCommon/jsi/jsi" React-jsi/jsi
stage_link "$RN_DIR/ReactCommon/react/renderer/runtimescheduler" React-runtimescheduler/react/renderer/runtimescheduler
stage_link "$RN_DIR/ReactCommon/react/renderer/consistency" React-rendererconsistency/react/renderer/consistency
stage_link "$RN_DIR/ReactCommon/react/performance/timeline" React-performancetimeline/react/performance/timeline
stage_link "$RN_DIR/ReactCommon/react/timing" React-timing/react/timing
stage_link "$RN_DIR/ReactCommon/react/debug" React-debug/react/debug
stage_link "$RN_DIR/ReactCommon/callinvoker/ReactCommon" React-callinvoker/ReactCommon
stage_link "$RN_DIR/ReactCommon/runtimeexecutor/ReactCommon" React-runtimeexecutor/ReactCommon
stage_link "$REACT_HEADERS/hermes" hermes-engine/hermes
stage_link "$DEPENDENCIES_HEADERS" ReactNativeDependencies

# build-xcframework.sh hashes this file, so a React Native upgrade rebuilds the framework.
RN_VERSION="$(plutil -extract version raw -o - "$RN_DIR/package.json")"
PODSPEC="$STAGE/Local Podspecs/React-Core.podspec.json"
PODSPEC_JSON="{\"name\":\"React-Core\",\"version\":\"$RN_VERSION\"}"
if [ ! -f "$PODSPEC" ] || [ "$(cat "$PODSPEC")" != "$PODSPEC_JSON" ]; then
  mkdir -p "$(dirname "$PODSPEC")"
  printf '%s' "$PODSPEC_JSON" >"$PODSPEC"
fi

EXPO_CUSTOM_BUILD_ROOT="$JSI_ROOT/custom-build" PODS_ROOT="$STAGE" REACT_NATIVE_PATH="$RN_DIR" \
  "$JSI_DIR/apple/scripts/build-xcframework.sh"

FRAMEWORK="$JSI_ROOT/custom-build/Products/ExpoModulesJSI.xcframework/$SLICE/ExpoModulesJSI.framework"

# The link: the ExpoModulesJSILink target of the generated ExpoModulesJSIHeaders package passes
# `-framework ExpoModulesJSI` to the app's link step, and BUILT_PRODUCTS_DIR is on its framework
# search path.
/usr/bin/rsync -a --delete "$FRAMEWORK/" "$BUILT_PRODUCTS_DIR/ExpoModulesJSI.framework/"

# The App Store rejects frameworks nested in a framework or an app extension, so only an app
# target embeds ExpoModulesJSI. Other targets link it, and the app that hosts them embeds it.
if [ "${WRAPPER_EXTENSION:-}" = "app" ]; then
  EMBEDDED="$TARGET_BUILD_DIR/$FRAMEWORKS_FOLDER_PATH/ExpoModulesJSI.framework"
  # rsync creates only the last path component, and this phase can run before Xcode creates Frameworks/.
  mkdir -p "$TARGET_BUILD_DIR/$FRAMEWORKS_FOLDER_PATH"
  /usr/bin/rsync -a --delete "$FRAMEWORK/" "$EMBEDDED/"
  if [ "${CODE_SIGNING_ALLOWED:-YES}" != "NO" ]; then
    /usr/bin/codesign --force --sign "${EXPANDED_CODE_SIGN_IDENTITY:--}" --timestamp=none \
      --preserve-metadata=identifier,entitlements,flags "$EMBEDDED"
  fi
fi

# Archives collect dSYMs from DWARF_DSYM_FOLDER_PATH; without this one, JSI crashes are not
# symbolicated.
if [ -d "$FRAMEWORK.dSYM" ] && [ -n "${DWARF_DSYM_FOLDER_PATH:-}" ]; then
  mkdir -p "$DWARF_DSYM_FOLDER_PATH"
  /usr/bin/rsync -a --delete "$FRAMEWORK.dSYM/" "$DWARF_DSYM_FOLDER_PATH/ExpoModulesJSI.framework.dSYM/"
fi
echo "Build ExpoModulesJSI phase finished in ${SECONDS}s"
