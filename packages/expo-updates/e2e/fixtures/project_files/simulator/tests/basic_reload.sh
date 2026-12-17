# Reloads the app with no update available.

before_each
launch_app
expect_values updateString=test
read_text startTime
initial_start_time=$COPIED_TEXT
tap reload
expect_app_js startTime "The app reloaded" "copiedText != '$initial_start_time'"
expect_values --timeout 30000 updateString=test
stop_app
launch_app
expect_values updateString=test
stop_app
