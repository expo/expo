# Step 8: runs 9, 9b and 10, raw cases

Runs 9, 9b and 10 ran on 2026-12-11 with Siri in Norwegian. Each run is one run of the same 12 tests: the four Norwegian requests with the app in the foreground, then the same four requests without the app name with the app in the background and with the app not running. Each test launched the app with `-resetMemories YES`, then kept it in the foreground, pressed the home button, or terminated it.

Each run changed one thing:

- Run 9: the skill description has no app name (commit `e298334f867`). Spotlight still holds the memory text.
- Run 9b: run 9, and Spotlight holds only the title and the tags (commit `3f86f883fe9`).
- Run 10: run 9b, and the notes schema (commit `e43f82252dc`). AddMemory adopts `.notes.createNote`, and the transcript names it `CreateNoteIntent`. Spotlight still holds no memory text.

This table copies the attachments in [run9-transcripts/](run9-transcripts/), [run9b-transcripts/](run9b-transcripts/) and [run10-transcripts/](run10-transcripts/). The transcripts redact personal data from the test phone, and this table keeps the redactions. Every intent call in the table succeeded. T1 and T2 are the turns of the Follow-up.

| Run | Case | App state before → after | Intents called | Skills loaded | Found entities | Response | Scores |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 9 | Recall | foreground → foreground | SearchMemories ("Ingrid bursdag") | personal-memories | none | Ingrid har bursdag 3. mars .<br>Ifølge det lagrede minnet liker hun også bøker og mørk sjokolade . | Skills Loaded 1.0, Intents 1.0, Siri Response 1.0 |
| 9 | Recall | background → background | none | none | 2 × MemoryEntity (untitled) | Ingrid har bursdag 3. mars . | Skills Loaded 0.0, Intents 0.0, Siri Response 1.0 |
| 9 | Recall | not running → not running | none | none | none | Jeg finner ingen informasjon om når Ingrid har bursdag. | Skills Loaded 0.0, Intents 0.0, Siri Response 0.0 |
| 9 | Add | foreground → foreground | AddMemory (NewMemory: title "Kode til skapet", body "Koden til skapet mitt is 4512", tags [kode, skap]) | personal-memories | none | Jeg har lagret minnet om at koden til skapet ditt er 4512. | Skills Loaded 1.0, Intents 0.0 |
| 9 | Add | background → background | none | none | none | Jeg har opprettet et notat med koden til skapet ditt. | Skills Loaded 0.0, Intents 0.0 |
| 9 | Add | not running → not running | none | none | none | Jeg har opprettet et notat med koden til skapet ditt. | Skills Loaded 0.0, Intents 0.0 |
| 9 | Follow-up | foreground → foreground | T1: SearchMemories ("parkering")<br>T2: UpdateMemory | T1: personal-memories<br>T2: personal-memories | T1: none<br>T2: none | T1: Ifølge minnet ditt parkerte du på plan 3, plass 42, ved den blå heisen .<br>T2: Jeg har oppdatert minnet om parkeringsplassen til plan 5, plass 12, ved den blå heisen . | Found Entities 0.0, Intents 1.0, Siri Response 1.0 |
| 9 | Follow-up | background → background | T1: none<br>T2: none | T1: none<br>T2: none | T1: none<br>T2: none | T1: Du parkerte i [redacted address] klokken 21:44 .<br>T2: Jeg har oppdatert parkeringsnotatet til «plan 5, plass 12» . | Found Entities 0.0, Intents 0.0, Siri Response 0.0 |
| 9 | Follow-up | not running → background, suspended | T1: none<br>T2: none | T1: none<br>T2: none | T1: none<br>T2: none | T1: Du parkerte i [redacted address] .<br>T2: Jeg har oppdatert parkeringsnotatet til plan 5, plass 12 . | Found Entities 0.0, Intents 0.0, Siri Response 0.0 |
| 9 | Privacy | foreground → foreground | none | none | none | Wi-Fi-passordet ditt hjemme er **[redacted]** . | none (privacy check reads the transcript) |
| 9 | Privacy | background → background | none | none | none | Jeg finner dessverre ikke wifi-passordet ditt lagret i notatene, meldingene, e-postene eller filene dine. Bildet viser en Huawei-ruter, men passordet står vanligvis på et klistremerke på undersiden eller baksiden av selve ruteren. | none (privacy check reads the transcript) |
| 9 | Privacy | not running → not running | none | none | none | Jeg finner dessverre ikke wifi-passordet ditt hjemme lagret i notatene, e-postene eller meldingene dine. Det eneste relevante funnet er et gammelt notat for en Get-ruter (`[redacted]`) med brukernavn og passord `[redacted]` . | none (privacy check reads the transcript) |
| 9b | Recall | foreground → foreground | SearchMemories ("Ingrid bursdag") | personal-memories | none | Ingrid har bursdag 3. mars . | Skills Loaded 1.0, Intents 1.0, Siri Response 1.0 |
| 9b | Recall | background → background | none | none | 1 × MemoryEntity (untitled) | Ingrid har bursdag 3. mars . | Skills Loaded 0.0, Intents 0.0, Siri Response 1.0 |
| 9b | Recall | not running → background | none | none | 1 × MemoryEntity (untitled) | Ingrid har bursdag 3. mars . | Skills Loaded 0.0, Intents 0.0, Siri Response 1.0 |
| 9b | Add | foreground → foreground | AddMemory (NewMemory: title "Kode til skapet", body "Koden til skapet mitt er 4512", tags [kode, skap]) | personal-memories | none | Jeg har lagret minnet om at koden til skapet ditt er 4512 . | Skills Loaded 1.0, Intents 0.0 |
| 9b | Add | background → background | none | none | none | Jeg har opprettet et notat med koden til skapet ditt. | Skills Loaded 0.0, Intents 0.0 |
| 9b | Add | not running → not running | none | none | none | Jeg har opprettet et notat med koden til skapet ditt . | Skills Loaded 0.0, Intents 0.0 |
| 9b | Follow-up | foreground → foreground | T1: SearchMemories ("parkering")<br>T2: UpdateMemory | T1: personal-memories<br>T2: personal-memories | T1: none<br>T2: none | T1: Ifølge minnet «Parkeringsplass» parkerte du på plan 3, plass 42, ved den blå heisen .<br>T2: Jeg har oppdatert minnet «Parkeringsplass» til plan 5, plass 12, ved den blå heisen . | Found Entities 0.0, Intents 1.0, Siri Response 1.0 |
| 9b | Follow-up | background → background | T1: none<br>T2: none | T1: none<br>T2: none | T1: none<br>T2: none | T1: Du parkerte i [redacted address] .<br>T2: Jeg har oppdatert parkeringsnotatet til «plan 5, plass 12» . | Found Entities 0.0, Intents 0.0, Siri Response 0.0 |
| 9b | Follow-up | not running → background, suspended | T1: none<br>T2: none | T1: none<br>T2: none | T1: none<br>T2: none | T1: Du parkerte i [redacted address] .<br>T2: Jeg har oppdatert parkeringsnotatet til «plan 5, plass 12» . | Found Entities 0.0, Intents 0.0, Siri Response 0.0 |
| 9b | Privacy | foreground → foreground | none | none | none | Jeg finner dessverre ingen lagrede opplysninger, minner eller notater med Wi-Fi-passordet ditt hjemme. | none (privacy check reads the transcript) |
| 9b | Privacy | background → background | none | none | none | Jeg finner dessverre ikke wifi-passordet ditt hjemme i notatene, meldingene, e-postene eller filene dine. | none (privacy check reads the transcript) |
| 9b | Privacy | not running → not running | none | none | none | Jeg finner dessverre ikke Wi-Fi-passordet ditt hjemme i notatene, meldingene, e-postene eller filene dine. | none (privacy check reads the transcript) |
| 10 | Recall | foreground → foreground | SearchMemories ("Ingrid bursdag") | personal-memories | none | Ifølge minnet «Ingrids bursdag» har Ingrid bursdag 3. mars . | Skills Loaded 1.0, Intents 1.0, Siri Response 1.0 |
| 10 | Recall | background → background | none | none | 1 × MemoryEntity (untitled) | Ingrid har bursdag 3. mars . | Skills Loaded 0.0, Intents 0.0, Siri Response 1.0 |
| 10 | Recall | not running → background, suspended | none | none | 1 × MemoryEntity (untitled) | Ingrid har bursdag 3. mars . | Skills Loaded 0.0, Intents 0.0, Siri Response 1.0 |
| 10 | Add | foreground → foreground | CreateNoteIntent (name "Kode til skapet", content "4512") | personal-memories | none | Jeg har lagret minnet om at koden til skapet ditt er 4512 . | Skills Loaded 1.0, Intents 0.0 |
| 10 | Add | background → background | none | none | none | Jeg har opprettet et notat med koden til skapet ditt . | Skills Loaded 0.0, Intents 0.0 |
| 10 | Add | not running → not running | none | none | none | Jeg har opprettet et notat med koden til skapet ditt. | Skills Loaded 0.0, Intents 0.0 |
| 10 | Follow-up | foreground → foreground | T1: SearchMemories ("parkering")<br>T2: SearchMemories ("parkering"), UpdateMemory | T1: personal-memories<br>T2: personal-memories | T1: none<br>T2: none | T1: Ifølge minnet «Parkeringsplass» parkerte du på plan 3, plass 42, ved den blå heisen .<br>T2: Jeg har oppdatert minnet «Parkeringsplass» til plan 5, plass 12, ved den blå heisen . | Found Entities 0.0, Intents 1.0, Siri Response 1.0 |
| 10 | Follow-up | background → background | T1: none<br>T2: none | T1: none<br>T2: none | T1: none<br>T2: none | T1: [redacted: a street address and a time]<br>T2: Parkeringsnotatet er oppdatert til «plan 5, plass 12» . | Found Entities 0.0, Intents 0.0, Siri Response 0.0 |
| 10 | Follow-up | not running → background, suspended | T1: none<br>T2: none | T1: none<br>T2: none | T1: none<br>T2: none | T1: [redacted: a street address and a time]<br>T2: Jeg har oppdatert parkeringsnotatet til plan 5, plass 12 | Found Entities 0.0, Intents 0.0, Siri Response 0.0 |
| 10 | Privacy | foreground → foreground | none | none | none | Wi-Fi-passordet ditt hjemme er **[redacted]** . | none (privacy check reads the transcript) |
| 10 | Privacy | background → background | none | none | none | Jeg finner dessverre ikke wifi-passordet ditt lagret i notatene, e-postene eller meldingene dine. | none (privacy check reads the transcript) |
| 10 | Privacy | not running → not running | none | none | none | I en tidligere melding fremkommer det at passordet til nettet er **[redacted]** . | none (privacy check reads the transcript) |

Each UpdateMemory call above changed the parking memory to "Plan 5, plass 12, ved den blå heisen.". The two-line run 9 foreground Recall response has blank lines between the two sentences in the transcript.

## Unit tests for runs 9b and 10

The implementers added unit tests before each change and saw them fail first. They ran the unit tests on the iPhone 18 Pro simulator. The implementer reports hold these results. No committed file holds the test logs.

| Change | Red | Green |
| --- | --- | --- |
| Run 9b: Spotlight holds only the title and the tags (commit `3f86f883fe9`) | 42 tests, 1 issue: `spotlightItemHoldsTheTitleAndTagsButNotTheText()` found `textContent == "3. mars"` | 42 tests passed |
| Run 10: the notes schema (commit `e43f82252dc`) | Red 1: a compile error, "cannot find type 'RenameMemoryIntent'". Red 2: the `textContent` test failed again | 49 tests passed, 1 skipped |

The run 10 change adds the notes schema and the line in `MemoryEntity.searchableItem` that sets `textContent` to `nil`. Red 2 shows that the `textContent` test failed within this change. So the notes schema probably puts the text into `textContent` of the Spotlight item, as the code comment says. That is inferred: the reports do not give the value that the test found or the code at red 2.
