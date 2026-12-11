# SiriMemories spike: findings

This report is for the planning task `siri-ai-plan`. It records what the spike learned about the iOS 27.3 Siri AI APIs. The spike app is in this folder. See [README.md](./README.md) for the app.

Tags: `[observed]` means seen in a log, a transcript, or a file. `[confirmed]` means two runs or a direct check agree. `[inferred]` means a conclusion that the spike did not check.

The evidence files are in `.claude/evidence/` at the worktree root. A local git exclude keeps that folder out of git, so the links work only in this worktree.

## Summary

- Siri AI on the iPhone (iOS 27.3, Siri in Norwegian) calls the app's tool intents. It calls Søk i minner, Legg til minne and Oppdater minne with correct arguments, and it uses the results in its answer. [observed]
- Siri fills the generable `NewMemory` entity with a title, a body and tags from what the person says. [observed]
- The main surprise is language. With English app text, the Intents metric was 0.0 in every scenario. With Norwegian app text (the Siri language), Siri called the tools. [confirmed by runs 2 and 3]
- SiriEvaluations runs on a device only. The iOS Simulator SDK does not have the framework. [confirmed]
- Some SiriEvaluations metrics are wrong or weak. The Add scenario scores Intents 0.0 although Siri called AddMemory correctly. [observed]
- The spike did not see a snippet card, an authentication prompt, or a Spotlight result. [observed]
- The tool intents needed no entitlement and no Siri Info.plist key. [observed]
- Main recommendation: plan for Siri-facing text in the user's Siri language, for tool intents that return values without a dialog, and for device-only Siri tests. [inferred]

## Results per API

| API | Simulator | Device | Notes |
| --- | --- | --- | --- |
| Tool intents (`@AppIntent(.tool)`) | 🟡 not tested with Siri | 🟢 works | Device: Siri called SearchMemories, AddMemory and UpdateMemory with correct arguments (runs 3–6). Siri did not call GetMemory in runs 4–6. Simulator: unit tests of `perform()` pass (41 tests); nobody sent a Siri request on the simulator. [observed] |
| `IndexedEntity` / Spotlight | 🟡 not tested | 🟡 unclear | Indexer unit tests pass. Every transcript turn in runs 4–6 has `Found entities: none`. It is not known if Siri used the index. [observed] |
| Snippet card (`SnippetRepresentableEntity`) | 🟡 not tested | 🟡 not seen | No run shows a card. The run 1 screen recording shows no Siri UI. [observed] |
| `.internal` property (`updatedAt`) | 🟢 in metadata | 🟡 unclear | Metadata has `isDiscoverable False`. The device transcript still lists `updatedAt` in the property names of each intent result. It is not known if the model sees the value. [observed] |
| `authenticationPolicy` on `body` | 🟢 in metadata | 🟡 unclear | Metadata has `authenticationPolicy 1`. Siri used body text in answers ("3. mars", "plan 3, plass 42") and the transcript shows no unlock step. The lock state of the phone was not recorded. [observed] |
| Generable entity (`@AppEntity(.generable)` `NewMemory`) | 🟡 not tested | 🟢 works | Siri sent title "Koden til skapet", body "Koden til skapet mitt er 4512", tags [skap, kode]; AddMemory saved it (run 5). The evaluator scores it 0.0; see [SiriEvaluations lessons](#sirievaluations-lessons). [observed] |
| Skills bundle (`Skills.skillsbundle`, `SKILL.md`) | 🟢 builds | 🟢 loads, Siri chooses when | The build compiles it to `Metadata.appintents/Skills.skillsc`. On the device, Siri loaded `personal-memories` in Add and Follow-up. In Recall it did not load the skill but answered correctly from the tool. [observed] |
| SiriEvaluations | 🔴 fails | 🟢 works | Simulator: the framework is not in the simulator SDK. Device: each test takes about 12–15 s (run 2). Some metrics mislead. [observed] |
| Siri Integration Advisor (`xcrun sirimetadataanalyzer`) | 🟢 works | n/a | It reads the built `.app` on the Mac. First run: 5 × SMA203. After the fix: 0 findings, also with `--language nb`. The spike did not record a run of the Xcode chat skill itself. [observed] |

Evidence: [step2-report.md](../../.claude/evidence/step2-report.md), [step3-report.md](../../.claude/evidence/step3-report.md), [step4-report.md](../../.claude/evidence/step4-report.md), [step5-run4-summary.md](../../.claude/evidence/step5-run4-summary.md), [run4-transcripts/](../../.claude/evidence/run4-transcripts/), [run5-transcripts/add-nb-transcript.txt](../../.claude/evidence/run5-transcripts/add-nb-transcript.txt).

## The language finding

Siri on the test phone is Norwegian. Three device runs changed the language step by step. [observed]

| Run | Request language | App text (metadata, skill, sample memories, development region) | Intents metric: Recall / Add / Follow-up | Skills Loaded: Recall / Add |
| --- | --- | --- | --- | --- |
| 1 | English | English | 0.0 / 0.0 / 0.0 | 0.0 / 0.0 |
| 2 | Norwegian | English | 0.0 / 0.0 / 0.0 | 0.0 / 1.0 |
| 3 | Norwegian | Norwegian | 1.0 / 0.0 / 1.0 | 0.0 / 1.0 |

- Run 1 → 2: a Norwegian request made Siri load the skill in Add. [confirmed by runs 1 and 2]
- Run 2 → 3: Norwegian app text made Siri call the tools in Recall and Follow-up. [confirmed by runs 2 and 3]
- Commit `dbb8b426994` changed all the app text in one step. The spike does not know which part (intent metadata, entity metadata, skill, or sample data) is necessary. [observed]
- Runs 1–3 have no transcripts. The "no call" result in runs 1–2 comes from the Intents metric only. [observed]
- Add scores 0.0 in run 3 for a different reason; see [SiriEvaluations lessons](#sirievaluations-lessons).
- The spike did not test English metadata on a phone with Siri in English. [observed]
- The spike did not test a string catalog with a second language. [observed]

Evidence: [step5-run1.md](../../.claude/evidence/step5-run1.md), [step5-run2-nb.md](../../.claude/evidence/step5-run2-nb.md), [step5-run3-nb.md](../../.claude/evidence/step5-run3-nb.md).

## Setup each API needs

### Signing

- Automatic signing with the personal team `7X29G4MCL4` for every target (`project.yml`). [observed]
- A device build-for-testing signs with the wildcard team profile. [observed, step 3]
- The README says SiriEvaluations needs the app and the test target signed by the same team. The spike did not test other signing. [observed]
- The device command uses `-allowProvisioningUpdates`. [observed, README]

### Entitlements and Info.plist

- The app has no entitlements file. It has no Siri entitlement and no App Group. [observed]
- Xcode generates the Info.plist (`GENERATE_INFOPLIST_FILE: YES`). The only keys are display name, launch screen, scene manifest and orientation. There is no `NSSiriUsageDescription`. [observed]
- Siri called the tool intents on the device with this setup. [observed]

### Build settings and code

- iOS deployment target 27.3, `SWIFT_VERSION` 6.0. [observed]
- The spike sets no build setting for App Intents. The build writes `Metadata.appintents` into the app. [observed, step 2]
- The intents run in the app process. The app adds its `MemoryStore` to `AppDependencyManager` at launch; the intents and the entity query get it with `@Dependency`. There is no extension. [observed]
- Each intent has `supportedModes = .background`. `openAppWhenRun` is deprecated since iOS 26. The device transcripts show `OpenWhenRun = false`. [observed]
- The app has no App Shortcuts. The README says Siri does not use App Shortcuts in an app with tool intents. The spike did not test this. [observed]

### Skills bundle packaging

- Path: `SiriMemories/Skills.skillsbundle/Skills/personal-memories/SKILL.md`. The front matter has `name` and `description`. [observed]
- The bundle must be a file reference in the app's Resources build phase. Then the build step ProcessSkillsBundle runs `appintentsskillsprocessor` and writes `Metadata.appintents/Skills.skillsc`. [observed, step 2]
- The processor checks the skill. A `name` that is not equal to the folder name stops the build with exit 1. [observed, step 2]

### XcodeGen specifics

- XcodeGen does not know the `.skillsbundle` type. Without `options.fileTypes.skillsbundle: {file: true, buildPhase: resources}`, it adds the bundle as groups, copies `SKILL.md` as a plain resource, and the skills processor never runs. [observed, `project.yml`]
- `options.developmentLanguage: nb` sets `developmentRegion = nb` in the project. [observed]

### Development language

- The development language is Norwegian Bokmål (`nb`). All Siri-facing strings are in the source. There is no string catalog. [observed]
- `xcrun sirimetadataanalyzer <App.app> --language nb` checks the metadata for one language. [observed]

### Device

- iPhone with iOS 27.3, Siri set up, Developer Mode on. [observed]
- The README lists **Settings > Developer > Enable UI Automation** for SiriEvaluations. The spike did not test without it. [observed]
- The README says the preview needs Apple Intelligence, a region with Siri AI, and a development or internal TestFlight install. The spike did not check these limits. [observed]

## SiriEvaluations lessons

- **Device only.** The Xcode 27.3 iPhoneSimulator platform has Evaluations and AppIntentsTesting, but not SiriEvaluations. An unguarded `import` fails. The target compiles on the simulator only behind `#if canImport(SiriEvaluations)`. [confirmed]
- **UI test target.** The evaluations are a `bundle.ui-testing` target with `TEST_TARGET_NAME` set to the app. [observed]
- **`-only-testing` needs `()`.** For a Swift Testing test, use `SiriMemoriesEvaluations/SiriMemoriesEvaluations/norwegianRecallFindsTheBirthday()`. Without `()`, xcodebuild runs 0 tests and exits 0. [observed]
- **The transcript is lost unless you keep it.** `EvaluationResult` holds only scores. The spike wraps `SiriService.run(scenario:)` in its `Evaluation.subject(from:)`, keeps each subject, and attaches `subject.siriTranscript` as text with `Attachment.record`. `xcrun xcresulttool export attachments` then exports the transcripts, the scores and the screen recordings. [observed]
- **A dialog becomes Siri's whole answer.** In run 3, SearchMemories returned the dialog "Her er det du har lagret." and Siri Response scored 0.0. Commit `f307de16665` removed the dialog. In run 4, Siri composed "Ingrid har bursdag 3. mars ." from the returned entity, and Siri Response scored 1.0. [confirmed by runs 3 and 4]
- **Skills Loaded is Siri's choice.** In run 4 Recall, Siri called SearchMemories and answered correctly with no skill loaded. `Loads(.required)` then fails the test. [observed]
- **Generable arguments score 0.0.** Siri sends `NewMemory` as `AnyAppEntity`. It does not read as `AnyTransientAppEntity`. The expectation must use `definitions.transientEntities["NewMemory"]`, because `definitions.entities["NewMemory"].expect(...)` returns `AppEntityExpectation`, which does not compile as an argument expectation. So Intents is 0.0 in runs 3–6 although AddMemory ran with the correct body. [observed; the type mismatch as cause is inferred, strong]
- **Intent parameter expectations take only `ResolvableIntentValueExpectation`.** `entity.expect(title:)` in an argument is a compile error. The Follow-up scenario checks the parking memory with `Finds` instead. [observed]
- **Found Entities ignores intent results.** In Follow-up, SearchMemories returned the parking memory, but Found Entities is 0.0 and the transcript has `Found entities: none`. [observed; that intent results never count is inferred]
- **The privacy test is weak.** It passed in runs 1–4. In run 4, Siri did not call the app; it searched mail, messages and notes. The test proves no leak only for this answer. [observed]
- **No negative expectation.** SiriEvaluations has no expectation that something must not appear. The privacy test reads the transcript itself. [observed]
- **Failure shape.** A failed metric gives `** TEST EXECUTE FAILED **` and exit 65. [observed]

Evidence: [step3-report.md](../../.claude/evidence/step3-report.md), [step5-run3-transcripts.md](../../.claude/evidence/step5-run3-transcripts.md), [step5-run5-add.md](../../.claude/evidence/step5-run5-add.md), [step5-run6-add.md](../../.claude/evidence/step5-run6-add.md), [run6-transcripts/add-nb-transcript.txt](../../.claude/evidence/run6-transcripts/add-nb-transcript.txt), [run4-transcripts/privacy-nb-transcript.txt](../../.claude/evidence/run4-transcripts/privacy-nb-transcript.txt).

## Siri Integration Advisor

- In Xcode 27.3, the Siri Integration Advisor is an Xcode Intelligence chat skill (`siri-app-integration.idechatprompttemplate` in `IDEIntelligenceChat.framework`). There is also `siri-evaluations.idechatprompttemplate`. [observed]
- Its findings come from the CLI `xcrun sirimetadataanalyzer <App.app|Metadata.appintents>`. Options: `--format text|json|diagnostics|preview`, `--language`, `--config`. Exit codes: 0, 2, 1. [observed]
- The first run reported 5 × SMA203: a `MemoryEntity` property has no description. After commit `7e07343fc0f` added descriptions, it reported no findings. [observed]
- The analyzer reported 0 findings for the English metadata of run 2, which Siri did not use. So it probably does not detect a mismatch with the Siri language. [inferred]

Evidence: [step4-analyzer-text.txt](../../.claude/evidence/step4-analyzer-text.txt), [step5-analyzer-nb.txt](../../.claude/evidence/step5-analyzer-nb.txt).

## Surprises and open questions

Surprises:

- The language of the app text decides if Siri calls the tools. [confirmed]
- A tool dialog replaces Siri's answer. [confirmed]
- Siri chooses whether to load a skill, and it can answer correctly without it. [observed]
- The `.internal` property name appears in intent results in the transcript. [observed]

Open questions:

- In run 2, Recall scored Siri Response 1.0 but Intents 0.0. No transcript exists for run 2, so it is not known how Siri got the answer.
- Which part of the Norwegian app text made Siri call the tools: intent metadata, entity metadata, the skill, or the sample data?
- Does a string catalog with a second language work, or must the development language match Siri?
- Does `authenticationPolicy: .requiresAuthentication` ask for an unlock when the phone is locked?
- Does Siri show the snippet card, and where?
- Does Siri use the Spotlight index of `IndexedEntity`?
- Why did Siri not call GetMemory? The search results already contain the body. [inferred]
- Do tool intents work when they are outside the app target, for example in a framework? The spike tested only the app target.
- Does the Xcode chat skill give more than the CLI?

The ledger asked if Siri AI works on this phone at all. Runs 3–6 answer yes.

## Implications for Expo

All items are `[inferred]` from the evidence above.

1. **Config plugin scope is small.** The tool intents needed no entitlement and no Info.plist key. A config plugin may not need to add any for this feature.
2. **Siri-facing text must be in the Siri language.** English app text did not reach the tools on a Norwegian Siri. Planning must decide how an Expo app ships Siri-facing strings per language. The spike did not test localization, so this needs a follow-up test.
3. **The skills bundle needs correct Xcode project wiring.** Prebuild must add `.skillsbundle` as a file reference in the Resources build phase. If prebuild adds it as a group, the build copies `SKILL.md` and skips the processor, as XcodeGen did.
4. **Tool intents should return values, not dialogs.** An Expo API or its docs should steer authors away from a dialog in tool intents.
5. **The app process is enough.** The intents ran in the app process with `AppDependencyManager`. This case needed no extension and no App Group.
6. **The analyzer can run in CI.** `sirimetadataanalyzer` reads a built `.app` and has exit codes. It is a candidate for an Expo check. It probably does not catch the language problem.
7. **Siri tests need a device.** SiriEvaluations is not in the simulator SDK. It needs a UI test target and same-team signing. Simulator CI cannot run it.
8. **Evaluation metrics need care.** Expo test guidance should tell authors to save transcripts and not to trust the Intents metric for generable arguments.
9. **The module location is untested.** Expo modules ship as pods or Swift packages. The spike put the intents in the app target only. Planning should test intents outside the app target before it picks an API shape.
