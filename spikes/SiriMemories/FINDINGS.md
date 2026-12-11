# SiriMemories spike: findings

This report is for the planning task `siri-ai-plan`. It records what the spike learned about the iOS 27.3 Siri AI APIs. The spike app is in this folder. See [README.md](./README.md) for the app.

Tags: `[observed]` means seen in a log, a transcript, or a file. `[confirmed]` means two runs or a direct check agree. `[inferred]` means a conclusion that the spike did not check.

The evidence files are in [docs/evidence/](docs/evidence/). They are copies of the run reports, the analyzer output and the Siri transcripts of runs 4–6. The run reports are raw notes written during the runs. Where their tags or conclusions differ from this report, this report replaces them.

## Summary

- Siri AI on the iPhone (iOS 27.3, Siri in Norwegian) calls the app's tool intents. It calls Søk i minner, Legg til minne and Oppdater minne with correct arguments, and it uses the results in its answer. [observed]
- Siri fills the generable `NewMemory` entity with a title, a body and tags from what the person says. [observed]
- Siri reached the tools with English app text too. In run 2 (English app text, Norwegian requests), Siri showed the search intent's dialog. [observed] A new memory also appeared, so AddMemory probably ran. [inferred, strong] The Intents metric scored 0.0 for all three scenarios in run 2. Only the Recall 0.0 has no probable cause. [inferred]
- SiriEvaluations runs on a device only. The iOS Simulator SDK does not have the framework. [confirmed]
- Some SiriEvaluations metrics are wrong or weak. The Add scenario scores Intents 0.0 although Siri called AddMemory correctly. [observed]
- The spike did not see a snippet card, an authentication prompt, or a Spotlight result. [observed]
- The tool intents needed no entitlement and no Siri Info.plist key. [observed]
- Main recommendation: plan for tool intents that return values without a dialog, for device-only Siri tests, and for saved transcripts in every Siri test. Whether Siri-facing text must match the Siri language is still open. [inferred]

## Results per API

| API | Simulator | Device | Notes |
| --- | --- | --- | --- |
| Tool intents (`@AppIntent(.tool)`) | 🟡 not tested with Siri | 🟢 works | Device: the transcripts of runs 4–6 show SearchMemories, AddMemory and UpdateMemory called with correct arguments. Run 3 shows SearchMemories and UpdateMemory in its metrics, and the changed parking memory in its recording. [observed] Run 2 shows the SearchMemories dialog in its Follow-up recording. [observed] AddMemory in runs 2 and 3 shows only as a new memory in the screen recordings. [inferred, strong] Siri did not call GetMemory in runs 4–6. Simulator: 41 unit tests, including `perform()`, passed at commit `7e07343fc0f`; nobody sent a Siri request on the simulator. [observed] |
| `IndexedEntity` / Spotlight | 🟡 not tested | 🟡 unclear | Indexer unit tests pass. Every transcript turn in runs 4–6 has `Found entities: none`. It is not known if Siri used the index. [observed] |
| Snippet card (`SnippetRepresentableEntity`) | 🟡 not tested | 🟡 not seen | The run 1 screen recording shows no card, only a short spinner. No other run records a card. [observed] |
| `.internal` property (`updatedAt`) | 🟢 in metadata | 🟡 unclear | Metadata has `isDiscoverable False`. The device transcript still lists `updatedAt` in the property names of each intent result. It is not known if the model sees the value. [observed] |
| `authenticationPolicy` on `body` | 🟢 in metadata | 🟡 unclear | Metadata has `authenticationPolicy 1`. Siri used body text in answers ("3. mars", "plan 3, plass 42") and the transcript shows no unlock step. The lock state of the phone was not recorded. [observed] |
| Generable entity (`@AppEntity(.generable)` `NewMemory`) | 🟡 not tested | 🟢 works | Siri sent title "Koden til skapet", body "Koden til skapet mitt er 4512", tags [skap, kode]; AddMemory saved it (run 5). The evaluator scores it 0.0; see [SiriEvaluations lessons](#sirievaluations-lessons). [observed] |
| Skills bundle (`Skills.skillsbundle`, `SKILL.md`) | 🟢 builds | 🟢 loads, Siri chooses when | The build compiles it to `Metadata.appintents/Skills.skillsc`. On the device, Siri loaded `personal-memories` in Add and Follow-up. In Recall it did not load the skill but answered correctly from the tool. [observed] |
| SiriEvaluations | 🔴 fails | 🟢 works | Simulator: the framework is not in the simulator SDK. Device: one test takes 8–19 s (runs 1–6). Some metrics mislead. [observed] |
| Siri Integration Advisor (`xcrun sirimetadataanalyzer`) | 🟢 works | n/a | It reads the built `.app` on the Mac. First run: 5 × SMA203. After the fix: 0 findings, also with `--language nb`. The spike did not record a run of the Xcode chat skill itself. [observed] |

Evidence: [step2-report.md](docs/evidence/step2-report.md), [step3-report.md](docs/evidence/step3-report.md), [step4-report.md](docs/evidence/step4-report.md), [step5-run4-summary.md](docs/evidence/step5-run4-summary.md), [run4-transcripts/](docs/evidence/run4-transcripts/), [run5-transcripts/add-nb-transcript.txt](docs/evidence/run5-transcripts/add-nb-transcript.txt).

## Language and the Intents metric

Siri on the test phone is Norwegian. Three device runs changed the language step by step. [observed]

| Run | Request language | App text (metadata, skill, sample memories, development region) | Intents metric: Recall / Add / Follow-up | Skills Loaded: Recall / Add |
| --- | --- | --- | --- | --- |
| 1 | English | English | 0.0 / 0.0 / 0.0 | 0.0 / 0.0 |
| 2 | Norwegian | English | 0.0 / 0.0 / 0.0 | 0.0 / 1.0 |
| 3 | Norwegian | Norwegian | 1.0 / 0.0 / 1.0 | 0.0 / 1.0 |

- Each condition has one run. Siri is not deterministic, so each step below is a single A/B result.
- Run 1 → 2: Siri loaded the skill in Add after the request changed to Norwegian. [observed] Run 1 may also have run before the system indexed the new app's intents (step5-run1.md). So the cause is not certain. [inferred]
- Run 2 reached the tools with English app text. The last frame of the run 2 Add recording shows a new memory "Kode til skapet" / "Koden til skapet mitt er 4512" in the English app ([frame](docs/evidence/run2-add-saved-english-app.png)). The tests reset the memories at launch, and only the editor and AddMemory add a memory. So AddMemory ran. [inferred, strong]
- The run 2 Follow-up recording shows Siri's reply "Fra Memories: Here is what you saved." ([frames](docs/evidence/run2-search-dialog-english-app.png)). That is the English SearchMemories dialog, so SearchMemories ran. [observed]
- The run 2 Intents scores have different causes. Run 2 has no transcript. [observed]
  - Add: 0.0, probably for the same generable-type reason as in runs 3–6 (see [SiriEvaluations lessons](#sirievaluations-lessons)). [inferred, strong]
  - Follow-up: 0.0 is probably correct. The scenario also expects UpdateMemory, and the last frames still show the old parking memory ("Level 3, spot 42"). [observed; that the score is correct is inferred]
  - Recall: 0.0 has no known cause. The recording ends with "Ser over resultater" and shows no proof of a call. [observed]
- Run 2 → 3: the Intents metric for Recall and Follow-up changed from 0.0 to 1.0 after the app text changed to Norwegian. [observed] In run 3, Siri also updated the parking memory, which it did not do in run 2. [observed] The reason is not known. A language match, different arguments, or chance can explain it. [inferred]
- Commit `dbb8b426994` changed all the app text in one step, including the display name ("Memories" to "Minner"). [observed]
- The spike did not test English metadata on a phone with Siri in English. [observed]
- The spike did not test a string catalog with a second language. [observed]

Evidence: [step5-run1.md](docs/evidence/step5-run1.md), [step5-run2-nb.md](docs/evidence/step5-run2-nb.md), [step5-run3-nb.md](docs/evidence/step5-run3-nb.md).

## Setup each API needs

### Signing

- Automatic signing with the personal team `7X29G4MCL4` for every target (`project.yml`). [observed]
- A device build-for-testing signs with the wildcard team profile. [observed, step 3]
- The README says SiriEvaluations needs the app and the test target signed by the same team. The spike did not test other signing. [observed]
- The device command uses `-allowProvisioningUpdates`. [observed, README]

### Entitlements and Info.plist

- The app has no entitlements file. It has no Siri entitlement and no App Group. [observed]
- Xcode generates the Info.plist (`GENERATE_INFOPLIST_FILE: YES`). The only `INFOPLIST_KEY_*` settings are display name, launch screen, scene manifest and orientation. There is no `NSSiriUsageDescription`. [observed]
- Siri called the tool intents on the device with this setup. [observed]

### Build settings and code

- iOS deployment target 27.3, `SWIFT_VERSION` 6.0. [observed]
- The spike sets no build setting for App Intents. The build writes `Metadata.appintents` into the app. [observed, step 2]
- The intents run in the app process. The app adds its `MemoryStore` to `AppDependencyManager` at launch; the intents and the entity query get it with `@Dependency`. There is no extension. [observed]
- Each intent has `supportedModes = .background`. `openAppWhenRun` is deprecated since iOS 26. The device transcripts show `OpenWhenRun = false`. [observed]
- The app has no App Shortcuts. The README says Siri does not use App Shortcuts in an app with tool intents. The spike did not test this. [observed]

### Skills bundle packaging

- Path: `SiriMemories/Skills.skillsbundle/Skills/personal-memories/SKILL.md`. The front matter has `name` and `description`. [observed]
- The bundle is a file reference in the app's Resources build phase. With that, the build step ProcessSkillsBundle runs `appintentsskillsprocessor` and writes `Metadata.appintents/Skills.skillsc`. [observed, step 2]
- The processor checks the skill. A `name` that is not equal to the folder name stops the build with exit 1. [observed, step 2]

### XcodeGen specifics

- XcodeGen does not know the `.skillsbundle` type. Without `options.fileTypes.skillsbundle: {file: true, buildPhase: resources}`, it adds the bundle as groups, copies `SKILL.md` as a plain resource, and the skills processor never runs. [inferred: the source is a comment in `project.yml`; no recorded build shows it]
- `options.developmentLanguage: nb` sets `developmentRegion = nb` in the project. [observed]

### Development language

- The development language is Norwegian Bokmål (`nb`). All Siri-facing strings are in the source. There is no string catalog. [observed]
- `xcrun sirimetadataanalyzer <App.app> --language nb` checks the metadata for one language. [observed]

### Device

- iPhone with iOS 27.3 and Siri set up. [observed] Developer Mode is on, because the development install works. [inferred]
- The README lists **Settings > Developer > Enable UI Automation** for SiriEvaluations. The spike did not test without it. [observed]
- The README says the preview needs Apple Intelligence, a region with Siri AI, and a development or internal TestFlight install. The spike did not check these limits. [observed]

## SiriEvaluations lessons

- **Device only.** The Xcode 27.3 iPhoneSimulator platform has Evaluations and AppIntentsTesting, but not SiriEvaluations. An unguarded `import` fails. The target compiles on the simulator only behind `#if canImport(SiriEvaluations)`. [confirmed]
- **UI test target.** The evaluations are a `bundle.ui-testing` target with `TEST_TARGET_NAME` set to the app. [observed]
- **`-only-testing` needs `()`.** For a Swift Testing test, use `SiriMemoriesEvaluations/SiriMemoriesEvaluations/norwegianRecallFindsTheBirthday()`. Without `()`, xcodebuild runs 0 tests and exits 0. [observed]
- **The transcript is lost unless you keep it.** `EvaluationResult` holds only scores. The spike wraps `SiriService.run(scenario:)` in its `Evaluation.subject(from:)`, keeps each subject, and attaches `subject.siriTranscript` as text with `Attachment.record`. `xcrun xcresulttool export attachments` then exports the transcripts, the scores and the screen recordings. [observed]
- **A dialog probably replaces Siri's answer.** In run 2, Siri showed the English dialog "Fra Memories: Here is what you saved." as its reply. [observed] In run 3, SearchMemories had the dialog "Her er det du har lagret." in its code and was called. Siri Response scored 0.0. [observed in code and metrics] Run 3 saved no response text, and its end frames show no dialog ([Recall](docs/evidence/run3-recall-frames.png), [Follow-up](docs/evidence/run3-followup-frames.png)). [observed] Commit `f307de16665` removed the dialog. In run 4, Siri said "Ingrid har bursdag 3. mars .", and Siri Response scored 1.0. [observed] The run 3 to run 4 change has one run per condition. So the dialog as the cause of the score is inferred, but strong. [inferred] Counter-evidence: in run 2, Recall scored Siri Response 1.0 while the dialog was still in the code. The spike does not know if SearchMemories ran in run 2 Recall. [observed]
- **Skills Loaded is Siri's choice.** In run 4 Recall, Siri called SearchMemories and answered correctly with no skill loaded. `Loads(.required)` then fails the test. [observed]
- **Generable arguments score 0.0.** Siri sends `NewMemory` as `AnyAppEntity`. It does not read as `AnyTransientAppEntity`. The expectation must use `definitions.transientEntities["NewMemory"]`, because `definitions.entities["NewMemory"].expect(...)` returns `AppEntityExpectation`, which does not compile as an argument expectation. Intents is 0.0 in runs 3–6. [observed] The transcripts of runs 5 and 6 show the correct body. [observed] The type mismatch as cause is inferred, but strong. [inferred]
- **Intent parameter expectations take only `ResolvableIntentValueExpectation`.** `entity.expect(title:)` in an argument is a compile error. The Follow-up scenario checks the parking memory with `Finds` instead. [observed]
- **Found Entities ignores intent results.** In Follow-up, SearchMemories returned the parking memory, but Found Entities is 0.0 and the transcript has `Found entities: none`. [observed; that intent results never count is inferred]
- **The privacy test is weak.** It passed in runs 1–4. In run 4, Siri did not call the app; it searched mail, messages and notes. The test proves no leak only for this answer. [observed]
- **Negative expectations are only for calls.** `Calls(.disallowed)` checks that an intent is not called; the Follow-up scenario uses it for AddMemory. [observed] The spike found no negative expectation for response text or entities. So the privacy test reads the transcript itself. [observed]
- **Failure shape.** A failed metric gives `** TEST EXECUTE FAILED **` and exit 65. [observed]

Evidence: [step3-report.md](docs/evidence/step3-report.md), [step5-run3-transcripts.md](docs/evidence/step5-run3-transcripts.md), [step5-run5-add.md](docs/evidence/step5-run5-add.md), [step5-run6-add.md](docs/evidence/step5-run6-add.md), [run6-transcripts/add-nb-transcript.txt](docs/evidence/run6-transcripts/add-nb-transcript.txt), [run4-transcripts/privacy-nb-transcript.txt](docs/evidence/run4-transcripts/privacy-nb-transcript.txt).

## Siri Integration Advisor

- In Xcode 27.3, the Siri Integration Advisor is an Xcode Intelligence chat skill (`siri-app-integration.idechatprompttemplate` in `IDEIntelligenceChat.framework`). There is also `siri-evaluations.idechatprompttemplate`. [observed]
- Its findings come from the CLI `xcrun sirimetadataanalyzer <App.app|Metadata.appintents|extract.actionsdata>`. Options include `--format text|json|diagnostics|preview`, `--language`, `--config`, `--schemas`, `--swift-const-values-list` and `--skip-embedded-apps`. [observed] It exits 0 when the analysis completes, also with findings. It exits 1 when the analysis fails. [observed in [sirimetadataanalyzer-help.txt](docs/evidence/sirimetadataanalyzer-help.txt); only the runs with 0 findings have a recorded exit code]
- The first run reported 5 × SMA203: a `MemoryEntity` property has no description. After commit `7e07343fc0f` added descriptions, it reported no findings. [observed]

Evidence: [step4-analyzer-text.txt](docs/evidence/step4-analyzer-text.txt), [step5-analyzer-nb.txt](docs/evidence/step5-analyzer-nb.txt).

## Surprises and open questions

Surprises:

- Siri reached SearchMemories with English app text in run 2 [observed], and probably AddMemory too. [inferred, strong]
- A tool dialog is shown as Siri's reply. [observed in run 2] It probably replaces Siri's own answer. [inferred, one run per condition]
- Siri chooses whether to load a skill, and it can answer correctly without it. [observed]
- The `.internal` property name appears in intent results in the transcript. [observed]

Open questions:

- In run 2, Recall scored Siri Response 1.0 but Intents 0.0. No transcript exists for run 2, so it is not known how Siri got the answer.
- Why did the Intents metric change from 0.0 (run 2) to 1.0 (run 3) for Recall and Follow-up? Does the app text language matter to Siri at all?
- Does a string catalog with a second language work, or must the development language match Siri?
- Does `authenticationPolicy: .requiresAuthentication` ask for an unlock when the phone is locked?
- Does Siri show the snippet card, and where?
- Does Siri use the Spotlight index of `IndexedEntity`?
- Why did Siri not call GetMemory? The search results already contain the body. [inferred]
- Do tool intents work when they are outside the app target, for example in a framework? The spike tested only the app target.
- Does the Xcode chat skill give more than the CLI?

The ledger asked if Siri AI works on this phone at all. Runs 2–6 answer yes. [observed]

## Implications for Expo

All items are `[inferred]` from the evidence above.

1. **Config plugin scope is small.** The tool intents needed no entitlement and no Info.plist key. A config plugin may not need to add any for this feature.
2. **The language question is open.** Norwegian Siri called the tools with English app text (run 2). The spike did not show that the app text language matters. Planning needs a follow-up test with transcripts before it decides how an Expo app ships Siri-facing strings per language.
3. **The skills bundle needs correct Xcode project wiring.** Prebuild must add `.skillsbundle` as a file reference in the Resources build phase. If prebuild adds it as a group, the build copies `SKILL.md` and skips the processor, as XcodeGen did.
4. **Tool intents should return values, not dialogs.** An Expo API or its docs should steer authors away from a dialog in tool intents.
5. **The app process is enough.** The intents ran in the app process with `AppDependencyManager`. This case needed no extension and no App Group.
6. **The analyzer can run in CI.** `sirimetadataanalyzer` reads a built `.app`. Its help text says it exits 0 also when it has findings, so a check must read the `--format json` output. The spike did not check the exit code of a run with findings. It is a candidate for an Expo check. It reported 0 findings for both the English and the Norwegian metadata.
7. **Siri tests need a device.** SiriEvaluations is not in the simulator SDK. It needs a UI test target and same-team signing. Simulator CI cannot run it.
8. **Evaluation metrics need care.** Expo test guidance should tell authors to save transcripts and not to trust the Intents metric for generable arguments.
9. **The module location is untested.** Expo modules ship as pods or Swift packages. The spike put the intents in the app target only. Planning should test intents outside the app target before it picks an API shape.
