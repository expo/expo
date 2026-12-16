#!/usr/bin/env bash
# Run the iOS unit-test scheme for ExpoObserve against the simulator named in
# OBSERVE_E2E_IOS_DEVICE (name or UDID) when set, or the currently booted iOS
# simulator. If the target simulator is not booted (or none is booted when
# unset), boot it automatically.

set -euo pipefail

cd "$(dirname "$0")/.."

if [[ -n "${OBSERVE_E2E_IOS_DEVICE:-}" ]]; then
  PICK=$(xcrun simctl list devices available -j | jq -r --arg target "$OBSERVE_E2E_IOS_DEVICE" '
    [ .devices | to_entries[]
      | select(.key | test("SimRuntime\\.iOS-"))
      | .key as $rt
      | (($rt | capture("iOS-(?<maj>[0-9]+)(-(?<min>[0-9]+))?")) as $v
         | (($v.maj|tonumber) * 1000 + (($v.min // "0")|tonumber))) as $ver
      | .value[]
      | select(.isAvailable and ((.udid | ascii_downcase) == ($target | ascii_downcase) or .name == $target))
      | {udid, name, state, ver: $ver}
    ]
    | sort_by([(if .state == "Booted" then 0 else 1 end), -.ver, .name])
    | .[0] // empty | "\(.udid)\t\(.name)\t\(.state)"')

  if [[ -z "$PICK" ]]; then
    echo "error: no available iOS simulator matches OBSERVE_E2E_IOS_DEVICE='$OBSERVE_E2E_IOS_DEVICE'." >&2
    echo "Run \`xcrun simctl list devices available\` and set OBSERVE_E2E_IOS_DEVICE to a valid iOS simulator name or UDID, or unset it." >&2
    exit 1
  fi

  IFS=$'\t' read -r UDID NAME STATE <<< "$PICK"
  if [[ "$STATE" != "Booted" ]]; then
    echo "Simulator $NAME ($UDID) is not booted; booting..."
    xcrun simctl boot "$UDID"
  fi
else
  UDID=$(xcrun simctl list devices booted -j | \
    jq -r '[.devices | to_entries[] | select(.key|test("iOS")) | .value[]] | .[0].udid // empty')

  if [[ -z "$UDID" ]]; then
    PICK=$(xcrun simctl list devices available -j | jq -r '
      [ .devices | to_entries[]
        | select(.key | test("SimRuntime\\.iOS-"))
        | .key as $rt
        | (($rt | capture("iOS-(?<maj>[0-9]+)(-(?<min>[0-9]+))?")) as $v
           | (($v.maj|tonumber) * 1000 + (($v.min // "0")|tonumber))) as $ver
        | .value[]
        | select(.isAvailable)
        | {udid, name, ver: $ver, iphone: (.name | test("^iPhone"))}
      ]
      | sort_by([-.ver, (if .iphone then 0 else 1 end), .name])
      | .[0] // empty | "\(.udid)\t\(.name)"')

    if [[ -z "$PICK" ]]; then
      echo "error: no iOS simulator is booted and none is available to boot." >&2
      echo "Install an iOS simulator runtime via Xcode (Settings > Components), then rerun \`pnpm test:ios\`." >&2
      exit 1
    fi

    IFS=$'\t' read -r UDID NAME <<< "$PICK"
    echo "No simulator booted; booting $NAME ($UDID)..."
    xcrun simctl boot "$UDID"
  fi
fi

echo "Running iOS unit tests against simulator: $UDID"

if command -v xcbeautify >/dev/null 2>&1; then
  FORMATTER=(xcbeautify)
else
  FORMATTER=(cat)
fi

xcodebuild test \
  -workspace ios/Observe.xcworkspace \
  -scheme ExpoObserve-Unit-Tests \
  -destination "id=$UDID" | "${FORMATTER[@]}"
