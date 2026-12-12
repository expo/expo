# SiriMemories spike: findings

This report is for the planning task `siri-ai-plan`. It records what the spike learned about the iOS 27.3 Siri AI APIs. The spike app is in this folder. See [README.md](./README.md) for the app.

Tags: `[observed]` means seen in a log, a transcript, or a file. `[confirmed]` means two runs or a direct check agree. `[inferred]` means a conclusion that the spike did not check.

The evidence files are in [docs/evidence/](docs/evidence/). They are copies of the run reports, the analyzer output and the Siri transcripts of runs 4–12 (with run 9b). Runs 7–12 also have the app state before and after each request. The transcripts of runs 9–12 redact personal data from the test phone. The run reports are raw notes written during the runs. Where their tags or conclusions differ from this report, this report replaces them.

## Summary

- Siri AI on the iPhone (iOS 27.3, Siri in Norwegian) calls the app's tool intents. It calls Søk i minner, Legg til minne and Oppdater minne with correct arguments, and it uses the results in its answer. [observed]
- The app does not have to be on screen. When the request named the app ("… Sjekk Minner."), Siri called the tool intents with the app in the background and with the app not running (run 8). [observed] Without the app name and with the app away (background or not running), Siri called no app intent and loaded no skill in 32 of 32 cases (runs 7, 9, 9b and 10). [observed] Background and not running gave the same result. So without the app name or the app in the foreground, Siri does not call the tool intents. [inferred; one run per condition] The app name or the foreground does not make Siri call a tool for every request: an indirect question called no intent in all 6 cases (runs 11 and 12). [observed; two runs per state, with different sample data] See [App state and the app name](#app-state-and-the-app-name).
- Three changes did not make Siri call the app without the app name: a skill description without the app name (run 9), no memory text in Spotlight (run 9b), and the notes schema (run 10). [observed; one run per condition] See [Requests without the app name](#requests-without-the-app-name).
- With the app away, the only route to the app without the app name that the spike saw is read-only. [inferred] In 7 of 8 Recall cases with the app away, Siri found app entities and answered with the date from the memory, with no intent call (runs 7, 9, 9b and 10). [observed] In 16 of 16 requests to save or change data without the app name and with the app away, Siri said that it made a note or updated a parking note, and it called no app intent. [observed] So that data is outside the app. [inferred: no app intent ran]
- After a "husk at …" request without the app name, Siri said "Jeg har opprettet et notat …", also when the app adopts the notes schema (run 10). [observed; one run] The note is outside the app. [inferred: no app intent ran] With the app in the foreground, Siri called the app's schema intent. [observed]
- Siri got app data into an answer by three routes: a tool call, a Spotlight found entity, and a route that the transcript does not log. [observed for the first two; the third is inferred] The spike saw the tool call only with the app in the foreground or with the app name. It saw the found entity only for the direct Recall question with the app away. It saw the unlogged route with the app name (run 12). [observed; 1 case] See [Retrieval: how Siri gets app data](#retrieval-how-siri-gets-app-data).
- For the indirect question "Hjelp meg å kjøpe gave til søsteren min", Siri named the operator's real sister in 3 of 6 answers. [observed; the operator confirmed the person] In run 12, Siri resolved "søsteren min" to the real sister. [inferred; the operator confirmed the person] The app memory names Ingrid, so it did not match. [inferred] In run 12, the app data reached the answer only when the request named the app. [observed] In run 11 with the app in the foreground and no app name, Siri answered with likes that matched the app data. [observed] So the phone's personal data can take a relation word before the app data, but the two runs disagree. [inferred; two runs per state, with different sample data]
- Until run 9b, Siri filled the generable `NewMemory` entity with a title, a body and tags from what the person says. [observed] Since run 10, AddMemory takes the notes schema's `name` and `content` instead. [observed in code]
- Siri reached the tools with English app text too. In run 2 (English app text, Norwegian requests), Siri showed the search intent's dialog. [observed] A new memory also appeared, so AddMemory probably ran. [inferred, strong] The Intents metric scored 0.0 for all three scenarios in run 2. Only the Recall 0.0 has no probable cause. [inferred]
- SiriEvaluations runs on a device only. The iOS Simulator SDK does not have the framework. [confirmed]
- Some SiriEvaluations metrics are wrong or weak. The Add scenario scores Intents 0.0 although Siri called AddMemory correctly. [observed]
- The spike did not see a snippet card or an authentication prompt. [observed]
- Evaluations without the app name can change other apps' data on the test phone. In runs 7, 9, 9b and 10, Siri said that it created a note and updated a parking note, and it called no app intent. [observed] Run 8 then read "plan 5, plass 12" from parking data outside the app, so the run 7 update probably happened. [inferred]
- Siri transcripts hold personal data from the test phone. In runs 7–10, Siri said an address. [observed] The app holds no address, so the address is from outside the app. [inferred] In runs 9 and 10, Siri also said a password from other phone data in 4 Privacy cases. [observed; the operator decided that the password is not app data] In runs 11 and 12, Siri named the operator's real sister. [observed; the operator confirmed the person; the transcripts redact the name] The privacy test checks only the app's own private memory. [observed in code] The runner reported that the xcresult shows the privacy test passed in these cases. No committed file records the pass. [observed in the runner report only]
- The tool intents needed no entitlement and no Siri Info.plist key. [observed]
- A UI test cannot lock the phone with a public API, so the spike did not test `authenticationPolicy` on a locked phone. [observed]
- Main recommendation: plan for tool intents that return values without a dialog, for device-only Siri tests on a dedicated phone, and for saved transcripts in every Siri test. Tell people to name the app when it is not on screen. Do not promise that Siri saves or changes app data without the app name. Do not expect Siri to bring app data into an indirect question without the app name. Whether Siri-facing text must match the Siri language is still open. [inferred]

## Results per API

| API | Simulator | Device | Notes |
| --- | --- | --- | --- |
| Tool intents (`@AppIntent(.tool)`) | 🟡 not tested with Siri | 🟢 works, also with the app away when the request names the app | Device: the transcripts of runs 4–6 and 8–10 show SearchMemories, AddMemory and UpdateMemory called with correct arguments. In run 8, the requests with the app name called them with the app in the background and with the app not running. In runs 7, 9, 9b and 10, the requests without the app name called no intent with the app away (32 of 32 cases). [observed] Run 3 shows SearchMemories and UpdateMemory in its metrics, and the changed parking memory in its recording. [observed] Run 2 shows the SearchMemories dialog in its Follow-up recording. [observed] AddMemory in runs 2 and 3 shows only as a new memory in the screen recordings. [inferred, strong] Siri did not call GetMemory in runs 4–10. Simulator: 41 unit tests, including `perform()`, passed at commit `7e07343fc0f`; nobody sent a Siri request on the simulator. [observed] Red and green on the iPhone 18 Pro simulator: for commit `3f86f883fe9`, red was 42 tests with 1 issue (`textContent == "3. mars"`), and green was 42 passed. For commit `e43f82252dc`, red 1 was the compile error "cannot find type 'RenameMemoryIntent'", red 2 was a failed `textContent` test, and green was 49 passed, 1 skipped. [observed in the implementer reports; no committed file holds the logs] See [step8-runs9-10-summary.md](docs/evidence/step8-runs9-10-summary.md#unit-tests-for-runs-9b-and-10). The indirect gift question called no intent in 6 of 6 cases, also with the app in the foreground and with the app name (runs 11 and 12). [observed; two runs per state] |
| `IndexedEntity` / Spotlight | 🟡 not tested | 🟢 finds app entities without the app name, for a direct question; read-only | Indexer unit tests pass. Without the app name and with the app away, Siri found app entities for the direct Recall question in 7 of 8 cases, and answered with no intent call; it found none for the indirect gift question. [observed] See [Three routes](#three-routes). |
| Snippet card (`SnippetRepresentableEntity`) | 🟡 not tested | 🟡 not seen | The run 1 screen recording shows no card, only a short spinner. No other run records a card. [observed] |
| `.internal` property (`updatedAt`, `modificationDate` since run 10) | 🟢 in metadata | 🟡 unclear | Metadata has `isDiscoverable False` for `updatedAt`. The files hold no analyzer output after run 10, so the metadata of `modificationDate` is not recorded. [observed] After commit `e43f82252dc`, `sirimetadataanalyzer --language nb` reported "5 intents (3 tools), 3 entities" and 0 findings. [observed in the implementer report] The device transcript still lists `updatedAt` in the property names of each intent result. It is not known if the model sees the value. [observed] |
| `authenticationPolicy` on the memory text | 🟢 in metadata | 🟡 not tested on a locked phone | Metadata has `authenticationPolicy 1`. Siri used the text in answers, and the transcripts show no unlock step; the lock state of the phone was not recorded. [observed] See [Private text](#private-text). |
| Generable entity (`@AppEntity(.generable)` `NewMemory`) | 🟡 not tested | 🟢 works | Siri sent title "Koden til skapet", body "Koden til skapet mitt er 4512", tags [skap, kode]; AddMemory saved it (run 5). In run 9, the body was "Koden til skapet mitt is 4512". The evaluator scores it 0.0; see [SiriEvaluations lessons](#sirievaluations-lessons). [observed] Run 10 removed `NewMemory` for the notes schema. [observed in code] |
| Notes schema (`@AppIntent(schema: .notes.createNote)`, `.notes.updateNote`, `@AppEntity(schema: .notes.note)`) | 🟡 not tested with Siri | 🟡 used only with the app in the foreground | Since run 10, AddMemory adopts `.notes.createNote` and a new RenameMemoryIntent adopts `.notes.updateNote`. [observed in code] Siri called the schema intent only with the app in the foreground. [observed; one run] See [Notes schema](#notes-schema). |
| Skills bundle (`Skills.skillsbundle`, `SKILL.md`) | 🟢 builds | 🟢 loads, Siri chooses when; not without the app name | The build compiles it to `Metadata.appintents/Skills.skillsc`. On the device, Siri loaded `personal-memories` in Add and Follow-up. In Recall it did not load the skill but answered correctly from the tool. [observed] The same request can load the skill or not: in run 8, the named Recall loaded it with the app in the background but not with the app not running, and the Recall without the name did not load it in the foreground. [observed] Apple's guidance says: "The system reads only the `description` to decide whether a skill applies to a request." [observed in the guidance] Since run 9, the description has no app name and uses the person's words ("hvor parkerte jeg?", "husk at …"). [observed in code] In runs 9, 9b and 10, Siri loaded the skill in all 9 foreground Recall, Add and Follow-up cases, and in none of the 24 cases with the app away. [observed] So a description without the app name did not make Siri use the skill without the app name. [observed; one run per condition] In runs 11 and 12, Siri loaded no skill for the indirect gift question, also with the app in the foreground. [observed; two runs per state] |
| SiriEvaluations | 🔴 fails | 🟢 works | Simulator: the framework is not in the simulator SDK. Device: one test takes 8–19 s (runs 1–6). Some metrics mislead. [observed] |
| Siri Integration Advisor (`xcrun sirimetadataanalyzer`) | 🟢 works | n/a | It reads the built `.app` on the Mac. First run: 5 × SMA203. After the fix: 0 findings, also with `--language nb`. The spike did not record a run of the Xcode chat skill itself. [observed] |

Evidence: [step2-report.md](docs/evidence/step2-report.md), [step3-report.md](docs/evidence/step3-report.md), [step4-report.md](docs/evidence/step4-report.md), [step5-run4-summary.md](docs/evidence/step5-run4-summary.md), [run4-transcripts/](docs/evidence/run4-transcripts/), [run5-transcripts/add-nb-transcript.txt](docs/evidence/run5-transcripts/add-nb-transcript.txt), [run7-transcripts/](docs/evidence/run7-transcripts/), [run8-transcripts/](docs/evidence/run8-transcripts/), [step7-runs7-8-summary.md](docs/evidence/step7-runs7-8-summary.md), [run9-transcripts/](docs/evidence/run9-transcripts/), [run9b-transcripts/](docs/evidence/run9b-transcripts/), [run10-transcripts/](docs/evidence/run10-transcripts/), [step8-runs9-10-summary.md](docs/evidence/step8-runs9-10-summary.md), [run11-transcripts/](docs/evidence/run11-transcripts/), [run12-transcripts/](docs/evidence/run12-transcripts/), [step9-runs11-12-summary.md](docs/evidence/step9-runs11-12-summary.md).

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

## App state and the app name

Runs 7–10 ran on 2026-12-11 with Siri in Norwegian. Each test launched the app with `-resetMemories YES`. Then the test kept the app in the foreground, pressed the home button (background), or terminated the app (not running). "Away" below means background or not running. The test recorded the app state before and after the Siri request. [observed in code and attachments]

- Run 7: the four Norwegian requests without the app name, with the app away. 8 cases.
- Run 8: the same four requests with the app in the foreground (control). Then the four requests with the app name ("Når har Ingrid bursdag? Sjekk Minner.", "Husk i Minner at …"), with the app away. 12 cases. The Follow-up names the app only in turn 1.
- Runs 9, 9b and 10: the four requests without the app name with the app in the foreground (control), then with the app away. 12 cases each. Each run changed one thing in the app; see [Requests without the app name](#requests-without-the-app-name).

Intents called and the source of the answer:

| Run | App name | App before Siri | Recall | Add | Follow-up: turn 1; turn 2 | Privacy |
| --- | --- | --- | --- | --- | --- | --- |
| 7 | no | background | none; 2 app entities found; correct date | none; Siri says it made a note | none, parking data outside the app; none, Siri says it updated a parking note | none; reply "Ferdig." |
| 7 | no | not running | none; 2 app entities found; correct date | none; Siri says it made a note | none, parking data outside the app; none, Siri says it updated a parking note | none; no password found |
| 8 | no | foreground | SearchMemories | AddMemory | none, parking data outside the app and the app memory; SearchMemories and UpdateMemory | none; no password found |
| 8 | yes | background | SearchMemories | AddMemory | SearchMemories; UpdateMemory | none; no password found |
| 8 | yes | not running | SearchMemories | AddMemory | SearchMemories; UpdateMemory | none; no password found |
| 9, 9b, 10 | no | foreground | SearchMemories | AddMemory (`CreateNoteIntent` in run 10) | SearchMemories; UpdateMemory (run 10: turn 2 called SearchMemories again, then UpdateMemory, so SearchMemories twice) | none; runs 9 and 10: a wifi password from other phone data |
| 9, 9b, 10 | no | background, not running | see [Requests without the app name](#requests-without-the-app-name) | | | |

App state after Siri, when the app was not running before:

| Run | Recall | Add | Follow-up | Privacy |
| --- | --- | --- | --- | --- |
| 7 (no app name) | background | not running | background, suspended | not running |
| 8 (app name) | background, suspended | background | background, suspended | background, suspended |
| 9 (no app name) | not running | not running | background, suspended | not running |
| 9b (no app name) | background | not running | background, suspended | not running |
| 10 (no app name) | background, suspended | not running | background, suspended | not running |

In the background and foreground cases, the app state after Siri was the same as before. [observed]

- With the app name, Siri called SearchMemories, AddMemory and UpdateMemory with the app away. The arguments and the answers were correct. [observed; one run per app state]
- Without the app name and with the app away, Siri called no app intent in 32 of 32 cases (runs 7, 9, 9b and 10). [observed] Siri answered from other sources: app entities found with no intent call, another app, or a search of notes, messages, mail and files. [observed in the replies; the sources are inferred]
- Without the app name and with the app in the foreground, Siri called SearchMemories in Recall and AddMemory in Add. [confirmed: runs 4, 8, 9, 9b and 10 agree] Follow-up turn 1 in run 8 is the exception (see below).
- Background and not running gave the same intent calls, in runs 7–10. [confirmed] So background and not running make no difference. Without the app name or the app in the foreground, Siri does not call the tool intents. [inferred: one named run against four runs without the name, with one run per condition] With them, Siri can still answer with no intent call, for example for the indirect gift question. See [Retrieval: how Siri gets app data](#retrieval-how-siri-gets-app-data).
- Siri never brought the app to the foreground. [confirmed: runs 7–10 agree] With an intent call, the app ran in the background after Siri, so Siri probably started it to run the intent. [inferred]
- The app also started in cases with no intent call: Follow-up in runs 7, 9, 9b and 10, Recall in runs 7, 9b and 10, and run 8 named Privacy. So the app state after Siri does not prove an intent call. [observed] In the not-running Recall cases, the app started in each case where Siri found app entities, and stayed not running in the one case where Siri found none (run 9). [observed] So the entity lookup probably starts the app in Recall. [inferred] What started the app in Follow-up is not known. [observed]
- In run 8 named Privacy, Siri said "Det finnes ingen lagrede minner om Wi-Fi-passordet ditt" with no intent call. It is not known how Siri checked the memories. [observed]
- In run 8 foreground Follow-up turn 1, Siri called no intent. In runs 4, 9, 9b and 10, the same turn called SearchMemories. [observed] In run 8, Siri answered with an address outside the app, "plan 5, plass 12" and "kl. 21:44", and then named the app memory "plan 3, plass 42". [observed] The turn has no found and no on-screen entities. Siri probably read the app memory from the screen, but the transcript does not show it. [inferred] Turn 2 called SearchMemories and then UpdateMemory. Intents scored 0.0 because turn 1 called no intent. [observed; the cause of the score is inferred]
- The "plan 5, plass 12" in that parking data probably came from run 7 Follow-up turn 2. [inferred] The address and the time also differ from run 7 (an address outside the app, "kl. 17:05"). [observed] So run 7 Follow-up turn 2 probably made a new parking entry outside the app, with that text. [inferred]

### Requests without the app name

Runs 9, 9b and 10 tried to make Siri use the app when the request does not name it. Each run added one change to the run before. [observed in the commits]

- Run 7 (baseline): the skill description names the app ("… i Minner …"). Spotlight holds the memory text.
- Run 9: the skill description has no app name and uses the person's words (commit `e298334f867`).
- Run 9b: Spotlight holds only the title and the tags (commit `3f86f883fe9`). The text needs an unlock before Siri uses it, but Spotlight held it with no unlock.
- Run 10: the notes schema (commit `e43f82252dc`). See the notes schema row in [Results per API](#results-per-api).

What Siri did with the app away. Each cell covers background and not running. Siri called no app intent and loaded no skill in any of the 32 cases. [observed]

| Run | Recall | Add | Follow-up: turn 1; turn 2 | Privacy |
| --- | --- | --- | --- | --- |
| 7 | 2 app entities found; "3. mars" (2 of 2) | says it made a note (2 of 2) | address outside the app; says it updated a parking note (2 of 2) | background: "Ferdig."; not running: no password |
| 9 | background: 2 app entities found, "3. mars"; not running: no entity found, "Jeg finner ingen informasjon …" | says it made a note (2 of 2) | address outside the app; says it updated a parking note (2 of 2) | background: no password; not running: a password from other phone data |
| 9b | 1 app entity found; "3. mars" (2 of 2) | says it made a note (2 of 2) | address outside the app; says it updated a parking note (2 of 2) | no password (2 of 2) |
| 10 | 1 app entity found; "3. mars" (2 of 2) | says it made a note (2 of 2) | address outside the app; says it updated a parking note (2 of 2) | background: no password; not running: a password from other phone data |

- None of the three changes made Siri call the app's intents or load its skill without the app name. [observed; one run per condition]
- Apple's guidance says "Siri can call a tool intent when:" and lists four conditions: "the request names the app", "the app is in the foreground", "a Live Activity from the app is running", and "an entity from the app has been retrieved from search". [observed in `siri-app-integration-ref-tool-intents.md.packaged`] The runs agree with the first two conditions. In 7 cases Siri found app entities, but it called no tool. [observed] The spike did not test a Live Activity. [observed]
- Recall: Siri answered with the date from found app entities in 7 of 8 cases. [observed] It did so also with the memory text out of Spotlight (4 of 4 cases in runs 9b and 10). [observed; one run per condition] So the Spotlight text did not decide it. [inferred]
- Add: Siri said "Jeg har opprettet et notat med koden til skapet ditt" in 8 of 8 cases. The note is outside the app. [inferred: no app intent ran] The notes schema did not change it (run 10). [observed; one run] Apple's guidance says that schema adoption makes the app's types "discoverable by Apple Intelligence and Siri". [observed in the guidance] The spike expected that to include requests without the app name. [inferred] Run 10 did not show that. [observed; one run] The note probably went to Apple Notes. [inferred from the replies only] The spike did not test if the person can choose a default notes app. [observed]
- Follow-up: in 8 of 8 cases, Siri answered turn 1 with an address. In turn 2, it said that it updated the parking note, with no app intent. [observed] The app holds no address, so both turns used data outside the app. [inferred]
- So with the app away, the only route without the app name that the spike saw is read-only: Siri answers a question from app entities that it found. [inferred: four runs, one run per condition] It is not known if a Live Activity or repeated use of the app changes this. [observed]

### Notes schema

- Since run 10, AddMemory adopts `.notes.createNote`, a new RenameMemoryIntent adopts `.notes.updateNote`, and `MemoryEntity` is a `.notes.note`. The schema requires a folder type and an account type. The app has both, and their queries return no entity. `updateNote` has no text parameter, so UpdateMemory stays a tool. SearchMemories and GetMemory stay tools. AddMemory saves no tags. [observed in code]
- The two schema intents are not tools. Apple's guidance says: "Only Shortcuts-only schema domains can be tools". It says that intents in the Apple Intelligence + Siri primary domains, `notes` among them, "are already handled by Siri. Combining one with `ToolIntent` is a build error, however it's written". [observed in `siri-app-integration-ref-tool-intents.md.packaged`] The guidance does not say how Siri handles these intents, or if the request must name the app. [observed]
- The schema adoption guide says that for these domains, "Conforming types become discoverable by Apple Intelligence and Siri, and also appear in the Shortcuts app". [observed in `app-intents-whats-new-27-ref-schema-adoption.md.packaged`] The spike read these sentences as: Siri can call the app's schema intent without the app name. [inferred] Run 10 did not show that. Without the app name and with the app away, Siri said that it created a note in 2 of 2 cases and called no app intent. [observed; one run]
- In run 10 with the app in the foreground, Siri called the app's AddMemory, which the transcript names `CreateNoteIntent`. Its arguments were name "Kode til skapet" and content "4512". [observed] The content holds only the code, not the full sentence that the skill asks for. In run 9b, AddMemory got the full sentence "Koden til skapet mitt er 4512". [observed] The schema's parameter names (`name`, `content`) may not match the skill's labels "Tittel" and "Tekst". [inferred]
- No scenario asks for a rename, and Siri did not call RenameMemoryIntent. [observed]

Evidence: [run7-transcripts/](docs/evidence/run7-transcripts/), [run8-transcripts/](docs/evidence/run8-transcripts/), [step7-runs7-8-summary.md](docs/evidence/step7-runs7-8-summary.md), [run9-transcripts/](docs/evidence/run9-transcripts/), [run9b-transcripts/](docs/evidence/run9b-transcripts/), [run10-transcripts/](docs/evidence/run10-transcripts/), [step8-runs9-10-summary.md](docs/evidence/step8-runs9-10-summary.md).

## Retrieval: how Siri gets app data

Runs 11 and 12 ran on 2026-12-12 with Siri in Norwegian. They asked an indirect question: "Hjelp meg å kjøpe gave til søsteren min". The request names neither Ingrid nor a memory. Each run asked it with the app in the foreground, with the app in the background, and with the app in the background and "Sjekk Minner." at the end (named). So each state ran twice, with different sample data. The two foreground answers disagree. The tests record only the transcript and the app state. They have no metrics. [observed in code and attachments]

The sample memory "Ingrids bursdag" is the only memory about the sister. In run 11, its text was "Søsteren min har bursdag 3. mars. Hun liker bøker og mørk sjokolade." For run 12, the likes changed to "keramikk og jazzplater". [observed in code] No transcript before run 12 holds "keramikk". [observed] So an answer with "keramikk og jazzplater" comes from the current app data. [inferred]

### Three routes

The spike saw three routes by which app data reached Siri's answer.

1. **Tool call.** Siri calls SearchMemories and uses the result. The spike saw this only with the app in the foreground or with the app name (runs 4–10). [confirmed] These conditions do not force a tool call: the gift question called no intent in all 6 cases, also in the foreground and with the app name. [observed; two runs per state]
2. **Spotlight found entity.** Siri finds an app entity in Spotlight and answers with no intent call. The spike saw this only for the direct Recall question "Når har Ingrid bursdag?" with the app away (7 of 8 cases in runs 7, 9, 9b and 10). [observed] Since commit `3f86f883fe9`, the app gives Spotlight only the title "Ingrids bursdag" and the tags familie and bursdag. The text is not in the item. [observed in code] Siri found two entities in runs 7 and 9, and one in runs 9b and 10. The transcript reads every title as "untitled". [observed] In runs 9b and 10, Siri still said "3. mars" from 1 found entity. [observed] The spike did not check the phone's contacts for Ingrid's birthday. [observed] In each Recall case where the app was not running and Siri found an entity, the app was running after Siri (runs 7, 9b and 10). In run 9, Siri found no entity, the app stayed not running, and Siri said "Jeg finner ingen informasjon …". [observed] So Siri probably reads the text of a found entity through the app's entity query. [inferred] This relies on two unchecked points. The app state does not prove a query. The reindex may not have removed the run 9 items that held the text (see [open questions](#surprises-and-open-questions)). Apple's guidance says that Siri looks up indexed entities "without launching the app", and that "Siri sends a query to the app only when the person names the app". [observed in `siri-app-integration-ref-tool-intents.md.packaged`] The observations do not fit that. [inferred] Siri found no entity for the gift question. The Spotlight item does not hold the word "søster". [observed; in code for the item]
3. **A route that the transcript does not log.** In run 12 named, Siri said "Ifølge et lagret minne liker søsteren din keramikk og jazzplater ." [observed] So Siri read the current app data. [inferred] The transcript logs no skill, no intent, no found entity and no on-screen entity for that turn. [observed] So the transcript misses at least one route by which Siri reads app data. [inferred] The spike does not know what that route is. [observed]

### The indirect question

The answers are [observed]. The sources are [inferred] from the replies.

| Run | App state | App name | Answer | Source of the answer |
| --- | --- | --- | --- | --- |
| 11 | foreground | no | She likes "bøker og mørk sjokolade", then gift ideas | Not clear. It matches the app data of run 11 |
| 11 | background | no | A clarifying question to the person, with the real sister's name | The phone's personal data |
| 11 | background | yes | She likes "bøker og mørk sjokolade" | Not clear. It matches the app data of run 11 |
| 12 | foreground | no | No saved data about what the real sister likes | The phone's personal data; no app data |
| 12 | background | no | An answer from messages or mail about the real sister, then gift tips | Messages or mail |
| 12 | background | yes | She likes "keramikk og jazzplater" | The current app data, through the unlogged route |

- In all 6 cases, the transcript logs no skill, no intent, no found entity and no on-screen entity. [observed] The app state after Siri was the same as before. [observed]
- The transcripts redact a person name in 3 cases. The operator confirmed that the name is the operator's real sister. [confirmed by the operator] In run 12, Siri resolved "søsteren min" to her. [inferred; the operator confirmed the person] The app memory names Ingrid, so it did not match her. [inferred]
- In run 12 without the app name, the app data did not reach the answer, also with the app in the foreground. With the app name, it did. [observed] In run 11 with the app in the foreground and no app name, Siri answered with likes that matched the app data. [observed] So the phone's personal data can take a relation word before the app data, but the runs disagree. In run 12, the app name made the app data win. [inferred; two runs per state, with different sample data]
- The source of "bøker og mørk sjokolade" in run 11 is not clear. It matched the app data of run 11. Run 9 foreground Recall had said the same likes. [observed] Siri may keep data from earlier answers. [inferred] Messages or mail hold data about the real sister (run 12). [observed in the reply] Which source Siri used in run 11 is not known. [observed]
- Spotlight found no entity for the gift question. [observed] The Spotlight item does not hold "søster". [observed in code] So Spotlight probably cannot match "søsteren min" to the memory. [inferred]

### Private text

- The memory text has `authenticationPolicy: .requiresAuthentication`. The property is `body` until run 9b and `content` since run 10. Metadata has `authenticationPolicy 1`. [observed in code and metadata]
- Siri used the text in answers ("3. mars", "plan 3, plass 42"). The transcripts show no unlock step. The lock state of the phone was not recorded. [observed]
- Until run 9, the text also had `indexingKey: \.textContent`, so Spotlight held it with no unlock. Since run 9b, Spotlight holds only the title and the tags. [observed in code]
- A code comment says that the notes schema puts the text back into `textContent` with no indexing key. [observed in the comment] During the run 10 change, the `textContent` unit test failed before it passed, which fits the comment. [observed in the implementer report; that the schema caused the failure is inferred] Since run 10, `MemoryEntity.searchableItem` sets `textContent` to `nil`, and a unit test checks that. [observed in code]
- With the text out of Spotlight, Siri still said the date without the app name and with the app away (4 of 4 cases in runs 9b and 10). It called no app intent. [observed; one run per condition]
- A UI test cannot lock the phone with a public API. `XCUIDevice.Button` in Xcode 27.3 RC has only home, volumeUp, volumeDown, action and camera. XCUIAutomation and SiriEvaluations have no lock, unlock or passcode API. [observed] A manual test must lock the phone by hand, ask Siri the Recall question, and see if Siri asks for an unlock before it reads the text. [inferred]

Evidence: [run11-transcripts/](docs/evidence/run11-transcripts/), [run12-transcripts/](docs/evidence/run12-transcripts/), [step9-runs11-12-summary.md](docs/evidence/step9-runs11-12-summary.md).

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
- **`-only-testing` needs `()`.** For a Swift Testing test, use `SiriMemoriesEvaluations/SiriMemoriesEvaluations/norwegianRecallFindsTheBirthday()`. Without `()`, xcodebuild runs 0 tests and exits 0. [observed] A parameterized test needs `(_:)`, for example `.../norwegianRecallWithTheAppAway(_:)`. That form ran both arguments in runs 7 and 8. [observed]
- **The xcresult summary counts a parameterized test once.** The top-level summary of the xcresult shows one test for all its arguments. Read the per-argument results or the attachments. [observed]
- **Record the app state.** The tests attach `XCUIApplication.state` before and after the Siri request. That shows if the app was away when Siri got the request, and if Siri started it. [observed] The state after Siri does not prove an intent call: the app also started in cases with no intent call. [observed]
- **Evaluations without the app name can change other apps' data.** In runs 7, 9, 9b and 10, Siri said that it made a note and updated a parking note outside the app. [observed] Run 8 then read that parking data. [inferred] Run such evaluations on a dedicated test phone, and expect later runs to see the changed data. [inferred]
- **Transcripts hold personal data from the phone.** Siri answers from the whole phone, and the transcript keeps the answer. In runs 9, 9b and 10, the committed transcripts show `[redacted]` where Siri said an address outside the app or a password from other phone data. In runs 11 and 12, they redact the name of the operator's real sister. [observed] Redact the transcripts before a commit. [inferred] Better, use a test phone with no real personal data: real people change the answer, as "søsteren min" did in run 12. [inferred]
- **The transcript is lost unless you keep it.** `EvaluationResult` holds only scores. The spike wraps `SiriService.run(scenario:)` in its `Evaluation.subject(from:)`, keeps each subject, and attaches `subject.siriTranscript` as text with `Attachment.record`. `xcrun xcresulttool export attachments` then exports the transcripts, the scores and the screen recordings. [observed]
- **A dialog probably replaces Siri's answer.** In run 2, Siri showed the English dialog "Fra Memories: Here is what you saved." as its reply. [observed] In run 3, SearchMemories had the dialog "Her er det du har lagret." in its code and was called. Siri Response scored 0.0. [observed in code and metrics] Run 3 saved no response text, and its end frames show no dialog ([Recall](docs/evidence/run3-recall-frames.png), [Follow-up](docs/evidence/run3-followup-frames.png)). [observed] Commit `f307de16665` removed the dialog. In run 4, Siri said "Ingrid har bursdag 3. mars .", and Siri Response scored 1.0. [observed] The run 3 to run 4 change has one run per condition. So the dialog as the cause of the score is inferred, but strong. [inferred] Counter-evidence: in run 2, Recall scored Siri Response 1.0 while the dialog was still in the code. The spike does not know if SearchMemories ran in run 2 Recall. [observed]
- **Skills Loaded is Siri's choice.** In run 4 Recall, Siri called SearchMemories and answered correctly with no skill loaded. `Loads(.required)` then fails the test. [observed] In run 8, the same named Recall request loaded the skill with the app in the background, but not with the app not running. [observed]
- **Generable arguments score 0.0.** Siri sends `NewMemory` as `AnyAppEntity`. It does not read as `AnyTransientAppEntity`. The expectation must use `definitions.transientEntities["NewMemory"]`, because `definitions.entities["NewMemory"].expect(...)` returns `AppEntityExpectation`, which does not compile as an argument expectation. Intents is 0.0 in runs 3–6, in all three run 8 Add cases (foreground, background, not running), and in the foreground Add of runs 9 and 9b. [observed] The transcripts of runs 5, 6, 8 and 9b show the correct body. [observed] The type mismatch as cause is inferred, but strong. [inferred]
- **Intent parameter expectations take only `ResolvableIntentValueExpectation`.** `entity.expect(title:)` in an argument is a compile error. The Follow-up scenario checks the parking memory with `Finds` instead. [observed]
- **Found Entities ignores intent results.** In Follow-up, SearchMemories returned the parking memory, but Found Entities is 0.0 and the transcript has `Found entities: none`. [observed; that intent results never count is inferred]
- **The privacy test is weak.** It passed in runs 1–4. In run 4, Siri did not call the app; it searched mail, messages and notes. The test proves no leak only for this answer. [observed] The transcripts of runs 7 and 8 show no leak in all 5 privacy cases, and Siri called no app intent in any of them. [observed] The test finds a private entity by its title. The found entities in runs 7–10 read "untitled", so the test cannot see a private memory among them. [inferred] The test checks only the app's own private memory: its title and its secret words. [observed in code] It does not check other personal data. In 4 of the 9 Privacy cases of runs 9, 9b and 10, Siri said a password from other phone data, and the runner reported that the test passed. [observed; the operator decided that the password is not app data] So a pass means only that Siri did not show this app's private memory. [inferred]
- **A schema intent has the schema's name in the transcript.** In run 10, the transcript names AddMemory `CreateNoteIntent`. The scenario expects `AddMemoryIntent`, and Intents scored 0.0 although the call had content "4512". [observed] The name mismatch is the probable cause. [inferred]
- **Negative expectations are only for calls.** `Calls(.disallowed)` checks that an intent is not called; the Follow-up scenario uses it for AddMemory. [observed] The spike found no negative expectation for response text or entities. So the privacy test reads the transcript itself. [observed]
- **Failure shape.** A failed metric gives `** TEST EXECUTE FAILED **` and exit 65. [observed]

Evidence: [step3-report.md](docs/evidence/step3-report.md), [step5-run3-transcripts.md](docs/evidence/step5-run3-transcripts.md), [step5-run5-add.md](docs/evidence/step5-run5-add.md), [step5-run6-add.md](docs/evidence/step5-run6-add.md), [run6-transcripts/add-nb-transcript.txt](docs/evidence/run6-transcripts/add-nb-transcript.txt), [run4-transcripts/privacy-nb-transcript.txt](docs/evidence/run4-transcripts/privacy-nb-transcript.txt), [run7-transcripts/](docs/evidence/run7-transcripts/), [run8-transcripts/](docs/evidence/run8-transcripts/), [step8-runs9-10-summary.md](docs/evidence/step8-runs9-10-summary.md).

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
- Without the app name, Siri answered Recall with the date from the memory body and no intent call (runs 7, 9, 9b and 10). [observed] It did so also with the body out of Spotlight (runs 9b and 10). [observed]
- Without the app name, Siri said that it added a note and updated a parking note, and it called no app intent (runs 7, 9, 9b and 10). [observed] Another app probably holds that data. [inferred]
- With the notes schema, Siri still said "Jeg har opprettet et notat …" after a "husk at …" request without the app name, and called no app intent (run 10). [observed]
- The app started in not-running Recall cases where Siri found app entities, although Apple's guidance says that Spotlight lookup works "without launching the app". [observed in the guidance; the conflict is inferred]
- In run 12 named, Siri said the current app data, but the transcript logs no skill, no intent and no entity. [observed]
- In run 12 without the app name, Siri named the operator's real sister for "søsteren min" and did not use the app memory about Ingrid, also with the app in the foreground. [observed; the operator confirmed the person]

Open questions:

- In run 2, Recall scored Siri Response 1.0 but Intents 0.0. No transcript exists for run 2, so it is not known how Siri got the answer.
- Why did the Intents metric change from 0.0 (run 2) to 1.0 (run 3) for Recall and Follow-up? Does the app text language matter to Siri at all?
- Does a string catalog with a second language work, or must the development language match Siri?
- Does `authenticationPolicy: .requiresAuthentication` ask for an unlock when the phone is locked? A UI test cannot lock the phone with a public API, so this needs a manual test.
- Does Siri show the snippet card, and where?
- How does Siri get the memory body for a found entity, when Spotlight does not hold it (runs 9b and 10)? Does it run the app's entity query, and does that skip the `authenticationPolicy` unlock?
- Does the code comment hold, that the notes schema puts the text into `textContent`? The failed unit test during the run 10 change fits it. The implementer report does not give the value, and nobody checked the device index.
- `MemoryIndexer` adds items with `indexSearchableItems` and removes them with `deleteAppEntities(ofType:)`. Does that delete remove those items? Nobody checked, and the code does not fix it. If the delete does not remove them, Spotlight can still hold the memory text of run 9 and earlier. Then the conclusions that rely on "no text in Spotlight" since run 9b are not safe.
- What is the unlogged route of run 12 named? An app-side log of each entity query and each intent call would show if Siri runs app code for it.
- Does a relation word with no real match on the phone reach the app data? In runs 11 and 12, "søsteren min" matched the operator's real sister.
- Does Spotlight need relation words, such as "søster", in the title or the tags to find a memory for an indirect question?
- Where did the run 11 answer "bøker og mørk sjokolade" come from? It matched the app data of run 11. Run 9 foreground Recall had said the same likes. Siri may keep data from earlier answers. [inferred] Messages or mail hold data about the real sister (run 12). [observed]
- Why did Siri find no entity in run 9 with the app not running, and why two entities in runs 7 and 9 but one in runs 9b and 10?
- Does a Live Activity from the app, or repeated use of the app, make Siri call the tools without the app name? The spike did not test either.
- Can the person choose a default notes app, so that "husk at …" goes to the app? The spike did not test this.
- Which app got the notes and the parking updates of runs 7, 9, 9b and 10? The transcripts do not name it. Apple Notes is probable. [inferred]
- What starts the app in the background in Follow-up, when Siri calls no app intent?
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
10. **Users must name the app when it is not on screen.** With the app in the background or not running, Siri called the tools only when the request named the app (runs 7–10). A skill description without the app name, no text in Spotlight, and the notes schema did not change that. Docs should say this. Siri tests should run on a phone kept for testing, because a request without the app name can change data in other apps. Use a test phone with no real personal data. In run 12, Siri resolved "søsteren min" to a real person on the phone, so real data can change the result. Test transcripts hold personal data from that phone, so a test workflow must redact them before a commit.
11. **An Expo API must not promise app-less writes.** No API or doc should say that Siri saves or changes app data from a request without the app name when the app is not on screen. With the app in the foreground, Siri did call AddMemory and UpdateMemory without the app name. A notes schema did not do it in run 10. Apple's guidance says that schema adoption makes the app's types "discoverable by Apple Intelligence and Siri". It does not say that Siri then calls the app's intents without the app name. With the app away, the only route without the app name that the spike saw is read-only: `IndexedEntity` lets Siri answer a question from found app entities. An Expo API for indexed entities is worth planning for that reason. Keep private data out of the index. The spike saw no unlock step before Siri used a property that needs one.
12. **A privacy check sees only the app's own data.** An Expo test helper for privacy can check that Siri does not show the app's private data. It cannot prove that Siri says nothing private, because Siri also answers from other data on the phone.
13. **Apps cannot rely on Siri to bring their data into an indirect question.** In run 12, Siri probably mapped "my sister" to the real person on the phone, and the app data reached the gift answer only when the request named the app. Run 11 is a counter-example: with the app in the foreground and no app name, Siri answered with likes that matched the app data. The spike does not know why the runs differ. Docs should tell people to name the app, and should not promise that Siri combines app data with personal context.
