# Step 3 — SiriEvaluations target (opus-implementer, high)
- Commits 4f12d39bb90 (fixes: blank newBody rejected, -resetMemories YES, reindex test, memory(id:) removed), bc64af0bd8e (SiriMemoriesEvaluations UI test target), plus orchestrator fix commit.
- Red: 41 tests, 5 issues (updateRefusesEmptyText x2, reset seeding). Green: 41 tests in 4 suites passed. Reviewer reproduced red in a scratch copy. [observed]
- Device build-for-testing signs with team 7X29G4MCL4 (wildcard team profile); simulator build needs `#if canImport(SiriEvaluations)`. [observed]
- FINDING: Xcode 27.3 iPhoneSimulator.platform has no SiriEvaluations.framework (has Evaluations, AppIntentsTesting); unguarded import fails with "Unable to resolve module dependency: 'SiriEvaluations'". [confirmed]
- FINDING: an intent parameter expectation accepts only ResolvableIntentValueExpectation; `entity.expect(title:)` there is a compile error, so the follow-up checks the parking memory with Finds in turn 1. [observed]
- API shape: SiriScenario{UserTurn{Calls/Finds/OnScreen/SiriResponse/Loads}} expectation:{...}; IntentDefinitions(bundleIdentifier:); Evaluation protocol + SiriExpectationEvaluator + computeSiriMetrics; SiriService.run(scenario:).siriTranscript.
- Review PASS (fresh reviewer); fixed: privacy test positive control + normalized secret match; follow-up parking check via Finds.
