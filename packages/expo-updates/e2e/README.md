## Fast local runner (recommended)

With a single iOS simulator or Android emulator running, run from the Expo repo root:

```bash
# First run: creates $TMPDIR/expo-updates-e2e/enabled/updates-e2e, generates bundles for ios, builds debug, and runs Maestro
./packages/expo-updates/e2e/run-local.ts --platform ios

# Re-run a single flow in seconds (reuses Pods/DerivedData/Gradle/bundles, syncs fixtures in-place)
./packages/expo-updates/e2e/run-local.ts --platform ios --flow basic_reload.yml --skip-build

# Run another suite (startup, error-recovery, custom-init, fingerprint, disabled, bricking-measures-disabled, dev-client)
./packages/expo-updates/e2e/run-local.ts --platform android --suite startup --config release

# Full clean recreate, or one-shot run that deletes the project directory afterward
./packages/expo-updates/e2e/run-local.ts --platform ios --clean
./packages/expo-updates/e2e/run-local.ts --platform ios --cleanup
```

`run-local.ts` defaults all environment variables, uses prebuilt React Native frameworks on iOS (`pnpm ios:pod-install`), compiles only the connected emulator's ABI on Android, and keeps `packages/expo-updates` clean in git by installing `E2ETestModule` as a local module in the generated app.

## Manual E2E test setup

These instructions are for the E2E (enabled) tests if you want to run each step manually.

- Create a script to set up the environment and remove any previous build, as in the example below.

```bash
# The location of your local copy of this repo
export EXPO_REPO_ROOT=/Users/me/myCode/expo
# The name of a directory that the test project can live under
export WORKING_DIR_ROOT=/Users/me/myCode/e2eworking
# Other environment variables needed for the test setup
export TEST_PROJECT_ROOT=$WORKING_DIR_ROOT/updates-e2e
export UPDATES_HOST=localhost
export UPDATES_PORT=4747
export EXPO_PUBLIC_UPDATES_SERVER_PORT=4747

# Remove and recreate the working directory before executing the setup
rm -rf $WORKING_DIR_ROOT
mkdir $WORKING_DIR_ROOT
```

- Run `source <scriptname>` to run it and set up the environment variables

- From the Expo repo root directory, execute:

```bash
./packages/expo-updates/e2e/setup/create-eas-project.ts
```

- Change directory to the `TEST_PROJECT_ROOT` location with `cd $TEST_PROJECT_ROOT`.

- Execute this command to generate the bundles used by the test server:

```bash
# Pass ios or android to generate bundles for one platform only.
pnpm generate-test-update-bundles ios
```

- To run iOS tests:

  - Have an iOS simulator already running, and ensure no Android emulators are running
  - Execute these commands:

```bash
pnpm ios:pod-install
pnpm maestro:ios:debug:build
./maestro/maestro-test-executor.sh ./maestro/tests/updates-e2e-enabled.yml ios debug
```

- To run Android tests:

  - Have an Android emulator already running, and ensure no iOS simulators are running
  - Execute these commands:

```bash
pnpm maestro:android:debug:build
./maestro/maestro-test-executor.sh ./maestro/tests/updates-e2e-enabled.yml android debug
```

- For either the iOS or Android tests, you can optionally run the test updates server separately for debugging purposes.

  - Before running the Maestro tests above, run this command in a separate terminal window:

```bash
./maestro/updates-server/start.ts
```

### Update retention

The enabled test app sets `updates.maxUpdatesToKeep` to `3`. The
`basic_updateRetention.yml` flow launches four successive updates and checks the
cached update IDs after each launch. It verifies that the three newest downloaded
updates survive and the oldest downloaded update is removed. The current embedded ID
is excluded from the comparison so only downloaded updates count toward the
expected retained IDs. Database reads are exposed only by the E2E fixture modules.
The reader waits up to one second for SQLite locks on iOS. Failed reads are displayed in the result row,
and the bounded poll retries failed or missing results.

After building the app and generating the test bundles above, run this flow alone
with:

```bash
./maestro/maestro-test-executor.sh ./maestro/tests/basic_updateRetention.yml android debug
# Or use ios instead of android.
```

### Tests in Expo Simulators

In CI, the enabled and bricking measures disabled tests run on a device in Expo Simulators, not in a local simulator or emulator. The Maestro flows of these suites stay for local runs. To run the Expo Simulators flows yourself, you must be logged in to an Expo account with Expo Simulators access, and the account must have access to the `updates-e2e` EAS project.

Create the project and generate the bundles as above. For the bricking measures disabled tests, create the project with `./packages/expo-updates/e2e/setup/create-bricking-measures-disabled-eas-project.ts`. Then build the app and run a suite:

```bash
pnpm ios:pod-install # iOS only
pnpm maestro:ios:debug:build # or maestro:ios:release:build, maestro:android:debug:build, maestro:android:release:build
./simulator/simulator-test-executor.sh ./simulator/tests/updates-e2e-enabled.txt ios debug
# Or use android instead of ios, and release instead of debug.
# The bricking measures disabled suite is ./simulator/tests/updates-e2e-bricking-measures-disabled.txt, in release.
```

The executor starts the updates server, starts a session, and stops both when the suite ends. The device reaches the updates server on this machine through the local egress tunnel of the session. Logs, and a screenshot on failure, are in `simulator/output`.

To run one flow, make a suite file that lists only that flow, for example `basic_updateRetention.sh`, and pass it to the executor.

## Updates API test project:

This creates a test project that allows you to exercise the Updates API features manually against EAS. The project is set up to use `expo-channel-name=main` as the EAS update request header.

- Execute this to set up the environment:

```bash
# The location of your local copy of this repo
export EXPO_REPO_ROOT=/Users/me/myCode/expo
# The name of a directory that the test project can live under
export WORKING_DIR_ROOT=/Users/me/myCode/e2eworking
# The user name of the Expo account you are logged into
export EXPO_ACCOUNT_NAME=myexpoaccount
# Other environment variables needed for the test setup
export TEST_PROJECT_ROOT=$WORKING_DIR_ROOT/MyUpdatesApp
export EX_UPDATES_NATIVE_DEBUG=1

# Remove and recreate the working directory before executing the setup
rm -rf $WORKING_DIR_ROOT
mkdir $WORKING_DIR_ROOT
```

- Then execute

```bash
./packages/expo-updates/e2e/setup/create-updates-test.ts
```

- Change to the test project directory

- Execute these commands to set up EAS:

```bash
eas init
eas update:configure
```

- Build and run the project locally

```bash
npx pod-install # if testing iOS
npx expo run:<ios|android>
```

- To create an update, just execute `eas update` and select the default branch (`main`) and default commit message.
- To detect the update on the client, just restart the client, or press the "Check for update manually" button
- If there is an update, the "Download and run update" button will appear, and pressing it will load and launch the update.
