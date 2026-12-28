# Changelog

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- [Internal] Port `FileMap.addRoot()` and `getRoots()` from upstream Metro, which Metro 0.88 calls. ([#54148](https://github.com/expo/expo/pull/54148) by [@robhogan](https://github.com/robhogan))
- Add the `additionalFiles` option, which crawls and watches files by path whatever their extension. ([#55140](https://github.com/expo/expo/pull/55140) by [@robhogan](https://github.com/robhogan))
- Fix dependency resolution for packages symlinked to an external store when an ancestor of the app is a watched workspace package. ([#50078](https://github.com/expo/expo/pull/50078) by [@jeromenagle537](https://github.com/jeromenagle537))
- Fix resolving a package's `exports` subpaths when the package is linked through a symlink to another symlink, as with Bun's isolated linker and `globalStore = true`, which failed with "Unable to resolve" after warnings of an invalid `package.json` configuration. ([#55165](https://github.com/expo/expo/pull/55165) by [@robhogan](https://github.com/robhogan))
- Fix `Failed to collapse` on a path through a symlink out of the project root, into a directory whose name ends in `.`. ([#55161](https://github.com/expo/expo/pull/55161) by [@robhogan](https://github.com/robhogan))
- Fix symlinks repointed while Metro isn't running (for example by `pnpm install`) resolving to their previous target. Symlinks are now stat'd and read when the file map is built, as in upstream Metro. ([#53732](https://github.com/expo/expo/pull/53732) by [@robhogan](https://github.com/robhogan))
- Crawl dotfiles such as `.env` that have a listed extension, and match multi-part extensions such as `d.ts` in Watchman crawls. ([#54460](https://github.com/expo/expo/pull/54460) by [@robhogan](https://github.com/robhogan))
- Port `FallbackWatcher`, the default watcher on Linux and Windows, from upstream Metro. It starts without a stat per file or a 1s delay on Windows, closes every watch under a deleted directory, and has the file map recrawl a directory when Windows doesn't name what changed. ([#53805](https://github.com/expo/expo/pull/53805) by [@robhogan](https://github.com/robhogan))
- Find the closest `package.json` correctly through symlinks to ancestors of the project root. ([#55161](https://github.com/expo/expo/pull/55161) by [@robhogan](https://github.com/robhogan))
- Without Watchman, files are now stat'd only once Metro derives data from them, and a start stats only those files. This fixes plugin data (e.g. dependencies) that could go stale when a file was edited while Metro wasn't running, and recrawls that could miss changes to files that had not been stat'd yet. ([#54047](https://github.com/expo/expo/pull/54047) by [@robhogan](https://github.com/robhogan))
- `require.context` on a directory above the project root follows symlinks inside the project root, and lists each level correctly from two or more levels up. ([#55161](https://github.com/expo/expo/pull/55161) by [@robhogan](https://github.com/robhogan))
- With the on-demand filesystem, find the closest `package.json` above the project root even when nothing else above the project root has been looked up. ([#55161](https://github.com/expo/expo/pull/55161) by [@robhogan](https://github.com/robhogan))
- With the on-demand filesystem, `require.context` through a symlink to a directory outside the watched roots lists its files, including through relative symlinks inside it. ([#55161](https://github.com/expo/expo/pull/55161) by [@robhogan](https://github.com/robhogan))
- Find the closest `package.json` to a missing path inside `node_modules` as Node.js does. ([#55161](https://github.com/expo/expo/pull/55161) by [@robhogan](https://github.com/robhogan))
- Resolve a package subpath ending in `/.`, such as `pkg/.`, instead of throwing `Unexpectedly escaped traversal`. ([#55161](https://github.com/expo/expo/pull/55161) by [@robhogan](https://github.com/robhogan))
- Process files synchronously in-band, as upstream `metro-file-map` does. This makes lazy SHA-1 computation and worker-thread crawls faster. For `unstable_fileMapPlugins` workers, `getContent()` returns a `Buffer` again rather than a promise, matching upstream. ([#53238](https://github.com/expo/expo/pull/53238) by [@robhogan](https://github.com/robhogan))
- [Internal] Port `TreeFS` from upstream Metro's `main`, with `getSerializableState()` from react/metro#2219, keeping the on-demand filesystem, lazy symlink reads and snapshot root filtering. ([#53249](https://github.com/expo/expo/pull/53249) by [@robhogan](https://github.com/robhogan))
- Fix files changed while Metro starts being missed until a restart. On macOS, also fix changes made straight after startup sometimes being missed. ([#54143](https://github.com/expo/expo/pull/54143) by [@robhogan](https://github.com/robhogan))
- [Internal] Read `useWatchman` as upstream Metro does, now that `@expo/metro-config` defaults it to `false`. ([#53731](https://github.com/expo/expo/pull/53731) by [@robhogan](https://github.com/robhogan))

## 58.0.5

### Patch Changes

- Bump to `2g@1.0.0` and provide process metadata, such as `port` for commands like `expo start`. ([#51338](https://github.com/expo/expo/pull/51338) by [@kitten](https://github.com/kitten))
- Update to `2g@^1.0.1` ([#51517](https://github.com/expo/expo/pull/51517) by [@kitten](https://github.com/kitten))

## 58.0.4

### Patch Changes

- Remove the `micromatch` dependency, and with it the transitive dependency on `braces` ([GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm)). Watchers now filter changes by extension, file name and file name prefix instead of globs. ([#51093](https://github.com/expo/expo/pull/51093) by [@robhogan](https://github.com/robhogan))

## 58.0.3

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))

## 58.0.2 — 2026-09-28

### 💡 Others

- [Internal] Remove the unused `forceNodeFilesystemAPI` option. ([#50193](https://github.com/expo/expo/pull/50193) by [@robhogan](https://github.com/robhogan))
- [Internal] Declare the perf logger types locally and drop the `@expo/metro` devDependency. ([#50651](https://github.com/expo/expo/pull/50651) by [@robhogan](https://github.com/robhogan))

## 58.0.1 — 2026-09-15

### 💡 Others

- Bump to `@expo/metro@58.0.0-rc.0` and `metro@0.87.1` ([#50135](https://github.com/expo/expo/pull/50135) by [@robhogan](https://github.com/robhogan))

## 58.0.0 — 2026-09-10

### 🐛 Bug fixes

- Pick up files written into a new directory while `FallbackWatcher` starts to watch it, so a package installed while the dev server runs is resolvable (fixes [#48950](https://github.com/expo/expo/issues/48950)). ([#49363](https://github.com/expo/expo/pull/49363) by [@brentvatne](https://github.com/brentvatne))

### 💡 Others

- [Internal] Migrate an initial set of events to `2g` ([#47655](https://github.com/expo/expo/pull/47655) by [@kitten](https://github.com/kitten))
- Bump to `@expo/metro@56.0.2` and `metro@0.84.5` ([#49161](https://github.com/expo/expo/pull/49161) by [@kitten](https://github.com/kitten))
- Bump to `@expo/metro@56.1.0` and `metro@0.84.6` ([#49671](https://github.com/expo/expo/pull/49671) by [@robhogan](https://github.com/robhogan))

## 57.0.1 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 56.0.3 — 2026-05-15

### 💡 Others

- [Internal] Restructure symlink traversal and cycle detection ([#45688](https://github.com/expo/expo/pull/45688) by [@kitten](https://github.com/kitten))

## 56.0.2 — 2026-05-13

### 🐛 Bug fixes

- Fix `'..'` at root handling to align with Metro ([#45687](https://github.com/expo/expo/pull/45687) by [@kitten](https://github.com/kitten))
- Fork disk cache binary file for Bun ([#45677](https://github.com/expo/expo/pull/45677) by [@kitten](https://github.com/kitten))

### 💡 Others

- Forcefully exclude `.cxx/` folders from file discovery and watchers ([#45722](https://github.com/expo/expo/pull/45722) by [@kitten](https://github.com/kitten))

## 56.0.1 — 2026-05-11

### 🐛 Bug fixes

- Fix Windows path resolution for cross-device resolved paths ([#45648](https://github.com/expo/expo/pull/45648) by [@kitten](https://github.com/kitten))

### 💡 Others

- Add hints and start node for `TreeFS.hierarchicalLookup` improving performance for metro's `getClosestPackage` lookups ([#45650](https://github.com/expo/expo/pull/45650) by [@kitten](https://github.com/kitten))
- Refactor `TreeFS` to make tree walkers monomorphic and ditch generators ([#45651](https://github.com/expo/expo/pull/45651) by [@kitten](https://github.com/kitten))

## 56.0.0 — 2026-05-08

### 💡 Others

- Reduce crawl time further by embedding VCS check and reducing redundant checks ([#45550](https://github.com/expo/expo/pull/45550) by [@kitten](https://github.com/kitten))

## 56.0.0-2 — 2026-05-06

### 🎉 New features

- Allow the on-demand filesystem to follow symlinks out of `watchFolders` to their targets ([#45460](https://github.com/expo/expo/pull/45460) by [@kitten](https://github.com/kitten))

### 🐛 Bug fixes

- Fix serialized snapshot not including relative roots ([#45462](https://github.com/expo/expo/pull/45462) by [@kitten](https://github.com/kitten))

## 56.0.0-1 — 2026-05-06

### 💡 Others

- Reapply `ignorePattern` to directories' normal paths to allow excluding project relative folders ([#45418](https://github.com/expo/expo/pull/45418) by [@kitten](https://github.com/kitten))

## 56.0.0-0 — 2026-05-05

### 🛠 Breaking changes

- Convert worker and plugin file processors to be non-blocking ([#45378](https://github.com/expo/expo/pull/45378) by [@kitten](https://github.com/kitten))
- Disable watchman by default ([#45378](https://github.com/expo/expo/pull/45378) by [@kitten](https://github.com/kitten))

### 🎉 New features

- Lazily stat files and populate symlinks for Node crawled file trees ([#45378](https://github.com/expo/expo/pull/45378) by [@kitten](https://github.com/kitten))
- Pre-resolve symlink targets and store normal POSIX paths ([#45378](https://github.com/expo/expo/pull/45378) by [@kitten](https://github.com/kitten))
- Implement on-demand filesystem access controlled by `enableFallback` and `scopeFallback` ([#45391](https://github.com/expo/expo/pull/45391) by [@kitten](https://github.com/kitten))

### 💡 Others

- Initial fork/implementation ([#45373](https://github.com/expo/expo/pull/45373) by [@kitten](https://github.com/kitten))
- Drop `graceful-fs` ([#45378](https://github.com/expo/expo/pull/45378) by [@kitten](https://github.com/kitten))
- Drop native `find` binary crawler ([#45378](https://github.com/expo/expo/pull/45378) by [@kitten](https://github.com/kitten))
- [Performance] Tweak Node crawler hot-path and remove overlapping roots ([#45378](https://github.com/expo/expo/pull/45378) by [@kitten](https://github.com/kitten))
