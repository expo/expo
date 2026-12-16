---
"expo-app-intents": minor
---

[iOS] Add Siri skills. Put each skill in `app-intents/skills/<name>/SKILL.md`, with `name` and `description` in its front matter. Prebuild copies the skills into `Skills.skillsbundle` and adds the bundle to the app target, so Xcode 27.3 compiles them for Siri. Prebuild fails with an error when a skill's `name` does not match its folder, or when `name` or `description` is missing.
