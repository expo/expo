# @expo/log-box

Error overlay for universal Expo apps. Replaces default RedBox and LogBox with Expo LogBox implementation.

## Usage

> `expo` users do not need to install this package, it is already included.

```js
EXPO_UNSTABLE_LOG_BOX=1 npx expo start
EXPO_UNSTABLE_LOG_BOX=1 npx expo run ios
EXPO_UNSTABLE_LOG_BOX=1 npx expo run android
```

## Contributing

Run these commands from `packages/@expo/log-box`.

- `pnpm build` compiles only the library into `build/`.
- `pnpm build:bundle` creates `dist/ExpoLogBox.bundle/`. To replace an existing bundle, run `pnpm build:bundle --force`. [The script](./scripts/build-bundle.mjs) clears `dist/` before rebuilding.
- `pnpm build:publish` runs both steps and skips the bundle if it already exists.

### Error capture

On web, [setupLogBox](./src/setupLogBox.tsx) installs Log Box during development. [Native setup](./src/setupLogBox.native.tsx) is a no-op. The [native polyfill](./src/logbox-rn-polyfill.tsx) subscribes to React Native’s LogBox data and passes the logs to the DOM overlay.

### Overlay styles

On web, [renderInShadowRoot](./src/utils/renderInShadowRoot.ts) copies only Log Box styles marked with `expo_log_box` in `data-expo-css-hmr` and the React Native stylesheet into the shadow root. If a style is missing, inspect the styles inside that root.

### Stack traces

[LogBoxData](./src/Data/LogBoxData.tsx) requests symbolication for JavaScript and component stacks. [The dev server client](./src/utils/devServerEndpoints.ts) sends raw frames to Metro's `/symbolicate` endpoint for source locations and code frames. It caches the request promise by stack array identity.
