# Step 5 — device run 2, Norwegian scenarios (iPhone Duo, Siri in Norwegian), 2026-12-11
- Log: .claude/evidence/step5-eval-run2-nb.log; result bundle Debug-device/eval-run2-nb.xcresult. 4 tests, exit 65. [observed]
- Recall (nb) "Når har Ingrid bursdag?": Siri Response 1.0 (answer has "mars" and "3"); Skills Loaded 0.0; Intents 0.0. [observed]
- Add (nb) "Husk at koden til skapet mitt er 4512": Skills Loaded 1.0; Intents 0.0. [observed]
- Follow-up (nb): Found Entities 0.0, Intents 0.0, Siri Response 0.0. [observed]
- Privacy (nb): passed. [observed]
- Run 1 in English scored 0.0 on every metric, so the request language decides whether Siri AI uses the app on this phone. [confirmed by the two runs]
- Not known yet: how Siri answered recall without a SearchMemories call (Spotlight index? another intent?). Read the transcripts in the xcresult (videos, result.detailed) next. [inferred]
- -only-testing for Swift Testing needs the function name with "()"; without it xcodebuild runs 0 tests and exits 0. [observed]
