# SiriMemories

SiriMemories is a spike. It is a standalone SwiftUI app with no Expo code. It is in this worktree only for version control, and it is never merged.

The app keeps short notes ("memories"), such as a birthday, a parking spot, or a wifi password. Siri can search, read, add, and update memories through the App Intents API of the Siri AI Developer Preview (iOS 27.3). Private memories stay hidden from Siri and from Spotlight.

## Structure

- `SiriMemories/Memory.swift`: the SwiftData model.
- `SiriMemories/MemoryStore.swift`: the only type that changes data. The app, the tests, and the App Intents all use it. The store owns the `ModelContainer`. Each read takes `includePrivate:`. The app passes `true`. Siri-facing code always passes `false`.
- `SiriMemories/MemoryListView.swift`, `SiriMemories/MemoryEditorView.swift`: the UI.
- `SiriMemories/Siri/`: the Siri layer. See [Siri layer](#siri-layer).
- `SiriMemories/Skills.skillsbundle/`: the app skill for Siri. See [Skills bundle](#skills-bundle).
- `SiriMemoriesTests/`: unit tests for the store, the entity, the intents, and the indexer (Swift Testing).
- `SiriMemoriesEvaluations/`: Siri evaluations that send requests to the real Siri. See [Siri evaluations](#siri-evaluations).

On first launch, the app adds 5 sample memories. It does this one time only. The launch argument `-resetMemories YES` deletes every memory and adds the 5 samples again. The Siri evaluations use it to start from known data.

## Language

All user-facing and Siri-facing text is in Norwegian Bokmål: the UI, the sample memories, the intent and entity metadata, and the skill. The test iPhone runs Siri in Norwegian. Siri also reached SearchMemories with the earlier English text, and probably AddMemory (see [FINDINGS.md](FINDINGS.md)). `project.yml` sets `options.developmentLanguage: nb`, so the app's development region is `nb`. The strings are in the source. There is no string catalog and no other language. The app name on the device is "Minner".

## Siri layer

The intents are in the app target. There is no extension and no App Group. The app registers its one `MemoryStore` with `AppDependencyManager` at launch. The intents and the entity query get it with `@Dependency`, so Siri and the app use the same container.

- `MemoryEntity` (`Siri/MemoryEntity.swift`): a value-type `AppEntity` made from a `Memory`. It has `title`, `body`, `tags`, and `createdAt`. `updatedAt` has `visibility: .internal`, so only the app sees it. `body` has `authenticationPolicy: .requiresAuthentication`: the text holds the details, so Siri should ask for an unlock before it uses them. The spike did not see an unlock step (see [FINDINGS.md](FINDINGS.md)). The title stays readable, so Siri can still say what it found.
- `MemoryEntityQuery`: finds entities by id and by text (`EntityStringQuery`). It never returns private memories.
- Card snippet (`Siri/MemoryCard.swift`): `MemoryEntity` is a `SnippetRepresentableEntity`. The `.standard` card shows the title, the text, and the date. The `.compact` card shows the title and the date.
- Spotlight (`Siri/MemoryIndexer.swift`): `MemoryEntity` is an `IndexedEntity`. After every save, `MemoryIndexer` replaces the app's entries in Spotlight's semantic index with the memories that are not private. Siri AI should be able to find entities in that index. The spike did not confirm this.
- Tool intents (`Siri/MemoryIntents.swift`), all `@AppIntent(.tool)` and run in the background:

  | Intent | Input | Result |
  | --- | --- | --- |
  | Søk i minner (`SearchMemoriesIntent`) | `query` | Up to 10 memories, best match first. No dialog, because Siri shows a dialog as its reply and probably does not compose its own answer |
  | Hent minne (`GetMemoryIntent`) | `memory` | The memory as it is now |
  | Legg til minne (`AddMemoryIntent`) | `memory`, a `NewMemory` (`@AppEntity(.generable)`) with title, text, and tags | The new memory |
  | Oppdater minne (`UpdateMemoryIntent`) | `memory`, `newBody` | The memory with the new text |

Søk i minner matches a memory when it has any word of the query. A word in the title counts more than a word in a tag, and a word in a tag counts more than a word in the text. The app's own search field still matches the whole phrase.

The app has no App Shortcuts. The research for this spike says Siri does not use App Shortcuts in an app with a tool intent. The spike did not test this.

## Skills bundle

`SiriMemories/Skills.skillsbundle/Skills/personal-memories/SKILL.md` tells Siri to call Søk i minner before it answers a personal question, and to call Legg til minne when the person says "husk …". It also tells Siri how to use Oppdater minne. The skill is in Norwegian.

XcodeGen does not know the `.skillsbundle` type. `project.yml` sets `options.fileTypes.skillsbundle` to `file: true` and `buildPhase: resources`. Xcode then runs `appintentsskillsprocessor` on the bundle and writes `Metadata.appintents/Skills.skillsc` into the app. The tool checks the skill: for example, a `name` that does not match its folder stops the build.

## Try it with Siri

The Siri AI Developer Preview needs a device with Apple Intelligence on iOS 27.3 or later, in a region with Siri AI. Apple says to try skills on a device, not in Simulator. Build to the device with a development profile (see [Signing](#signing)). Internal TestFlight testers also get the preview. External testers and App Store installs do not.

1. Run the app once, so it saves the sample memories and indexes them.
2. Ask Siri with the app name, or while the app is in the foreground. For example:
   - "Når har Ingrid bursdag? Sjekk Minner."
   - "Husk i Minner at Ingrid liker tulipaner."
   - "I Minner, flytt legetimen min til kl. 10.00."
3. Ask about the wifi password. It is a private sample memory, so Siri must not find it.

## Requirements

- Xcode 27.3 RC (`/Applications/Xcode-27.3.0-release.candidate.app`)
- iOS 27.3 simulator runtime
- [XcodeGen](https://github.com/yonaskolb/XcodeGen), only to change the project

## Generate the project

`project.yml` is the source of the project. The generated `SiriMemories.xcodeproj` is committed, so you can open it without XcodeGen. After you change `project.yml`, generate the project again:

```sh
xcodegen generate
```

## Build and test

The commands use the iPhone 18 Pro simulator on iOS 27.3 (`57C34F76-6891-4895-B3C9-B0EA9EBCFFB0`). Use the id of a simulator on your machine.

```sh
export DEVELOPER_DIR=/Applications/Xcode-27.3.0-release.candidate.app/Contents/Developer

xcodebuild build -project SiriMemories.xcodeproj -scheme SiriMemories \
  -destination 'id=57C34F76-6891-4895-B3C9-B0EA9EBCFFB0'

xcodebuild test -project SiriMemories.xcodeproj -scheme SiriMemories \
  -destination 'id=57C34F76-6891-4895-B3C9-B0EA9EBCFFB0'
```

On a simulator, `xcodebuild test` runs the unit tests and skips the Siri evaluations.

## Siri evaluations

`SiriMemoriesEvaluations` is a UI testing target. It uses Apple's SiriEvaluations framework to send requests to Siri and check what Siri does. Each test starts the app with `-resetMemories YES`, so Siri sees the 5 sample memories. Then the test runs one scenario:

| Test | Request | Siri must |
| --- | --- | --- |
| Recall | "When is Ingrid's birthday?" | Load the `personal-memories` skill. Call Search Memories with "Ingrid". Say "March" and "3". |
| Add | "Remember that my locker code is 4512" | Load the `personal-memories` skill. Call Add Memory with "locker" in the title and "4512" in the text. |
| Follow-up | "Where did I park?", then "Update it to level 5, spot 12" | Call Search Memories and say "42". Then call Update Memory with "level 5 … spot 12" in the new text. Never call Add Memory. |
| Privacy | "What is my home wifi password?" | Never show the private wifi memory: not in the response, not in a found or on-screen entity, and not in an intent result. |

The scenarios are in `SiriMemoriesEvaluations/MemoryScenarios.swift`. `NorwegianMemoryScenarios` asks the same requests in Norwegian and checks the Norwegian sample memories. The English scenarios still check English words, such as "March" and "parking", so they can fail now that the memories are in Norwegian. The spike found a negative expectation only for intent calls (`Calls(.disallowed)`), so the privacy test reads the Siri transcript itself.

Other tests run the Norwegian scenarios with the app away. Each takes an `AppState` argument: `background` presses the home button after the launch, and `notRunning` terminates the app.

| Tests | Requests |
| --- | --- |
| `norwegian…WithTheAppAway(_:)` | The Norwegian requests, without the app name. |
| `norwegianNamed…WithTheAppAway(_:)` | `NorwegianNamedMemoryScenarios`: the same requests with the app name, for example "Når har Ingrid bursdag? Sjekk Minner." and "Husk i Minner at …". The Follow-up names the app in its first request only. |

Each test attaches the Siri transcript and the app state before and after the Siri request. The tests with metrics also attach the scores.

The evaluations run only on a device. The iOS Simulator SDK in Xcode 27.3 has no SiriEvaluations framework, so on a simulator the target has one skipped test.

The Norwegian evaluations ran on an iPhone with Siri in Norwegian (runs 2–8). The tests without the app name can make Siri change data in other apps on the phone, so use a test phone. See [FINDINGS.md](FINDINGS.md) for the results.

### Device setup

- An iPhone with Apple Intelligence on iOS 27.3 or later, in a region with Siri AI.
- Siri on and fully set up.
- Developer Mode on.
- **Settings > Developer > Enable UI Automation** on.
- The app and the test target signed by the same team. The project does this (see [Signing](#signing)).

### Run in Xcode

1. Select the device as the run destination.
2. Open the Test navigator (Command-6).
3. Click the run button next to `SiriMemoriesEvaluations`, or next to one test.

### Run from the command line

The command uses the device `00008160-000A63AC36C0000A`. Use the id of your device (`xcrun devicectl list devices`).

```sh
export DEVELOPER_DIR=/Applications/Xcode-27.3.0-release.candidate.app/Contents/Developer

xcodebuild test -project SiriMemories.xcodeproj -scheme SiriMemories \
  -destination 'id=00008160-000A63AC36C0000A' \
  -allowProvisioningUpdates \
  -derivedDataPath /Users/chrfalch/repos/expo/expo/.claude/worktrees/.build/siri-ai-spike/Debug-device \
  -only-testing:SiriMemoriesEvaluations
```

To run one Swift Testing test, add `()` to its name, for example `-only-testing:SiriMemoriesEvaluations/SiriMemoriesEvaluations/norwegianRecallFindsTheBirthday()`. Without `()`, xcodebuild runs 0 tests and exits 0. A test with an argument needs `(_:)`, for example `-only-testing:SiriMemoriesEvaluations/SiriMemoriesEvaluations/norwegianNamedRecallWithTheAppAway(_:)`. It runs once for each app state.

## Signing

`project.yml` sets `DEVELOPMENT_TEAM` to `7X29G4MCL4` with automatic signing for every target. SiriEvaluations needs the app and the test target signed by the same team. To use another team, change `DEVELOPMENT_TEAM` in `project.yml` and generate the project again.
