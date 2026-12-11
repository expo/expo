# Step 4 — simulator and Xcode tools (orchestrator)
- SiriEvaluations: not in iPhoneSimulator.platform of Xcode 27.3 RC; the evaluation target compiles on the simulator only behind `#if canImport(SiriEvaluations)`. [confirmed]
- Siri Integration Advisor = Xcode Intelligence chat skill (IDEIntelligenceChat.framework/Resources/siri-app-integration.idechatprompttemplate + ref files; also siri-evaluations.idechatprompttemplate). Its findings come from the CLI `xcrun sirimetadataanalyzer <App.app|Metadata.appintents>` (Xcode toolchain), options --format text|json|diagnostics|preview, --language, --config; exit 0/2/1. [observed]
- Analyzer run 1: "4 intents (4 tools), 2 entities", 5× SMA203 (MemoryEntity property has no description). After adding descriptions (commit 7e07343fc0f): "No findings", exit 0. JSON in step4-analyzer-after.json. [observed]
- Unit tests after the change: 41 passed (+1 placeholder suite). [observed]
- App installs and launches on the iOS 27.3 simulator. Siri and Spotlight could not be driven with the T3 device tool (no Siri button on simulators; home/Spotlight pan returned to the app); left for the operator. [observed]
