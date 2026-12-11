# Step 2 — Siri layer (opus-implementer, max)
- Commit a6f5856e66c. Red: "Test run with 39 tests in 4 suites failed … with 41 issues" (25 new tests fail on stubs). Green: clean test, 39 tests passed, 0 warnings. [observed]
- Metadata: 4 intents with systemProtocols ToolIntent, supportedModes background; MemoryEntity Indexed+SnippetRepresentable; body authenticationPolicy 1; updatedAt isDiscoverable False; NewMemory GenerableEntity transient; autoShortcuts []. [observed]
- Skills bundle from project.yml via options.fileTypes.skillsbundle {file: true, buildPhase: resources}; build runs ProcessSkillsBundle → Metadata.appintents/Skills.skillsc; name≠folder gives exit 1. [observed]
- Deviations accepted: supportedModes .background (openAppWhenRun deprecated since iOS 26); ranked bestMatches for Siri; injectable store.
- Review PASS (fresh reviewer). Carried to step 3: memory(id:) unfiltered, empty newBody accepted, no indexer observer test, UI test target + team needed, store reset for repeat evaluations, card shows protected body (check on device).
