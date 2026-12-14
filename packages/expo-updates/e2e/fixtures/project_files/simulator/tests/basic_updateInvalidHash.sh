# Does not run an update with an incorrect hash.

before_each
serve_manifest test-update-invalid-hash
launch_app
expect_values updateString=test
js "api.waitForStaticFiles(1, 30000)" > /dev/null
expect_values --timeout 30000 state.isStartupProcedureRunning=false
stop_app
launch_app
expect_values updateString=test
stop_app
