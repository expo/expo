# Fetch web-platform-tests

`tests/FetchWPT.ts` runs the upstream [web-platform-tests](https://github.com/web-platform-tests/wpt) fetch files against the global `fetch`. On iOS and Android, that is `expo/fetch`. The files are not copied into this repository. The app loads them from a local wptserve at the commit in `manifest.json`.

## Start wptserve

1. Check out web-platform-tests at the `wptCommit` in `manifest.json`.
2. Write a config file, for example `wpt-expo.json`:

   ```json
   {
     "browser_host": "localhost",
     "alternate_hosts": { "alt": "127.0.0.1" },
     "check_subdomains": false,
     "bind_address": false,
     "ports": {
       "http": [8000, 8001],
       "https": [9443, 9444],
       "h2": [],
       "ws": [],
       "wss": [],
       "webtransport-h3": []
     }
   }
   ```

3. From the web-platform-tests checkout, run `./wpt serve --config <path>/wpt-expo.json --no-h2`.

The iOS Simulator reaches `localhost:8000` directly. On an Android emulator, run `adb reverse tcp:8000 tcp:8000` first. To use another origin, set `EXPO_PUBLIC_WPT_SERVER_ORIGIN` when you start Metro.

## Run

Open `bareexpo://test-suite/run?tests=FetchWPT` in `apps/bare-expo`. Each file is one spec. The app also logs one `[FETCH-WPT]` JSON line for each file and for each subtest.

## Update the test list

Check out a newer web-platform-tests commit, then run:

```sh
node scripts/generate-fetch-wpt-manifest.mjs <path to the wpt checkout>
```

## Differences from a browser run

- Each file runs in a fresh testharness.js instance with a worker-like global: `GLOBAL.isWorker()` is `true` and there is no `document`.
- `fetch()` resolves relative URLs against the test's location, because a native app has no base URL. `new Request()` is not changed, so a `Request` with a relative URL keeps it.
- Files that run only over HTTP/2 (`*.h2.any.js`) are not listed, because this setup does not start the HTTP/2 server.
