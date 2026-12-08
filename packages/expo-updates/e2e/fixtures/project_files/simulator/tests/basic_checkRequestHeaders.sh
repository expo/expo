# Checks the headers of the first update request.

before_each
launch_app
expect_values updateString=test
js "output.headers = api.waitForUpdateRequest(15000)" > /dev/null
expect_js "The request has the host header" \
  "output.headers.host == 'localhost:$UPDATES_SERVER_PORT'"
expect_js "The request has the channel name header" \
  "output.headers['expo-channel-name'] == 'default'"
expect_js "The request has the runtime version header" \
  "output.headers['expo-runtime-version'] == '1.0.0'"
stop_app
