# expo-app-intents

Expose Apple App Intents (Siri, Shortcuts, Spotlight, Apple Intelligence) from Expo apps.

App Intent types must be compiled into the iOS app target. Apple's build-time metadata extraction does not see code in static pods. This package pairs a runtime pod (JS bridge, invocation queue, entity storage) with app-target Swift that you own, placed in an `app-intents/` directory via [Expo Inline Modules](https://docs.expo.dev/modules/inline-modules-tutorial/).

## Getting started

```sh
npx expo install expo-app-intents
npx expo-app-intents init
npx expo prebuild -p ios
npx expo run:ios
```

Use `npx expo-app-intents init --examples counter restaurant` to scaffold specific examples, or run it interactively to choose from the available examples. See the [documentation](https://docs.expo.dev/versions/latest/sdk/app-intents) for the full guide.

In Swift `AppIntent.perform()` implementations, hand work to JavaScript with the actor-backed dispatcher:

```swift
await AppIntentDispatcher.shared.dispatch(
  name: "orderFood",
  params: [
    "dishId": .string("margherita-pizza"),
    "dishName": .string("Margherita Pizza")
  ]
)
```

In JavaScript, use `useAppIntents` to handle both invocations captured while JS was cold and
new invocations received while the app is running:

```tsx
import * as AppIntents from 'expo-app-intents';

export function AppIntentHandler() {
  AppIntents.useAppIntents(async (pendingIntents, newIntent) => {
    for (const invocation of pendingIntents) {
      console.log('[expo-app-intents]', invocation, newIntent?.id === invocation.id);
      await AppIntents.removePendingInvocationAsync(invocation.id);
    }
  });

  return null;
}
```

## Checking the App Intents metadata

After you build the app, run Apple's Siri metadata analyzer on it:

```sh
npx expo-app-intents analyze
```

The command finds the newest iOS build of the app in `ios/build` and in Xcode's DerivedData folder. It prints the analyzer's findings. The analyzer ships with Xcode 27.3 and later. Select that Xcode with `sudo xcode-select -s <path to Xcode.app>`, or set `DEVELOPER_DIR` for one run.

- `--app <path>` analyzes this `.app`, `Metadata.appintents` folder, or `extract.actionsdata` file.
- `--language <code>` analyzes the metadata for one language, such as `de`.
- `--format <format>` sets the output format: `text`, `json`, `diagnostics`, or `preview`.

The analyzer exits with code 0 when the analysis completes, even when it reports findings. It exits with code 1 only when the analysis fails.

## Running a background task as the intent handler

When the answer to an intent comes from JavaScript, run a JavaScript task from `perform()` and wait for its result. This requires [`expo-task-manager`](https://docs.expo.dev/versions/latest/sdk/task-manager) (`npx expo install expo-task-manager`), so it is available on iOS and tvOS. Define the task in the global scope of a module that your app imports at startup, because no component is mounted when the intent launches the app in the background:

```ts
import type { AppIntentInvocation } from 'expo-app-intents';
import * as TaskManager from 'expo-task-manager';

TaskManager.defineTask<AppIntentInvocation>('log-water', async ({ data: invocation }) => {
  await saveWaterIntake(Number(invocation.params.amount));
  return 'Water logged.';
});
```

```swift
let result = try await AppIntentDispatcher.shared.runBackgroundTask(
  name: "log-water",
  params: ["amount": .int(amount)]
)
```

`runBackgroundTask(name:)` returns the value the task returned as an `AppIntentValue`. It throws when `expo-task-manager` is not installed, when the task throws or is not defined, and when the task does not finish within the timeout (30 seconds by default).

Each of these errors is an `AppIntentTaskError`. When `perform()` rethrows it, Siri and Shortcuts show the message that the JavaScript task threw, so write that message for the person using the app. For the other failures, they show the error description. `underlyingError` has the original error.

## Donating intents

Donate an intent when the user performs its action inside your app, so the system can suggest it later on the Lock Screen, in Siri Suggestions, and in Spotlight. Make the intent donatable in Swift and register it in the `OnCreate` of your `AppIntentsSetup` module. JavaScript donates by the registered name. Nothing requires it to match the name the intent dispatches, but reusing that name gives each intent one name in JavaScript. The params that JavaScript passes are converted to the intent's `DonationParams` record, so a missing required field or a field of the wrong type rejects the donation. An intent without params only needs to conform to `DonatableAppIntent`. Declare the record with `@Field` properties, because the `@Record` macro is not available in the app target:

```swift
extension SaveNoteIntent: DonatableAppIntent {
  struct DonationParams: Record {
    @Field(.required) var text: String = ""
  }

  init(donationParams: DonationParams) {
    self.init()
    self.text = donationParams.text
  }
}

AppIntentDonationRegistry.shared.register("saveNote", as: SaveNoteIntent.self)
```

Then donate it from JavaScript, and delete donations when they no longer apply:

```ts
await AppIntents.donateIntentAsync('saveNote', { text: 'Buy milk' });

await AppIntents.deleteDonationsAsync({ intent: 'saveNote' });
```

## Limitations

- Shortcut phrases are compiled at build time and cannot be created from JavaScript at runtime. Only parameter values are dynamic.
- A single classic App Shortcut phrase can interpolate at most one non-array parameter.
- Maximum 10 App Shortcuts per app; every phrase must include `\(.applicationName)`.
- iOS 16.4+, macOS 13.4+, and tvOS 16.4+.
