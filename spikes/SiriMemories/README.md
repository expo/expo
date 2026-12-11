# SiriMemories

SiriMemories is a spike. It is a standalone SwiftUI app with no Expo code. It is in this worktree only for version control, and it is never merged.

The app keeps short notes ("memories"), such as a birthday, a parking spot, or a wifi password. A later step lets Siri read and add memories through App Intents. Private memories stay hidden from Siri.

## Structure

- `SiriMemories/Memory.swift`: the SwiftData model.
- `SiriMemories/MemoryStore.swift`: the only type that changes data. The app, the tests, and the later App Intents all use it. `MemoryStore.makeContainer(inMemory:)` makes the shared `ModelContainer`.
- `SiriMemories/MemoryListView.swift`, `SiriMemories/MemoryEditorView.swift`: the UI.
- `SiriMemoriesTests/`: unit tests for the store (Swift Testing).

On first launch, the app adds 5 sample memories. It does this one time only.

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
