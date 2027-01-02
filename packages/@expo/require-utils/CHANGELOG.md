# Changelog

## 59.0.1

### Patch Changes

- Include the Node.js worker `threadId` in temporary source map filenames so concurrent worker threads do not overwrite each other's source maps. ([#56069](https://github.com/expo/expo/pull/56069) by [@ide](https://github.com/ide))

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Fix server stack traces in development pointing at the wrong source file on Node 24.22 and later. Server bundle source maps are now read before their temporary files are removed, and loader bundles are marked in their bundle URL so Metro symbolicates them against the right bundle. ([#52102](https://github.com/expo/expo/pull/52102) by [@brentvatne](https://github.com/brentvatne))
- Support the TypeScript 7.1 `typescript/sync` entrypoint alongside the previous `typescript/unstable/sync` ([#52831](https://github.com/expo/expo/pull/52831) by [@kitten](https://github.com/kitten))

## 58.0.4

### Patch Changes

- Fix missing `followSymlinks` case for direct-file Node candidate resolution, which would previously ignore a `followSymlinks: true` option. ([#51535](https://github.com/expo/expo/pull/51535) by [@kitten](https://github.com/kitten))

## 58.0.3

### Patch Changes

- Support TypeScript 7.1 for transpiling TS modules. ([#51076](https://github.com/expo/expo/pull/51076) by [@kitten](https://github.com/kitten))
- Export `nativeResolveFrom`, which resolves a module with Node's own resolution, including `package.json:exports`, and returns `null` when Node can't resolve it. ([#51080](https://github.com/expo/expo/pull/51080) by [@huntie](https://github.com/huntie))
- Fix `expo start` exiting on Node before v22.14.0 when an API route calls `console.log`. Stack frames whose source map fails to load are printed without source mapping instead of throwing. ([#51089](https://github.com/expo/expo/pull/51089) by [@robhogan](https://github.com/robhogan))
- Switch TypeScript 7.0 fallback transpilation (stripTypeScriptTypes) to `importInterop: 'babel'` ([#51076](https://github.com/expo/expo/pull/51076) by [@kitten](https://github.com/kitten))

## 58.0.2

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))

## 58.0.1 — 2026-09-16

_This version does not introduce any user-facing changes._

## 58.0.0 — 2026-09-10

### 💡 Others

- Support Node 26's `stripTypeScriptTypes` and call without transform-mode, to fix the fallback when TypeScript isn't installed ([#48826](https://github.com/expo/expo/pull/48826) by [@kkkhs](https://github.com/kkkhs))

## 57.0.4 - 2026-07-22

### 💡 Others

- Engage Node.js `stripTypeScriptTypes` fallback when `typescript@^7.0.0` is installed ([#47759](https://github.com/expo/expo/pull/47759) by [@kitten](https://github.com/kitten))

## 57.0.3 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.1 - 2026-07-03

### 🐛 Bug fixes

- Automatically switch to ESM mode when evaluated module contains non-qualifying module syntax, like `import.meta` or top-level await ([#47441](https://github.com/expo/expo/pull/47441) by [@kitten](https://github.com/kitten))

### 💡 Others

- Annotate more top-level errors when evaluating modules ([#47441](https://github.com/expo/expo/pull/47441) by [@kitten](https://github.com/kitten))

## 57.0.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 56.1.3 — 2026-05-23

_This version does not introduce any user-facing changes._

## 56.1.2 — 2026-05-20

### 🎉 New features

- Add special case for file specifiers, like relative and absolute paths, to `resolveFrom` ([#45983](https://github.com/expo/expo/pull/45983) by [@kitten](https://github.com/kitten))

### 💡 Others

- Add `/index` Node resolution logic for non-JSON `resolveFrom` calls ([#45983](https://github.com/expo/expo/pull/45983) by [@kitten](https://github.com/kitten))

## 56.1.1 — 2026-05-15

### 🐛 Bug fixes

- Fix source-map original file remapping in `evalModule` for Windows ([#45793](https://github.com/expo/expo/pull/45793) by [@kitten](https://github.com/kitten))

## 56.1.0 — 2026-05-08

### 🎉 New features

- Add Node built-in source-map support to `evalModule` ([#45507](https://github.com/expo/expo/pull/45507) by [@kitten](https://github.com/kitten))
- Add `cache` flag to remove retaining modules from `evalModule` ([#45509](https://github.com/expo/expo/pull/45509) by [@kitten](https://github.com/kitten))

## 56.0.1 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

### 🎉 New features

- Add option to `resolveFrom` to skip `NODE_PATH` resolution ([#45164](https://github.com/expo/expo/pull/45164) by [@kitten](https://github.com/kitten))

## 55.0.5 - 2026-05-05

_This version does not introduce any user-facing changes._

## 55.0.4 - 2026-04-09

### 🎉 New features

- Add `resolveFrom` utility that supports custom extensions and not following symlinks ([#44114](https://github.com/expo/expo/pull/44114) by [@kitten](https://github.com/kitten))
- Add `resolveGlobal` utility for sharp and ngrok resolution ([#44236](https://github.com/expo/expo/pull/44236) by [@kitten](https://github.com/kitten))

### 🐛 Bug fixes

- Resolve realpath for evaluated modules' `node_modules` paths in `compileModule` ([#44599](https://github.com/expo/expo/pull/44599) by [@kitten](https://github.com/kitten))

## 55.0.3 - 2026-03-17

### 🐛 Bug fixes

- Prevent `.js` transform from discovering project Babel config ([#43726](https://github.com/expo/expo/pull/43726) by [@kitten](https://github.com/kitten))

## 55.0.2 — 2026-02-25

### 🐛 Bug fixes

- Fix ESM/CJS compatibility errors being swallowed ([#43329](https://github.com/expo/expo/pull/43329) by [@kitten](https://github.com/kitten))
- Restore old ESM-to-CJS transform behaviour for `.js` and `.ts` loading for now ([#43329](https://github.com/expo/expo/pull/43329) by [@kitten](https://github.com/kitten))

## 55.0.1 — 2026-02-20

### 🐛 Bug fixes

- Support CommonJS syntax in `.ts` evaluated files ([#43243](https://github.com/expo/expo/pull/43242))

## 55.0.0 — 2026-02-16

_This version does not introduce any user-facing changes._
