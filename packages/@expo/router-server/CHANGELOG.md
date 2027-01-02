# Changelog

## 59.0.5

No changes in this release.

## 59.0.4

No changes in this release.

## 59.0.3

No changes in this release.

## 59.0.2

No changes in this release.

## 59.0.1

### Patch Changes

- Fix `partialRouteTypes` so enabling it generates types for paths that omit individual route groups. The type generator no longer reads the undocumented `partialTypedGroups` option. Use `partialRouteTypes` instead. ([#55322](https://github.com/expo/expo/pull/55322) by [@jakub-agent](https://github.com/jakub-agent))
- Preserve partial route types when route files change during `expo start`. ([#55323](https://github.com/expo/expo/pull/55323) by [@jakub-agent](https://github.com/jakub-agent))

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Scope React Server Functions to exports registered as `"use server"` and record them in the action manifest. Calls to other exports are rejected and filtered. ([#54754](https://github.com/expo/expo/pull/54754) by [@kitten](https://github.com/kitten))
- Fix the React warning `Invalid DOM property hreflang` for language alternates returned from `generateMetadata()`. ([#53020](https://github.com/expo/expo/pull/53020) by [@hassankhan](https://github.com/hassankhan))
- Wait for Suspense content to fully render before sending server-rendered HTML to known crawlers and link preview bots. ([#52311](https://github.com/expo/expo/pull/52311) by [@hassankhan](https://github.com/hassankhan))
- Move CSRF and flag checks ahead of body decoding for RSC renderer. ([#54756](https://github.com/expo/expo/pull/54756) by [@kitten](https://github.com/kitten))
- Use `.cjs` filenames for CommonJS server output in projects with `"type": "module"`. ([#54051](https://github.com/expo/expo/pull/54051) by [@kitten](https://github.com/kitten))
- [Internal] Record `reactServerExportNames` serializer metadata and pass this on to `resolveClientEntry` for RSC rendering. ([#54754](https://github.com/expo/expo/pull/54754) by [@kitten](https://github.com/kitten))
- [Internal] Add a `resolveModuleExports` option to the React Server Components renderer to filter the module exports that `__webpack_require__` returns. ([#54753](https://github.com/expo/expo/pull/54753) by [@kitten](https://github.com/kitten))
- `useLoaderData()` now returns loader data for URLs with percent-encoded or reserved characters. ([#55115](https://github.com/expo/expo/pull/55115) by [@hassankhan](https://github.com/hassankhan))
- Use the Expo Router `origin` option to allow form submissions when the server runs behind a proxy. ([#53115](https://github.com/expo/expo/pull/53115) by [@kitten](https://github.com/kitten))
- [Internal] Remove the unused `getStaticContent()` renderer. ([#53002](https://github.com/expo/expo/pull/53002) by [@hassankhan](https://github.com/hassankhan))
- Ignore file watch events outside the app directory when generating typed routes on Windows. ([#52518](https://github.com/expo/expo/pull/52518) by [@tedy69](https://github.com/tedy69))
- Fix hydration mismatch errors caused by inconsistent client and server loader keys. ([#52310](https://github.com/expo/expo/pull/52310) by [@hassankhan](https://github.com/hassankhan))
- [Internal] Use Web standard body decoding for RSC and enforce a 1 MiB body limit. ([#54758](https://github.com/expo/expo/pull/54758) by [@kitten](https://github.com/kitten))
- Scope React Server Function middleware in the dev-server to React Server `"use server"` target functions or files. Other RSC requests are now rejected. ([#54753](https://github.com/expo/expo/pull/54753) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#54765](https://github.com/expo/expo/pull/54765), [#54499](https://github.com/expo/expo/pull/54499), [#54184](https://github.com/expo/expo/pull/54184), [#53077](https://github.com/expo/expo/pull/53077), [#52776](https://github.com/expo/expo/pull/52776), [#53115](https://github.com/expo/expo/pull/53115), [#54715](https://github.com/expo/expo/pull/54715), [#54753](https://github.com/expo/expo/pull/54753), [#53002](https://github.com/expo/expo/pull/53002), [#55229](https://github.com/expo/expo/pull/55229), [#53734](https://github.com/expo/expo/pull/53734), [#53103](https://github.com/expo/expo/pull/53103))
  - expo-font@59.0.0
  - expo-server@59.0.0
  - @expo/metro-runtime@59.0.0
  - expo-constants@59.0.0

## 58.0.17

### Patch Changes

- [Internal] The renderer no longer rebuilds the route tree to resolve the page's `pathname` and `params`. ([#51961](https://github.com/expo/expo/pull/51961) by [@hassankhan](https://github.com/hassankhan))

## 58.0.16

No changes in this release.

## 58.0.15

No changes in this release.

## 58.0.14

### Patch Changes

- Reduced the size of the generated `Href` type so large apps no longer fail with TS2590 (`Expression produces a union type that is too complex to represent`). ([#51598](https://github.com/expo/expo/pull/51598) by [@Ubax](https://github.com/Ubax))

## 58.0.13

No changes in this release.

## 58.0.12

### Patch Changes

- Pass the current `pathname` and `params` props to the `+html` component. ([#51255](https://github.com/expo/expo/pull/51255) by [@Ubax](https://github.com/Ubax))
- Use the streaming renderer for SSG output. ([#46526](https://github.com/expo/expo/pull/46526) by [@hassankhan](https://github.com/hassankhan))

## 58.0.11

No changes in this release.

## 58.0.10

No changes in this release.

## 58.0.9

No changes in this release.

## 58.0.8

### Patch Changes

- Keep large, completed Suspense content visible without JavaScript during streaming SSR. ([#49878](https://github.com/expo/expo/pull/49878) by [@kev-flex](https://github.com/kev-flex))

## 58.0.7

### Patch Changes

- Preserve bundled, external, and inline stylesheet order across static and server rendering. ([#50016](https://github.com/expo/expo/pull/50016) by [@hassankhan](https://github.com/hassankhan))

## 58.0.6

No changes in this release.

## 58.0.5

No changes in this release.

## 58.0.4

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))

## 58.0.3 — 2026-09-21

### 💡 Others

- [Internal] Use a relative import in `node/render.js` instead of a self-reference. ([#50238](https://github.com/expo/expo/pull/50238) by [@robhogan](https://github.com/robhogan))

## 58.0.2 — 2026-09-15

### 🎉 New features

- Enable server middleware by default ([#49000](https://github.com/expo/expo/pull/49000) by [@hassankhan](https://github.com/hassankhan))

## 58.0.1 — 2026-09-14

### 🐛 Bug fixes

- Fix JavaScript chunk execution order during streaming server rendering ([#50077](https://github.com/expo/expo/pull/50077) by [@hassankhan](https://github.com/hassankhan))

## 58.0.0 — 2026-09-10

### 🎉 New features

- Compile `pageHeaders` rules into the routes manifest ([#47429](https://github.com/expo/expo/pull/47429) by [@hassankhan](https://github.com/hassankhan))

### 💡 Others

- [Internal] Inject CSS and JavaScript bundle tags within `getStaticContent()`. ([#47006](https://github.com/expo/expo/pull/47006) by [@hassankhan](https://github.com/hassankhan))

## 57.0.4 - 2026-07-22

_This version does not introduce any user-facing changes._

## 57.0.3 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.2 - 2026-07-07

_This version does not introduce any user-facing changes._

## 57.0.1 - 2026-06-30

_This version does not introduce any user-facing changes._

## 57.0.0 - 2026-06-25

### 🐛 Bug fixes

- Wrap `getStaticContent` and `getStreamingContent` in `expo-font`'s per-render `withServerContext` scope so concurrent server renders cannot share font registry state. ([#46669](https://github.com/expo/expo/pull/46669) by [@hassankhan](https://github.com/hassankhan))
- Render external CSS imports as `<link rel="stylesheet">` nodes when using the streaming renderer ([#46984](https://github.com/expo/expo/pull/46984) by [@hassankhan](https://github.com/hassankhan))

### 💡 Others

- [Internal] Unify favicon injection between SPA, SSG and SSR pipelines ([#46586](https://github.com/expo/expo/pull/46586) by [@hassankhan](https://github.com/hassankhan))

## 56.0.14 - 2026-06-10

_This version does not introduce any user-facing changes._

## 56.0.13 - 2026-06-05

### 🐛 Bug fixes

- Use favicon from app config when SSR is enabled ([#46570](https://github.com/expo/expo/pull/46570) by [@hassankhan](https://github.com/hassankhan))

## 56.0.12 — 2026-05-26

_This version does not introduce any user-facing changes._

## 56.0.11 — 2026-05-21

_This version does not introduce any user-facing changes._

## 56.0.10 — 2026-05-20

### 🐛 Bug fixes

- Add missing HTML attribute escaping for inserted asset URLs ([#45848](https://github.com/expo/expo/pull/45848) by [@kitten](https://github.com/kitten))

## 56.0.9 — 2026-05-19

### 🐛 Bug fixes

- Reject RSC server-action invocations that aren't HTTP POST ([#45905](https://github.com/expo/expo/pull/45905) by [@kitten](https://github.com/kitten))
- Enforce `Sec-Fetch-Site` or `expo-platform` header values ([#45905](https://github.com/expo/expo/pull/45905) by [@kitten](https://github.com/kitten))
- Fix RSC falling through on lookup causing unexpected errors ([#45895](https://github.com/expo/expo/pull/45895) by [@kitten](https://github.com/kitten))

### 💡 Others

- [Internal] Align RSC server routing with expo-server/expo-router's canonical matchers ([#45900](https://github.com/expo/expo/pull/45900) by [@kitten](https://github.com/kitten))
- Enforce that RSC `skip` parameter cannot skip layouts anymore ([#45900](https://github.com/expo/expo/pull/45900) by [@kitten](https://github.com/kitten))
- [Internal] Remove RSC render context and remove render store global ([#45908](https://github.com/expo/expo/pull/45908) by [@kitten](https://github.com/kitten))

## 56.0.8 — 2026-05-13

_This version does not introduce any user-facing changes._

## 56.0.7 — 2026-05-13

### 💡 Others

- Bump to `react-server-dom-webpack@~19.0.6` ([#45645](https://github.com/expo/expo/pull/45645) by [@kitten](https://github.com/kitten))

## 56.0.6 — 2026-05-12

_This version does not introduce any user-facing changes._

## 56.0.5 — 2026-05-08

_This version does not introduce any user-facing changes._

## 56.0.4 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.3 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.2 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.1 — 2026-05-05

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

### 🎉 New features

- Use stream rendering in SSR ([#43963](https://github.com/expo/expo/pull/43963) by [@hassankhan](https://github.com/hassankhan))
- Add support for metadata in streaming SSR ([#44731](https://github.com/expo/expo/pull/44731) by [@hassankhan](https://github.com/hassankhan))
- Support streaming SSR in development ([#45362](https://github.com/expo/expo/pull/45362) by [@hassankhan](https://github.com/hassankhan))

### 💡 Others

- Replace `TransformStream`-based HTML injection with `ServerDocumentContext` for SSR metadata and assets ([#44827](https://github.com/expo/expo/pull/44827) by [@hassankhan](https://github.com/hassankhan))

## 55.0.16 - 2026-05-05

_This version does not introduce any user-facing changes._

## 55.0.15 - 2026-04-21

_This version does not introduce any user-facing changes._

## 55.0.14 - 2026-04-09

_This version does not introduce any user-facing changes._

## 55.0.13 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.12 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.11 - 2026-03-18

_This version does not introduce any user-facing changes._

## 55.0.10 - 2026-03-11

### 💡 Others

- Handle empty routes manifest gracefully ([#43606](https://github.com/expo/expo/pull/43606) by [@kitten](https://github.com/kitten))

## 55.0.9 - 2026-02-26

_This version does not introduce any user-facing changes._

## 55.0.8 — 2026-02-25

_This version does not introduce any user-facing changes._

## 55.0.7 — 2026-02-20

_This version does not introduce any user-facing changes._

## 55.0.6 — 2026-02-16

### 🐛 Bug fixes

- Key loader data by `contextKey` instead of URL pathname ([#43017](https://github.com/expo/expo/pull/43017) by [@hassankhan]

## 55.0.5 — 2026-02-03

### 💡 Others

- Open up `expo-font` dependency range in `@expo/router-server` ([#42808](https://github.com/expo/expo/pull/42808) by [@kitten](https://github.com/kitten))

## 55.0.4 — 2026-02-03

### 🐛 Bug fixes

- Mark `expo-router` as optional peer to prevent auto-installation ([#42728](https://github.com/expo/expo/pull/42728) by [@kitten](https://github.com/kitten))

### 💡 Others

- Deprecate undocumented `expo-router/rsc/headers` RSC API in favor of `expo-server`'s `requestHeaders` runtime API ([#42678](https://github.com/expo/expo/pull/42678) by [@hassankhan](https://github.com/hassankhan))

## 55.0.3 — 2026-01-27

_This version does not introduce any user-facing changes._

## 55.0.2 — 2026-01-23

_This version does not introduce any user-facing changes._

## 55.0.1 — 2026-01-22

### 🐛 Bug fixes

- Treat both `null` and `undefined` loader responses as `null` ([#42419](https://github.com/expo/expo/pull/42419) by [@hassankhan](https://github.com/hassankhan))

## 55.0.0 — 2026-01-21

### 🎉 New features

- Add support for server data loaders in static export mode ([#40130](https://github.com/expo/expo/pull/40130) by [@hassankhan](https://github.com/hassankhan))
- Improve SSR support ([#41477](https://github.com/expo/expo/pull/41477) by [@hassankhan](https://github.com/hassankhan))

### 🐛 Bug fixes

- resolve "Illegal invocation" errors in `workerd` runtime ([#41502](https://github.com/expo/expo/pull/41502) by [@hassankhan](https://github.com/hassankhan))
- Preserve search params for loader data fetches ([#42227](https://github.com/expo/expo/pull/42227) by [@hassankhan](https://github.com/hassankhan))
- Handle `undefined` loader return values in server rendering ([#42367](https://github.com/expo/expo/pull/42367) by [@hassankhan](https://github.com/hassankhan))

### 💡 Others

- Migrate static rendering logic from `expo-router` to `@expo/router-server` ([#39374](https://github.com/expo/expo/pull/39374) by [@hassankhan](https://github.com/hassankhan))
- Migrate RSC logic from `expo-router` to `@expo/router-server` ([#40484](https://github.com/expo/expo/pull/40484) by [@hassankhan](https://github.com/hassankhan))
- Migrate UI code back to `expo-router` ([#40510](https://github.com/expo/expo/pull/40510) by [@hassankhan](https://github.com/hassankhan))
- Expose internal API for use in `@expo/router-server` ([#40545](https://github.com/expo/expo/pull/40545) by [@hassankhan](https://github.com/hassankhan))
- Migrate typed routes logic from `expo-router` to `@expo/router-server` ([#40576](https://github.com/expo/expo/pull/40576) by [@hassankhan](https://github.com/hassankhan))
- Deduplicate shared types across `@expo/cli`, `@expo/router-server`, `expo-server` ([#40614](https://github.com/expo/expo/pull/40614) by [@hassankhan](https://github.com/hassankhan))
- Use object instead of tuple for `FlatNode` representation ([#40613](https://github.com/expo/expo/pull/40613) by [@hassankhan](https://github.com/hassankhan))
- Bump and tighten `react-server-dom-webpack` peer range ([#41379](https://github.com/expo/expo/pull/41379) by [@kitten](https://github.com/kitten))
- Unify nullish value handling for data loaders ([#42070](https://github.com/expo/expo/pull/42070) by [@hassankhan](https://github.com/hassankhan))
