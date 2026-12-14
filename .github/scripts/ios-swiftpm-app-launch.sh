#!/usr/bin/env bash
# Installs one configuration of apps/minimal-swiftpm on a booted simulator, launches it, and
# waits until its JavaScript logs the readiness line. A Debug build loads its bundle from
# Metro, so the script runs Metro for the length of a Debug launch.
#
# Usage: ios-swiftpm-app-launch.sh <simulator-udid> <Debug|Release> <derived-data-path>
set -euo pipefail

udid="$1"
configuration="$2"
derived_data="$3"
timeout_seconds="${READY_TIMEOUT_SECONDS:-120}"

case "$configuration" in
  Debug | Release) ;;
  *)
    echo "::error::Unknown configuration '$configuration'. Pass Debug or Release." >&2
    exit 1
    ;;
esac

bundle_id=dev.expo.minimalswiftpm
process_name=minimalswiftpm
ready_line=MINIMAL_SWIFTPM_JS_READY
app_root="$(cd "$(dirname "$0")/../.." && pwd)/apps/minimal-swiftpm"
app="$derived_data/Build/Products/$configuration-iphonesimulator/$process_name.app"
logs_dir="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/swiftpm-app-$configuration.XXXXXX")"
device_log="$logs_dir/device.log"
metro_log="$logs_dir/metro.log"
metro_pid=
log_stream_pid=

cleanup() {
  xcrun simctl terminate "$udid" "$bundle_id" >/dev/null 2>&1 || true
  for pid in $log_stream_pid $metro_pid; do
    kill "$pid" 2>/dev/null || true
  done
  sleep 2
  for pid in $log_stream_pid $metro_pid; do
    kill -9 "$pid" 2>/dev/null || true
  done
}
trap cleanup EXIT

fail() {
  echo "::error::$1"
  for log in "$device_log" "$metro_log"; do
    [[ -s "$log" ]] || continue
    echo "--- Last 100 lines of $log ---"
    tail -n 100 "$log"
  done
  exit 1
}

start_metro() {
  if curl -s --max-time 2 http://localhost:8081/status >/dev/null; then
    fail "Port 8081 is already in use, so the Debug app would load another server's bundle. Stop the process on port 8081, then run this script again."
  fi
  (cd "$app_root" && CI=1 exec ./node_modules/.bin/expo start --port 8081) >"$metro_log" 2>&1 &
  metro_pid=$!
  for _ in $(seq 60); do
    [[ "$(curl -s --max-time 2 http://localhost:8081/status)" == packager-status:running ]] && return
    kill -0 "$metro_pid" 2>/dev/null || fail "Metro exited before it was ready. Read the Metro log below."
    sleep 1
  done
  fail "Metro was not ready within 60 s. Read the Metro log below."
}

[[ -d "$app" ]] || fail "$app does not exist. Build the $configuration configuration with -derivedDataPath $derived_data first."

xcrun simctl uninstall "$udid" "$bundle_id"
xcrun simctl install "$udid" "$app"

[[ "$configuration" == Debug ]] && start_metro

# The ready line stays out of the predicate: `log stream` echoes its predicate as the
# first line, and that echo would match.
xcrun simctl spawn "$udid" log stream --level debug --style compact \
  --predicate "process == \"$process_name\"" >"$device_log" 2>&1 &
log_stream_pid=$!
for _ in $(seq 50); do
  [[ -s "$device_log" ]] && break
  sleep 0.2
done

xcrun simctl launch "$udid" "$bundle_id" >/dev/null
SECONDS=0
while ((SECONDS < timeout_seconds)); do
  if match="$(grep -m 1 -F "$ready_line" "$device_log")"; then
    echo "$configuration: $ready_line appeared ${SECONDS} s after launch."
    echo "$match"
    exit 0
  fi
  sleep 1
done

fail "The $configuration build of minimal-swiftpm did not log $ready_line within $timeout_seconds s. The app crashed, or its JavaScript did not start. Read the logs below."
