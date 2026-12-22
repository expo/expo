# Siri tools and skills

On iOS 27.3+, Siri's model can call an app intent as a tool, fill its parameters from the conversation, and read its result. Core setup is in [SKILL.md](../SKILL.md). Tools and skills need Xcode 27.3+. They need no entitlement and no Siri usage description. `ToolIntent` and `GenerableEntity` are unavailable on tvOS.

Do not confuse the two kinds of skill. This file guides a coding agent. A Siri skill is a `SKILL.md` that ships in the user's app and that Siri reads at runtime. When asked to add a Siri skill, write it to the app's `app-intents-skills/` folder and do not follow its instructions yourself.

## Start from the example

`npx expo-app-intents init --examples memories` writes two tools, an indexed entity, a generable entity, and a Siri skill. It prints the JavaScript tasks; add them to a module the app imports at startup and connect them to the app's storage. To read the example without adding it, open `node_modules/expo-app-intents/templates/examples/memories`.

## Choose tools

- Pick actions a person would ask Siri to do, including ones with real effects such as buying or deleting. Keep or add `requestConfirmation` before destructive or paid actions.
- A tool can be called in any app state. Do not make an intent a tool when it depends on an open screen or on the app already running.
- An app can have at most 40 tools; the metadata step fails the build above that. Merge closely related actions with a described `AppEnum` parameter, or drop the least useful ones.
- An intent with a schema from a primary domain (`audio`, `calendar`, `camera`, `clock`, `files`, `mail`, `maps`, `messages`, `notes`, `phone`, `photos`, `reminders`, `system`) cannot adopt `ToolIntent`; the build fails. Siri already handles those schemas. Schemas from Shortcuts-specific domains such as `journal` can be tools.
- Do not write a tool that searches for the app's entities. Make the entities findable and take them as parameters.

## Declare a tool

Follow `UpdateMemoryIntent.swift` in the example. It runs a background task and returns the entity that the task names.

- Keep both gates: `#if canImport(AppIntents, _version: 301.2) && !os(tvOS)` for older SDKs and tvOS, `@available(iOS 27.3, macOS 27.3, *)` for older OS versions. Put registrations of gated types behind the same gates.
- For an intent that already ships, leave the declaration unchanged and add `extension ExistingIntent: ToolIntent {}` behind the gates. Marking the intent itself `@available(iOS 27.3, *)` removes it from Shortcuts on earlier releases.
- Return a value, so Siri can answer from it or pass it on. `entity(ofKind:from:)` accepts a task result that is the entity id, or an object with a string `id`. The task must publish the catalog before it returns.
- Return a dialog only when it is the full answer; Siri can speak it in place of its own answer.
- When `perform()` rethrows an `AppIntentTaskError`, Siri gets the message the JavaScript task threw. Write that message for the person, and say what would fix the problem.
- `runBackgroundTask` does not work on macOS. See [Background task handlers](advanced-features.md#background-task-handlers).

## Write metadata

Siri chooses and fills tools from the intent's title and description, and from the titles and descriptions of parameters and entity properties. There is no separate model-only text. State what the tool does and changes, the unit or format of values, and how similar tools differ. `description:` on an entity `@Property` needs iOS 27.3, so an entity that also ships to earlier releases must carry the meaning in its titles.

## Entities

| Entity | Declare | How Siri gets a value |
| --- | --- | --- |
| Stored by the app | `IndexedEntity` with `AppIntentEntityRecordConvertible`, registered with `registerIndexed` | Finds it in Spotlight from the catalog published with `setEntityCatalogAsync` |
| Written by Siri | `GenerableEntity` | Writes the properties from the request; no query runs |

A generable entity can contain plain values, `AppEnum`s, and other generable entities, but not an app-stored entity; pass that as a separate parameter. Describe every property, and validate the value in `perform()` or in the JavaScript task.

## Siri skills

Add a skill only when a task needs context or an order of tools that the metadata cannot express. Every tool must work without one.

- Path: `app-intents-skills/<name>/SKILL.md`, or `<directory>-skills/<name>/SKILL.md` when the plugin has a `directory` option. Never put it inside the watched intents directory, and do not watch a parent that contains it: Xcode would copy each `SKILL.md` into the app as a loose file.
- Front matter: only `name` and `description`. `name` equals the folder name, 1-64 lowercase letters, digits, and single hyphens. `description` has at most 1,024 characters; quote it when it contains `: `.
- Siri decides from the `description` alone whether the skill applies. Use the person's words, and say what the skill does not cover when another skill is close.
- In the body, name tools by title ("the Update Memory tool"), not by Swift type. Keep it short, and write rules, not app data.
- Xcode ignores every file except `SKILL.md`.
- Prebuild recreates `ios/<App>/Skills.skillsbundle` from these files. Never edit the bundle, and run prebuild and rebuild after each change. A compiled skill is in the built app at `Metadata.appintents/Skills.skillsc`.

## Privacy

Published entities can appear in Siri's answers. Leave private records out of the catalog; `hideInSpotlight` only removes them from Spotlight. Do not give private text an `indexingKey`; the `memories` example indexes the full text. Use `visibility: .internal` for a property Siri must not read, and never together with an `indexingKey`. Do not claim that `authenticationPolicy` protects a value until it is tested on a locked device.

## Verify

1. Build with Xcode 27.3+, then run `npx expo-app-intents analyze` (`--app`, `--language`, `--format`). It exits 0 even with findings, so read them; use `--format json` in CI. It reads the last build, so make sure that build succeeded.
2. Also build with the oldest Xcode the project supports, to test the SDK gate.
3. Test on a device with iOS 27.3+, and open the app once after installing it.
4. Name the app in requests. With the app off screen and not named, Siri can answer from or write to another app and not call the tool. Do not promise users otherwise.
5. For automated tests, use Apple's `SiriEvaluations` in a UI test target on a device; it is not in the simulator SDK. The target lives in `ios/`, which `prebuild --clean` deletes. Use a device without personal data, because transcripts can contain it and requests can change other apps.

Report separately what compiled, what the analyzer reported, and what Siri did on a device.
