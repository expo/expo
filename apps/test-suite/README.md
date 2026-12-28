# Expo Test Suite

To test an SDK API on a device, [launch bare-expo](../bare-expo/README.md) and select a module in the **Tests** tab, or [run a module by name](../bare-expo/README.md#run-a-test-module).

## Adding tests

Extend an existing module in [tests](./tests/) when it covers the API. For example, add a `t.it` case inside the `t.describe` block in [Constants.js](./tests/Constants.js). No registration changes are needed.

For a new module, export a display name (`name`) and a function `test(t)`. Use the Jasmine interface on `t` to define suites, specs, and assertions. The runner supports asynchronous tests, as shown in [Contacts.ts](./tests/Contacts.ts). Jest snapshots are unavailable.

1. Register the module in [TestModules.ts](./TestModules.ts) with a literal path such as `require('./tests/Constants')` so Metro can include it. Follow the platform guards for similar modules.
2. If the module can run unattended on Android and iOS, add its name to `TESTS` in [TestSuite-test.native.js](../bare-expo/e2e/TestSuite-test.native.js). The [Maestro runner](../bare-expo/scripts/lib/e2e-common.ts) runs only the selected modules.

For tests that drive the UI, [write a Maestro flow](../bare-expo/e2e/README.md#authoring-e2e-tests).

## Running in the browser

You will need to run with HTTPS in a canary browser with SSL disabled. Otherwise you'll get `An SSL certificate error occurred when fetching the script.` thrown which may randomly break tests. This can be done by running `/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --user-data-dir=/tmp/foo --ignore-certificate-errors --unsafely-treat-insecure-origin-as-secure=https://localhost:19006` (don't browse the internet with this window).
