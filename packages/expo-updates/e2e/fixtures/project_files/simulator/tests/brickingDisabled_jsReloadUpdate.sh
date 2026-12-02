# Sets the update URL with the JS API, downloads the update from that URL, and reloads the app
# with the JS API to run it.

before_each
restart_updates_server serveOverriddenUrl=true
serve_manifest test-update-basic
launch_app
expect_update_string test
expect_text state.isStartupProcedureRunning false 30000
tap setUpdateURLAndRequestHeadersOverride
expect_text overrideApplied true
tap downloadUpdate
expect_text state.isUpdatePending true 30000
tap reload
expect_update_string test-update-1
stop_app
