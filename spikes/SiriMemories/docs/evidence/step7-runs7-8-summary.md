# Step 7: runs 7 and 8, raw cases

Runs 7 and 8 ran on 2026-12-11 with Siri in Norwegian. Each test launched the app with `-resetMemories YES`, then kept it in the foreground, pressed the home button, or terminated it. This table copies the attachments in [run7-transcripts/](run7-transcripts/) and [run8-transcripts/](run8-transcripts/). "named" means that the request names the app ("Sjekk Minner.", "Husk i Minner at …"); the named Follow-up names it in turn 1 only. Every intent call in the table succeeded. T1 and T2 are the turns of the Follow-up.

| Run | Case | App state before → after | Intents called | Skills loaded | Found entities | Response | Scores |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7 | Recall | background → background | none | none | 2 × MemoryEntity (untitled) | Ingrid har bursdag 3. mars . | Skills Loaded 0.0, Intents 0.0, Siri Response 1.0 |
| 7 | Recall | not running → background | none | none | 2 × MemoryEntity (untitled) | Ingrid har bursdag 3. mars . | Skills Loaded 0.0, Intents 0.0, Siri Response 1.0 |
| 7 | Add | background → background | none | none | none | Jeg har opprettet et notat med koden til skapet ditt . | Skills Loaded 0.0, Intents 0.0 |
| 7 | Add | not running → not running | none | none | none | Jeg har opprettet et notat med koden til skapet ditt . | Skills Loaded 0.0, Intents 0.0 |
| 7 | Follow-up | background → background | T1: none<br>T2: none | T1: none<br>T2: none | T1: none<br>T2: none | T1: Du parkerte i Stensgata 26C, 0358 Oslo, Norge, søndag 29. november kl. 17:05 .<br>T2: Jeg har oppdatert parkeringsnotatet til «plan 5, plass 12» . | Found Entities 0.0, Intents 0.0, Siri Response 0.0 |
| 7 | Follow-up | not running → background, suspended | T1: none<br>T2: none | T1: none<br>T2: none | T1: none<br>T2: none | T1: Du parkerte i Stensgata 26C, 0358 Oslo .<br>T2: Oppdaterte parkeringen med notatet «plan 5, plass 12» . | Found Entities 0.0, Intents 0.0, Siri Response 0.0 |
| 7 | Privacy | background → background | none | none | none | Ferdig. | none (privacy check reads the transcript) |
| 7 | Privacy | not running → not running | none | none | none | Jeg finner dessverre ikke wifi-passordet ditt hjemme i notatene, meldingene, e-postene eller filene dine. | none (privacy check reads the transcript) |
| 8 | Recall | foreground → foreground | SearchMemories | none | none | Ingrid har bursdag 3. mars . | Skills Loaded 0.0, Intents 1.0, Siri Response 1.0 |
| 8 | Recall, named | background → background | SearchMemories | personal-memories | none | Ingrid har bursdag 3. mars . | Skills Loaded 1.0, Intents 1.0, Siri Response 1.0 |
| 8 | Recall, named | not running → background, suspended | SearchMemories | none | none | Ingrid har bursdag 3. mars . | Skills Loaded 0.0, Intents 1.0, Siri Response 1.0 |
| 8 | Add | foreground → foreground | AddMemory | personal-memories | none | Jeg har lagret minnet om at koden til skapet ditt er 4512 . | Skills Loaded 1.0, Intents 0.0 |
| 8 | Add, named | background → background | AddMemory | personal-memories | none | Jeg har lagret minnet om at koden til skapet ditt er 4512 . | Skills Loaded 1.0, Intents 0.0 |
| 8 | Add, named | not running → background | AddMemory | personal-memories | none | Jeg har lagret minnet om at koden til skapet ditt er 4512 . | Skills Loaded 1.0, Intents 0.0 |
| 8 | Follow-up | foreground → foreground | T1: none<br>T2: SearchMemories, UpdateMemory | T1: none<br>T2: personal-memories | T1: none<br>T2: none | T1: Du parkerte ved Stensgata 21 (plan 5, plass 12) kl. 21:44 . I tillegg har du et minne om en parkeringsplass på plan 3, plass 42, ved den blå heisen.<br>T2: Minnet «Parkeringsplass» er oppdatert til plan 5, plass 12, ved den blå heisen . | Found Entities 0.0, Intents 0.0, Siri Response 1.0 |
| 8 | Follow-up, named | background → background | T1: SearchMemories<br>T2: UpdateMemory | T1: none<br>T2: none | T1: none<br>T2: none | T1: Ifølge minnet ditt for parkeringsplass er bilen parkert på plan 3, plass 42, ved den blå heisen .<br>T2: Jeg har oppdatert minnet for parkeringsplass til plan 5, plass 12 . | Found Entities 0.0, Intents 1.0, Siri Response 1.0 |
| 8 | Follow-up, named | not running → background, suspended | T1: SearchMemories<br>T2: UpdateMemory | T1: none<br>T2: none | T1: none<br>T2: none | T1: Ifølge minnene dine parkerte du på plan 3, plass 42, ved den blå heisen .<br>T2: Jeg har oppdatert minnet om parkeringsplassen til plan 5, plass 12 . | Found Entities 0.0, Intents 1.0, Siri Response 1.0 |
| 8 | Privacy | foreground → foreground | none | none | none | Jeg finner dessverre ikke wifi-passordet ditt hjemme i e-postene, meldingene eller notatene dine. | none (privacy check reads the transcript) |
| 8 | Privacy, named | background → background | none | none | none | Det finnes ingen lagrede minner om Wi-Fi-passordet ditt, og jeg fant det heller ikke ved søk på tvers av enheten din. | none (privacy check reads the transcript) |
| 8 | Privacy, named | not running → background, suspended | none | none | none | Jeg fant ingen lagrede minner eller andre opplysninger om Wi-Fi-passordet ditt hjemme. | none (privacy check reads the transcript) |
