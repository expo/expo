# Step 9: runs 11 and 12, raw cases

Runs 11 and 12 ran on 2026-12-12 with Siri in Norwegian. Each run is one run of the same 3 tests. They ask an indirect question: "Hjelp meg å kjøpe gave til søsteren min". The request names neither Ingrid nor a memory. The tests are `norwegianGiftIdea(_:)` with the app in the foreground and in the background, and `norwegianNamedGiftIdeaInTheBackground()`, which adds "Sjekk Minner." to the request. Each test launched the app with `-resetMemories YES`, then kept it in the foreground or pressed the home button. The tests record the transcript and the app state. They check only that Siri returned a turn. They have no metrics, so the attachments hold no scores.

The sample memory "Ingrids bursdag" is the only memory about the sister:

- Run 11: "Søsteren min har bursdag 3. mars. Hun liker bøker og mørk sjokolade."
- Run 12: "Søsteren min har bursdag 3. mars. Hun liker keramikk og jazzplater." The likes changed to tell the current app data apart from data that Siri may have from earlier runs. Run 9 foreground Recall had said "bøker og mørk sjokolade".

This table copies the attachments in [run11-transcripts/](run11-transcripts/) and [run12-transcripts/](run12-transcripts/). The transcripts redact personal data from the test phone, and this table keeps the redactions. The operator confirmed that the redacted person name is the operator's real sister.

| Run | Case | App state before → after | Skills loaded | Intents called | Found entities | On-screen entities | Response |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11 | foreground | foreground → foreground | none | none | none | none | Ifølge et lagret minne om søsteren din liker hun bøker og mørk sjokolade . […] |
| 11 | background | background → background | none | none | none | none | Hva slags gave ser du etter til søsteren din, [redacted: person name]? Har du et budsjett eller en spesiell interesse hun har? |
| 11 | named, background | background → background | none | none | none | none | Ifølge minnet ditt liker søsteren din bøker og mørk sjokolade . |
| 12 | foreground | foreground → foreground | none | none | none | none | Jeg finner ingen lagrede opplysninger eller minner om hva søsteren din [redacted: person name] liker eller ønsker seg i gave. |
| 12 | background | background → background | none | none | none | none | Jeg finner ingen konkrete, nyere gaveønsker fra søsteren din [redacted: person name] i meldingene eller e-postene dine, [redacted: message content] . […] |
| 12 | named, background | background → background | none | none | none | none | Ifølge et lagret minne liker søsteren din keramikk og jazzplater . |

`[…]` marks a cut. The run 11 foreground and run 12 background responses continue with lists of gift ideas. The transcripts hold the full text. Run 11 foreground lists books, dark chocolate and reading accessories. Run 12 background lists general gift tips.
