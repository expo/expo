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

On first launch, the app adds 5 sample memories. It does this one time only. The launch argument `-resetMemories YES` deletes every memory and adds the 5 samples again. The Siri evaluations use it to start from known data.

## Siri layer

The intents are in the app target. There is no extension and no App Group. The app registers its one `MemoryStore` with `AppDependencyManager` at launch. The intents and the entity query get it with `@Dependency`, so Siri and the app use the same container.

- `MemoryEntity` (`Siri/MemoryEntity.swift`): a value-type `AppEntity` made from a `Memory`. It has `title`, `body`, `tags`, and `createdAt`. `updatedAt` has `visibility: .internal`, so only the app sees it. `body` has `authenticationPolicy: .requiresAuthentication`: the text holds the details, so Siri asks for an unlock before it uses them. The title stays readable, so Siri can still say what it found.
- `MemoryEntityQuery`: finds entities by id and by text (`EntityStringQuery`). It never returns private memories.
- Card snippet (`Siri/MemoryCard.swift`): `MemoryEntity` is a `SnippetRepresentableEntity`. The `.standard` card shows the title, the text, and the date. The `.compact` card shows the title and the date.
- Spotlight (`Siri/MemoryIndexer.swift`): `MemoryEntity` is an `IndexedEntity`. After every save, `MemoryIndexer` replaces the app's entries in Spotlight's semantic index with the memories that are not private. Siri AI can find entities in that index.
- Tool intents (`Siri/MemoryIntents.swift`), all `@AppIntent(.tool)` and run in the background:

  | Intent | Input | Result |
  | --- | --- | --- |
  | Search Memories | `query` | Up to 10 memories, best match first, and a dialog |
  | Get Memory | `memory` | The memory as it is now |
  | Add Memory | `memory`, a `NewMemory` (`@AppEntity(.generable)`) with title, text, and tags | The new memory |
  | Update Memory | `memory`, `newBody` | The memory with the new text |

Search Memories matches a memory when it has any word of the query. A word in the title counts more than a word in a tag, and a word in a tag counts more than a word in the text. The app's own search field still matches the whole phrase.

The app has no App Shortcuts. With any tool intent in the app, Siri does not use App Shortcuts.

## Skills bundle

`SiriMemories/Skills.skillsbundle/Skills/personal-memories/SKILL.md` tells Siri to call Search Memories before it answers a personal question, and to call Add Memory when the person says "remember …". It also tells Siri how to use Update Memory.

XcodeGen does not know the `.skillsbundle` type. `project.yml` sets `options.fileTypes.skillsbundle` to `file: true` and `buildPhase: resources`. Xcode then runs `appintentsskillsprocessor` on the bundle and writes `Metadata.appintents/Skills.skillsc` into the app. The tool checks the skill: for example, a `name` that does not match its folder stops the build.

## Try it with Siri

The Siri AI Developer Preview needs a device with Apple Intelligence on iOS 27.3 or later, in a region with Siri AI. Apple says to try skills on a device, not in Simulator. Build to the device with a development profile: set `DEVELOPMENT_TEAM` (see [Signing](#signing)). Internal TestFlight testers also get the preview. External testers and App Store installs do not.

1. Run the app once, so it saves the sample memories and indexes them.
2. Ask Siri with the app name, or while the app is in the foreground. For example:
   - "When is Ingrid's birthday? Check Memories."
   - "Remember in Memories that Ingrid likes tulips."
   - "In Memories, change my doctor's appointment to 10:00."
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

## Signing

No development team is set. Simulator builds do not need one. Set `DEVELOPMENT_TEAM` in `project.yml` before you build for a device.
