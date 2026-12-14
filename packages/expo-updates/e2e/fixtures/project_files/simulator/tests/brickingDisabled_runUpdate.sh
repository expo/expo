# Sets the update URL with the JS API, then checks that the next launch runs the update from
# that URL.

before_each
restart_updates_server serveOverriddenUrl=true
serve_manifest test-update-basic
launch_app
expect_values --timeout 30000 updateString=test
tap setUpdateURLAndRequestHeadersOverride
expect_values overrideApplied=true
stop_app
launch_app
expect_values --timeout 30000 updateString=test-update-1
stop_app
