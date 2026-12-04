# Sets the update URL with the JS API, downloads the update from that URL, and reloads the app
# with the JS API to run it.

before_each
restart_updates_server serveOverriddenUrl=true
serve_manifest test-update-basic
launch_app
expect_values --timeout 30000 updateString=test
expect_values --timeout 30000 state.isStartupProcedureRunning=false
tap setUpdateURLAndRequestHeadersOverride
expect_values overrideApplied=true
tap downloadUpdate
expect_values --timeout 30000 state.isUpdatePending=true
tap reload
expect_values --timeout 30000 updateString=test-update-1
stop_app
