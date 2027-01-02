# Get started with Expo

These instructions are for AI agents. The person who gave you this file wants your help to build an app with Expo. Do the steps in order, and skip a step that is already done.

Expo is an open source React Native framework for Android, iOS, and web apps. Expo Services build, submit, and update apps in the cloud. They also work with React Native projects that do not use the Expo framework.

## Rules

- Ask the person before you install a tool, sign in, or change files outside the project.
- Do not answer Expo questions from memory. Expo changes in every SDK release, so read the docs first.
- Never ask for a password or an access token in the chat. The person signs in themselves.

## 1. Install Expo Skills

Expo Skills teach you how to build, deploy, and debug Expo apps. Use the command for your agent:

| Agent        | Command                                              |
| ------------ | ---------------------------------------------------- |
| Claude Code  | `claude plugin install expo@claude-plugins-official` |
| Codex        | `codex plugin add expo2@openai-curated-remote`       |
| Other agents | `npx skills add expo/skills`                         |

For Cursor, Devin, and Grok Build, see the plugin steps in [AI agents and Expo](https://docs.expo.dev/agents.md).

Then load the `expo-overview` skill. It selects the correct skill for each task. If the new skills are not available in this session, tell the person that a new session loads them. Until then, use the docs links in this file.

## 2. Find or create the project

Look for `expo` in the dependencies of `package.json`.

- **Expo project:** use it. Do not create a new one.
- **Other existing project:** do not change its structure. Ask the person if they want to add Expo to it or create a new app.
- **No project:** ask what the app is for and what to name it. Then create it:

```sh
npx create-expo-app@latest my-app
```

Read `AGENTS.md` in the project root, if it exists, before you write code.

## 3. Run the app

From the project directory, start the development server:

```sh
npx expo start
```

Tell the person how to open the app:

- **Phone:** install Expo Go and scan the QR code from the terminal. On an iPhone or iPad, Expo Go and Expo CLI must use the same Expo account. The person can sign in with `npx expo login`.
- **Android Emulator or iOS Simulator:** press `a` or `i` in the terminal.

If the app does not open, read [Set up your environment](https://docs.expo.dev/get-started/set-up-your-environment.md).

## 4. Connect Expo Services

Do this step when the person wants to build, submit, or update the app. They need an Expo account.

```sh
npx eas-cli@latest login
```

Then read [Expo Services](https://docs.expo.dev/eas.md).

## 5. Report and continue

Tell the person what you installed, where the project is, and how to run it. Then ask what they want to build first.

## Read more

- [Documentation index](https://docs.expo.dev/llms.txt): every docs page. Add `.md` to a docs URL to get the page as Markdown.
- [Expo Skills](https://docs.expo.dev/skills.md): the list of skills and the install steps for each agent.
- [Expo MCP Server](https://docs.expo.dev/mcp.md): live access to the docs and Expo Services.
