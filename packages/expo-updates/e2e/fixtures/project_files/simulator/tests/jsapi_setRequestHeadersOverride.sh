# Overrides the request headers with the JS API to get updates from another channel, then removes
# the override.

# Usage: expect_no_update_available. Checks for an update, and checks that none is available.
expect_no_update_available() {
  tap checkForUpdate
  js "api.waitForUpdateRequest(15000)" > /dev/null
  expect_values availableUpdateID=undefined
}

# Usage: run_available_update UPDATE_ID CHANNEL. Checks for an update, downloads it, reloads, and
# checks that the update runs from CHANNEL.
run_available_update() {
  tap checkForUpdate
  expect_values "availableUpdateID=$1"
  tap downloadUpdate
  expect_values --timeout 30000 "state.downloadedManifest.id=$1"
  tap reload
  expect_values --timeout 30000 "channel=$2" "updateID=$1"
}

before_each
launch_app
js "api.waitForUpdateRequest(15000)" > /dev/null
expect_values --timeout 30000 state.isStartupProcedureRunning=false
expect_values updateString=test channel=default

# An update on the preview channel runs only with the override.
serve_manifest test-update-basic preview
expect_no_update_available
tap toggleUpdateRequestHeadersOverride
run_available_update "$SERVED_UPDATE_ID" preview

# An update on the default channel runs only without the override.
# shellcheck disable=SC2119 # No query: restart with the default server settings.
restart_updates_server
serve_manifest test-update-basic default
expect_no_update_available
tap toggleUpdateRequestHeadersOverride
run_available_update "$SERVED_UPDATE_ID" default
stop_app
