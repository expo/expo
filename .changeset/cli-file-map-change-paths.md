---
'@expo/cli': patch
---

Fix dev server file watchers that never matched file-map change paths, so editing a `.env` file reloads the CLI's environment variables, adding only a `tsconfig.json` starts TypeScript setup, adding a `+api` route without server output warns, and typed routes regenerate when the CLI runs outside the project root.
