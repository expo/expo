# `@expo/metro-file-map`

## Diagnostics

To investigate a crawl or cache issue, use `pnpx 2g` to [follow or replay events](../cli/docs/events.md#reading-logs) from the Expo CLI session. Filter by [`filemap`](./src/events.ts).

Check `filemap:build` to see which crawler Metro used and whether it loaded the file map from the cache. To see how long Metro spent crawling, hydrating, processing, and saving the file map, [record and replay debug events](../cli/docs/events.md#recording-debug-events).

## Contributing to the fork

The [lockfile](../../../pnpm-lock.yaml) can contain several Metro versions. For upstream ports, use the `metro-file-map` version under `@expo/metro` as the baseline. Compare the upstream patch with Expo’s TypeScript fork.

Check how [Expo CLI creates the file map](../cli/src/start/server/metro/createFileMap-fork.ts), especially `enableFallback` and `scopeFallback`. Preserve on-demand lookup, symlink traversal and watcher startup order when the patch touches them.

- For traversal changes, run the [TreeFS tests](./src/lib/__tests__/TreeFS.test.ts). [TreeFS](./src/lib/TreeFS.ts) caches failed fallback lookups as `null`. Skip these entries in iterators such as `pathsOutsideRoots`.
- For watcher changes, run the [watch integration suite](./src/__tests__/watch-integration.test.ts) for real filesystem events. It overrides the [filesystem mocks](./jest.setup.ts) and [fake timers](./jest.config.js). The [Windows CI job](../../../.github/workflows/cli.yml) runs only the [FallbackWatcher unit tests](./src/watchers/__tests__/FallbackWatcher.test.ts). Simulating Windows paths does not exercise Windows file events.
