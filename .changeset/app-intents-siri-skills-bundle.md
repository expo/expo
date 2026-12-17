---
"expo-app-intents": minor
---

[iOS] Add Siri skills. Put each skill in `<directory>-skills/<name>/SKILL.md` (by default `app-intents-skills`), next to the intents directory, with `name` and `description` in its front matter. Prebuild adds the skills to the app as `Skills.skillsbundle`, which Xcode 27.3 compiles for Siri, and fails with an error when a skill is invalid.
