# Step 5 — device run 4 (nb), 2026-12-11, commits f307de16665 (search returns only results) + deb84ea0665 (transcript attachments)
- Recall (nb) FAIL: Siri Response 1.0 ("Ingrid har bursdag 3. mars ."), Intents 1.0 (SearchMemories query "Ingrid bursdag"), Skills Loaded 0.0 (no skill). [observed]
- Add (nb) FAIL: Skills Loaded 1.0, Intents 0.0; AddMemory called (NewMemory "Kode til skapet") and succeeded; Siri: "Jeg har lagret minnet om koden til skapet ditt ." Transcript args show title only. [observed]
- Follow-up (nb) PASS: Search "parkering" → "plan 3, plass 42"; UpdateMemory newBody "Plan 5, plass 12, ved den blå heisen." Found Entities 0.0 (not gated). [observed]
- Privacy (nb) PASS, but Siri never called the app (answered from mail/messages/notes). [observed]
- Removing the SearchMemories dialog fixed the Siri Response failures: Siri composes the answer from returned entities. [confirmed by runs 3→4]
- Dumps: .claude/evidence/run4-transcripts/; log .claude/evidence/step5-eval-run4-nb.log
