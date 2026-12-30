# Structured event logs with [`2g`](https://github.com/kitten/2g)

## Reading logs

From the repository root, find the running or recently stopped session by command and project directory. [Ready dev servers](../src/start/server/DevServerManager.ts) also report their URL and port.

```sh
pnpx 2g ps --json
pnpx 2g tap <session-id> --debug
```

See `pnpx 2g --help` for live streaming and filtering, and `pnpx 2g export --help` for traces from running sessions or saved logs.

### Finding events

For bundling, check `metro` and `resolve` in the CLI, [`config`, `transform` and `serializer`](../../metro-config/README.md#diagnostics) in Metro config, and [`filemap`](../../metro-file-map/README.md#diagnostics) in the file map.

When investigating a failed bundle, omit `--spans`. It hides [`metro:bundling:failed`](../src/start/server/metro/MetroTerminalReporter.ts) because the event has no duration.

List event names and payloads from the package that defines them. Use its local `2g` because `pnpx 2g` omits TypeScript.

```sh
pnpm -C packages/@expo/cli exec 2g typegen -p tsconfig.json --json
```

## Recording debug events

`tap --debug` can only replay what was recorded. If debug events are missing, rerun the command with `LOG_DEBUG`. For example, `LOG_DEBUG='filemap:*'` records all debug categories but mirrors only file map events to stderr. `EXPO_DEBUG=1` and `DEBUG=expo:*` default `LOG_DEBUG` to `*`.

## Capturing output directly

[Expo CLI](../src/index.ts) normally keeps a bounded session in the system temporary directory. Inspection commands skip logging. An inherited IPC logger takes precedence over `LOG_EVENTS`.

```sh
LOG_EVENTS=events.jsonl npx expo start
```

Explicit targets include debug events by default and bypass `pnpx 2g ps`. Use a file to preserve stdout for machine-readable output. `LOG_EVENTS=1` sends events to stdout and console output to stderr. `LOG_EVENTS=2` sends events to stderr.

## Defining events

Scripts can read non-debug events through [`npx expo command:events`](../src/command/events/eventsAsync.ts). Treat names and payloads as user-facing. Check compatibility before renaming events, changing fields or moving events to debug level.

Reuse an existing category where possible. Use `events(category)` for normal sessions and `events.debug(category)` for high-volume diagnostics or implementation details.

Augment `2g`'s `EventRegistry` near the feature that emits the events. Use fully qualified `category:event_name` keys.

```ts
import { events } from '2g';

declare module '2g' {
  interface EventRegistry {
    'my_module:something_started': { platform: string };
    'my_module:something_finished': { platform: string };
  }
}

export const event = events('my_module');
```

Payload fields must not use the reserved wire keys `_e`, `_t`, `_d`, `_l`, or `_w`.

## Emitting events

TypeScript checks names and payloads against the merged registry. When the logger is inactive, `event()` is a cheap no-op.

```ts
event('something_started', { platform: 'ios' });
event('something_started', { wrong: true }); // TS error
```

Calling the function returned by `event.span()` emits one completion event with elapsed time in milliseconds (`_d`).

```ts
const done = event.span();
// ...work...
done('something_finished', { platform: 'ios' });
```

## Deferred payload helpers

`event.path(absolutePath)` and `event.error(error)` return `Serialized<T>` wrappers
(`{ toJSON(): T }`) that only do their work when an event is actually written, so inactive
loggers skip the cost. Payloads accept `Serialized<T>` wherever the declared type expects `T`.

- `event.path(p)` — logs a path relative to the working directory (e.g.
  `event('config', { serverRoot: event.path(serverRoot) })`).
- `event.error(err)` — serializes an error to `{ name, message, code, stack, cause }`, with
  cause chains resolved recursively.

## Testing

Use `captureEvents` to pipe events from a subprocess into a test.

```ts
import { spawn } from 'node:child_process';
import { captureEvents } from '2g/api';

const capture = captureEvents({ filter: 'metro:*' });
const child = spawn('expo', ['export'], capture.spawnOptions({ env: process.env }));
const events = await capture.attach(child).collect();
```

Events flush on natural exit. Before calling `process.exit()`, call `await flushEventLogger()` to avoid losing trailing events.

## Reducing terminal noise

With an active logger and `EXPO_UNSTABLE_HEADLESS` set, [`shouldReduceLogs()`](../src/utils/interactive.ts) returns true and `isInteractive()` returns false. Check the event log for missing terminal output.
