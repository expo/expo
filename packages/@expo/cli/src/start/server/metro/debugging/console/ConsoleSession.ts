import WebSocket from 'ws';

import { event } from '../../inspectorEvents';
import type { ConsoleApiCall, ConsoleEntry, ConsoleTarget } from './types';

interface ConsoleSessionOptions {
  target: ConsoleTarget;
  serverBaseUrl: string;
  // Entries at or before this device-clock timestamp were delivered by an earlier session.
  seenUntil?: number;
  // When the CLI started, on the host clock. Without `seenUntil`, replayed entries from before it
  // are dropped.
  startedAt: number;
  onEntry(entry: ConsoleEntry): void;
  onReload?(): void;
  // `displaced` when another debugger opened the app on an inspector proxy that allows only one.
  onClose(closed: { displaced: boolean }): void;
}

export interface ConsoleSession {
  readonly target: ConsoleTarget;
  readonly seenUntil: number;
  send<T = unknown>(method: string, params?: object): Promise<T>;
  // Safe to repeat: an app that already reports console calls to this session replays nothing.
  enable(): void;
  close(): void;
}

const HOST_NOTICE_CONTEXT_SUFFIX = '#InstanceAgent';
const NEW_DEBUGGER_OPENED_REASON = '[NEW_DEBUGGER_OPENED]';
const DEVICE_CLOCK_TIMEOUT_MS = 1000;

/**
 * Opens a CDP session with an app and reports each console call it makes.
 *
 * The session enables only the `Runtime` domain. React Native treats a session with both `Runtime`
 * and `Log` enabled as an attached debugger, which hides LogBox warnings in the app.
 *
 * Enabling `Runtime` replays the console calls the app buffered before it responds. Only those are
 * compared with `seenUntil`, on the device's clock, which can differ from the host's.
 */
export function openConsoleSession({
  target,
  serverBaseUrl,
  seenUntil,
  startedAt,
  onEntry,
  onReload,
  onClose,
}: ConsoleSessionOptions): ConsoleSession {
  const socket = new WebSocket(target.webSocketDebuggerUrl, {
    headers: { Origin: serverBaseUrl },
  });
  const pendingRequests = new Map<
    number,
    { resolve(result: unknown): void; reject(error: Error): void }
  >();
  let lastRequestId = 0;
  let pendingEnables = 0;

  const session: ConsoleSession & { seenUntil: number } = {
    target,
    seenUntil: seenUntil ?? -Infinity,
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        if (socket.readyState !== WebSocket.OPEN) {
          reject(new Error(`The console session with ${target.title} is closed.`));
          return;
        }
        const id = ++lastRequestId;
        pendingRequests.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    enable() {
      startMarkAligned
        .then(() => {
          pendingEnables++;
          return session.send('Runtime.enable').finally(() => pendingEnables--);
        })
        .catch(() => {});
    },
    close() {
      socket.close();
    },
  };

  const startMarkAligned = new Promise<void>((resolve) => socket.once('open', resolve)).then(() =>
    seenUntil == null ? alignStartMarkAsync() : undefined
  );

  async function alignStartMarkAsync() {
    const sentAt = Date.now();
    try {
      const deviceNow = await readDeviceClockAsync();
      const offsetMs = deviceNow - (sentAt + Date.now()) / 2;
      session.seenUntil = startedAt + offsetMs;
      event('console_clock_offset', { device: target.deviceName, offsetMs: Math.round(offsetMs) });
    } catch (error) {
      event('console_clock_failed', {
        device: target.deviceName,
        error: event.error(error as Error),
      });
    }
  }

  async function readDeviceClockAsync(): Promise<number> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('The app did not report its clock in time.')),
        DEVICE_CLOCK_TIMEOUT_MS
      );
    });
    try {
      const { result } = await Promise.race([
        session.send<{ result: { value?: unknown } }>('Runtime.evaluate', {
          expression: 'Date.now()',
          returnByValue: true,
        }),
        timeout,
      ]);
      if (typeof result.value !== 'number') {
        throw new Error('The app reported its clock as a non-number.');
      }
      return result.value;
    } finally {
      clearTimeout(timer);
    }
  }

  socket.on('open', () => {
    event('console_session_opened', { title: target.title, device: target.deviceName });
    session.enable();
  });

  socket.on('message', (data) => {
    let message: CdpMessage;
    try {
      message = JSON.parse(data.toString());
    } catch {
      return;
    }

    if (message.id != null) {
      const request = pendingRequests.get(message.id);
      pendingRequests.delete(message.id);
      if (message.error) {
        request?.reject(new Error(message.error.message));
      } else {
        request?.resolve(message.result);
      }
      return;
    }

    if (message.method === 'Runtime.executionContextsCleared') {
      event('console_app_reloaded', { title: target.title, device: target.deviceName });
      onReload?.();
      return;
    }
    if (message.method !== 'Runtime.consoleAPICalled' || !message.params) {
      return;
    }
    const call = message.params;
    const isReplayed = pendingEnables > 0 && call.timestamp <= session.seenUntil;
    if (call.context?.endsWith(HOST_NOTICE_CONTEXT_SUFFIX) || isReplayed) {
      return;
    }
    session.seenUntil = Math.max(session.seenUntil, call.timestamp);
    onEntry({
      target,
      session,
      type: call.type,
      timestamp: call.timestamp,
      args: call.args,
      callFrames: call.stackTrace?.callFrames ?? [],
    });
  });

  socket.on('error', (error) => {
    event('console_session_failed', { title: target.title, error: event.error(error) });
  });

  socket.on('close', (_code, reason) => {
    const displaced = reason.toString().startsWith(NEW_DEBUGGER_OPENED_REASON);
    event(displaced ? 'console_session_displaced' : 'console_session_closed', {
      title: target.title,
      device: target.deviceName,
    });
    for (const request of pendingRequests.values()) {
      request.reject(new Error(`The console session with ${target.title} closed.`));
    }
    pendingRequests.clear();
    onClose({ displaced });
  });

  return session;
}

interface CdpMessage {
  id?: number;
  result?: unknown;
  error?: { message: string };
  method?: string;
  params?: ConsoleApiCall;
}
