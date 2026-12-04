#!/usr/bin/env bash
# Builds ios/vec.xcframework from the sqlite-vec iOS loadable release.
# VERSION must match the Android binaries in android/vec.
set -euo pipefail

VERSION=0.1.7-alpha.2
SHORT_VERSION=0.1.7
# The iOS platform in ExpoSQLite.podspec. The release binaries declare minimums as low as
# iOS 5.0, which App Store validation rejects in an embedded framework's Info.plist.
DEPLOYMENT_TARGET=16.4
RELEASE_URL="https://github.com/asg017/sqlite-vec/releases/download/v$VERSION"

IOS_ARM64_SHA256=7d4c1ec45d5a3ec4b9214bb02dc7bc6abd90a89fc00b6b7dd629ee0fd903c10c
IOSSIMULATOR_ARM64_SHA256=4e4dcca2a4f374c2fa0f9fb15cf996a2349e6bd49ec40bd52a5f176dc3766506
IOSSIMULATOR_X86_64_SHA256=46270c48a1d339e76e059285b787a75c921c544ea945bc3f96462ea1ffa7afa4

for tool in otool lipo install_name_tool codesign xcodebuild; do
  if ! command -v "$tool" > /dev/null; then
    echo "error: $tool is missing. Install Xcode and select it with xcode-select, then run this script again." >&2
    exit 1
  fi
done

OUTPUT="$(cd "$(dirname "$0")/../ios" && pwd)/vec.xcframework"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

# Prints the path of the extracted vec0.dylib.
download_dylib() {
  local target=$1 expected_sha256=$2
  local asset="sqlite-vec-$VERSION-loadable-$target.tar.gz"
  local archive="$WORK_DIR/$asset"

  if ! curl --fail --silent --show-error --location --output "$archive" "$RELEASE_URL/$asset"; then
    echo "error: Could not download $asset from $RELEASE_URL. Check the network connection and that the release still has this asset." >&2
    exit 1
  fi
  local actual_sha256
  actual_sha256="$(shasum -a 256 "$archive" | cut -d ' ' -f 1)"
  if [[ "$actual_sha256" != "$expected_sha256" ]]; then
    echo "error: $asset has SHA-256 $actual_sha256, but the script pins $expected_sha256." >&2
    echo "The release asset changed or the download is corrupt. Check the release on GitHub before you update the pinned value." >&2
    exit 1
  fi

  mkdir "$WORK_DIR/$target"
  tar -xzf "$archive" -C "$WORK_DIR/$target" vec0.dylib
  echo "$WORK_DIR/$target/vec0.dylib"
}

# Reads LC_BUILD_VERSION, or LC_VERSION_MIN_IPHONEOS in older binaries.
min_os_version() {
  otool -l "$1" | awk '
    $2 == "LC_BUILD_VERSION" { field = "minos" }
    $2 == "LC_VERSION_MIN_IPHONEOS" { field = "version" }
    field != "" && $1 == field { print $2; exit }
  '
}

# Usage: make_framework <dir> <CFBundleSupportedPlatforms value> <dylib>...
make_framework() {
  local framework="$1/vec.framework" platform=$2
  shift 2

  local min_os
  min_os="$(
    {
      echo "$DEPLOYMENT_TARGET"
      for dylib in "$@"; do min_os_version "$dylib"; done
    } | sort -t . -k 1,1n -k 2,2n | tail -n 1
  )"

  mkdir -p "$framework"
  if [[ $# -eq 1 ]]; then
    cp "$1" "$framework/vec"
  else
    lipo -create "$@" -output "$framework/vec"
  fi
  chmod 755 "$framework/vec"
  install_name_tool -id @rpath/vec.framework/vec "$framework/vec"

  cat > "$framework/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key>
  <string>vec</string>
  <key>CFBundleIdentifier</key>
  <string>sqlite-vec</string>
  <key>CFBundleName</key>
  <string>vec</string>
  <key>CFBundlePackageType</key>
  <string>FMWK</string>
  <key>CFBundleShortVersionString</key>
  <string>$SHORT_VERSION</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>CFBundleSupportedPlatforms</key>
  <array>
    <string>$platform</string>
  </array>
  <key>MinimumOSVersion</key>
  <string>$min_os</string>
</dict>
</plist>
EOF
  plutil -lint -s "$framework/Info.plist"

  # Sign the bundle, not only the binary: inside a bundle, a binary signature without
  # sealed resources fails `codesign --verify`.
  codesign --force --sign - "$framework"
}

ios_arm64="$(download_dylib ios-aarch64 "$IOS_ARM64_SHA256")"
iossimulator_arm64="$(download_dylib iossimulator-aarch64 "$IOSSIMULATOR_ARM64_SHA256")"
iossimulator_x86_64="$(download_dylib iossimulator-x86_64 "$IOSSIMULATOR_X86_64_SHA256")"

make_framework "$WORK_DIR/iphoneos" iPhoneOS "$ios_arm64"
make_framework "$WORK_DIR/iphonesimulator" iPhoneSimulator "$iossimulator_arm64" "$iossimulator_x86_64"

rm -rf "$OUTPUT"
xcodebuild -create-xcframework \
  -framework "$WORK_DIR/iphoneos/vec.framework" \
  -framework "$WORK_DIR/iphonesimulator/vec.framework" \
  -output "$OUTPUT"

# xcodebuild writes AvailableLibraries in a random order. Fix the order so a rerun does not
# change the committed Info.plist.
plist_buddy=/usr/libexec/PlistBuddy
if [[ "$("$plist_buddy" -c 'Print :AvailableLibraries:0:LibraryIdentifier' "$OUTPUT/Info.plist")" != ios-arm64_x86_64-simulator ]]; then
  "$plist_buddy" -c 'Copy :AvailableLibraries:0 :AvailableLibraries:2' -c 'Delete :AvailableLibraries:0' "$OUTPUT/Info.plist"
fi
