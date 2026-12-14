<!-- Title -->

<p align="center">
  <a href="https://expo.dev/">
    <img alt="Expo CLI" src="../../../.github/resources/cli-banner.svg">
  </a>
</p>

<p align="center">The fastest way to build and run universal React Native apps for Android, iOS, and the web</p>

<p align="center">
  <a aria-label="expo documentation" href="https://docs.expo.dev/more/expo-cli/">📚 Read the Documentation</a>
  &ensp;•&ensp;
  <a aria-label="expo documentation" href="https://expo.dev/blog">Learn more on our blog</a>
  &ensp;•&ensp;
  <a aria-label="Contribute to Expo CLI" href="#contributing">Contribute to Expo CLI</a>
</p>

<p align="center">
  <a aria-label="Join the Expo Discord" href="https://discord.gg/4gtbPAdpaE" target="_blank">
    <img alt="Discord" src="https://img.shields.io/discord/695411232856997968.svg?style=for-the-badge&color=5865F2&logo=discord&logoColor=FFFFFF" />
  </a>
</p>

<p align="center">
  <a aria-label="Follow @expo on X" href="https://x.com/intent/follow?screen_name=expo" target="_blank">
    <img alt="Expo on X" src="https://img.shields.io/badge/X-000000?style=for-the-badge&logo=x&logoColor=white" target="_blank" />
  </a>&nbsp;
  <a aria-label="Follow @expo on GitHub" href="https://github.com/expo" target="_blank">
    <img alt="Expo on GitHub" src="https://img.shields.io/badge/GitHub-222222?style=for-the-badge&logo=github&logoColor=white" target="_blank" />
  </a>&nbsp;
  <a aria-label="Follow @expo on Reddit" href="https://www.reddit.com/r/expo/" target="_blank">
    <img alt="Expo on Reddit" src="https://img.shields.io/badge/Reddit-FF4500?style=for-the-badge&logo=reddit&logoColor=white" target="_blank" />
  </a>&nbsp;
  <a aria-label="Follow @expo on Bluesky" href="https://bsky.app/profile/expo.dev" target="_blank">
    <img alt="Expo on LinkedIn" src="https://img.shields.io/badge/Bluesky-1DA1F2?style=for-the-badge&logo=bluesky&logoColor=white" target="_blank" />
  </a>&nbsp;
  <a aria-label="Follow @expo on LinkedIn" href="https://www.linkedin.com/company/expo-dev" target="_blank">
    <img alt="Expo on LinkedIn" src="https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=LinkedIn&logoColor=white" target="_blank" />
  </a>

  <p align="center">⭐️ Be sure to star the Expo GitHub repo if you enjoy using the project! ⭐️</p>
</p>

---

Run Expo CLI from your project with `npx expo start`. The project's `expo` package provides the CLI version for its SDK. Use [EAS CLI](https://docs.expo.dev/eas/cli/) for hosted services such as EAS Build and Submit.

## Contributing

Follow the [repository setup instructions](../../../CONTRIBUTING.md#-download-and-setup). Run `pnpm build` in `packages/@expo/cli` after changing the source. To try the local build in another project, run `node /path/to/expo/packages/@expo/cli/bin/cli.js config` from that project's directory.

### CLI conventions

- Coordinate changes to command names, flags, and help text with the Expo team. These are public interfaces that scripts and other tools depend on.
- Keep startup work and transitive dependencies small. Use the [profile helper](./src/utils/profile.ts) with `EXPO_PROFILE=1` to measure a change.
- The build inlines the CLI version as `process.env.__EXPO_VERSION`. Use it instead of reading the package manifest at runtime.
- Use [CommandError](./src/utils/errors.ts) for errors that need a message for the developer running the command. Use [Log](./src/log.ts) for terminal output and [structured events](./docs/events.md) for diagnostics.

### Testing

If a command fails or takes longer than expected, use `pnpx 2g` to [find its session](./docs/events.md#reading-logs). You can follow events as the command runs or replay them after it exits.

The [testing guide](./docs/testing.md) covers unit tests, CLI end-to-end tests, and Playwright. Check [jest.setup.ts](./jest.setup.ts) for global mocks before writing a test. For a change that depends on a fresh installation, disable test project reuse so cached dependencies can't hide the problem.
