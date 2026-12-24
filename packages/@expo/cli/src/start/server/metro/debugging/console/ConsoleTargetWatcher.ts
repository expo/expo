import type { IncomingMessage } from 'node:http';
import type { RawData, WebSocket, WebSocketServer } from 'ws';

import { event } from '../../inspectorEvents';
import { openConsoleSession } from './ConsoleSession';
import type { ConsoleSession } from './ConsoleSession';
import type { ConsoleEntry, ConsoleTarget } from './types';

interface ConsoleTargetWatcherOptions {
  serverBaseUrl: string;
  deviceSocketServer: WebSocketServer;
  onEntry(entry: ConsoleEntry): void;
  onReload?(target: ConsoleTarget): void;
  onDisplaced?(target: ConsoleTarget): void;
  onResumed?(target: ConsoleTarget): void;
  enableIntervalMs?: number;
  reloadTimeoutMs?: number;
}

export interface ConsoleTargetWatcher {
  readonly targets: ReadonlyMap<string, ConsoleTarget>;
  // Drops the console calls of each connected app until it reloads or `reloadTimeoutMs` passes, and
  // leaves that reload out of `onReload`.
  expectReloads(): void;
  close(): void;
}

interface DevicePage {
  id: string;
  title: string;
  app: string;
}

const DEBUGGER_ENDPOINT = '/inspector/debug';
// A device socket carries all CDP traffic, so only messages with this text are parsed.
const PAGE_LIST_MARKER = '"event":"getPages"';

/**
 * Keeps one console session open with each app connected to the dev server.
 *
 * Apps are read from the page list each device sends the inspector proxy, about once a second.
 * Requesting `/json/list` instead makes the proxy warn about each device that has no page yet.
 *
 * Each session is enabled again when its device reconnects, and at an interval. The inspector proxy
 * moves an open session to a device that reconnects under the same ID, where nothing is enabled.
 *
 * A session closed by another debugger, on an inspector proxy that allows one debugger per app, is
 * not opened again until its device reconnects, since the proxy reports no debugger leaving.
 */
export function watchConsoleTargets({
  serverBaseUrl,
  deviceSocketServer,
  onEntry,
  onReload,
  onDisplaced,
  onResumed,
  enableIntervalMs = 5000,
  reloadTimeoutMs = 5000,
}: ConsoleTargetWatcherOptions): ConsoleTargetWatcher {
  const sessions = new Map<string, ConsoleSession>();
  const targets = new Map<string, ConsoleTarget>();
  const displacedTargets = new Map<string, ConsoleTarget>();
  const seenUntilByDevice = new Map<string, number>();
  const reloadTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
  const startedAt = Date.now();
  let enabledAt = startedAt;
  let isClosed = false;

  function syncSessions(deviceId: string, deviceTargets: ConsoleTarget[]) {
    const targetIds = new Set(deviceTargets.map((target) => target.id));
    for (const [id, session] of sessions) {
      if (session.target.logicalDeviceId === deviceId && !targetIds.has(id)) {
        session.close();
      }
    }
    for (const [id, target] of displacedTargets) {
      if (target.logicalDeviceId === deviceId && !targetIds.has(id)) {
        displacedTargets.delete(id);
      }
    }
    for (const target of deviceTargets) {
      if (!sessions.has(target.id) && !displacedTargets.has(target.id)) {
        openSession(target);
      }
    }
  }

  function stopExpectingReload(targetId: string): boolean {
    clearTimeout(reloadTimeouts.get(targetId));
    return reloadTimeouts.delete(targetId);
  }

  function openSession(target: ConsoleTarget) {
    const session = openConsoleSession({
      target,
      serverBaseUrl,
      seenUntil: seenUntilByDevice.get(target.logicalDeviceId),
      startedAt,
      onEntry(entry) {
        if (!reloadTimeouts.has(target.id)) {
          onEntry(entry);
        }
      },
      onReload() {
        if (!stopExpectingReload(target.id)) {
          onReload?.(target);
        }
      },
      onClose({ displaced }) {
        stopExpectingReload(target.id);
        seenUntilByDevice.set(target.logicalDeviceId, session.seenUntil);
        if (sessions.get(target.id) === session) {
          sessions.delete(target.id);
          targets.delete(target.id);
        }
        if (displaced && !isClosed) {
          displacedTargets.set(target.id, target);
          onDisplaced?.(target);
        }
      },
    });
    sessions.set(target.id, session);
    targets.set(target.id, target);
  }

  function onDeviceMessage(deviceId: string, deviceName: string, data: RawData) {
    const pages = isClosed ? undefined : parsePageList(data);
    if (!pages) {
      return;
    }
    syncSessions(
      deviceId,
      pages.map((page) => toConsoleTarget(page, deviceId, deviceName, serverBaseUrl))
    );
    if (Date.now() - enabledAt >= enableIntervalMs) {
      enabledAt = Date.now();
      sessions.forEach((session) => session.enable());
    }
  }

  function onDeviceConnection(socket: WebSocket, request: IncomingMessage) {
    const query = new URL(request.url ?? '', serverBaseUrl).searchParams;
    const deviceId = query.get('device');
    if (deviceId == null) {
      return;
    }
    const deviceName = query.get('name') ?? 'Unknown';
    const deviceSessions = [...sessions.values()].filter(
      (session) => session.target.logicalDeviceId === deviceId
    );
    if (deviceSessions.length) {
      event('console_device_reconnected', { device: deviceName, sessions: deviceSessions.length });
      deviceSessions.forEach((session) => session.enable());
    }
    for (const [id, target] of displacedTargets) {
      if (target.logicalDeviceId === deviceId) {
        displacedTargets.delete(id);
        onResumed?.(target);
      }
    }
    socket.on('message', (data) => onDeviceMessage(deviceId, deviceName, data));
  }

  deviceSocketServer.on('connection', onDeviceConnection);

  return {
    targets,
    expectReloads() {
      for (const id of targets.keys()) {
        stopExpectingReload(id);
        reloadTimeouts.set(
          id,
          setTimeout(() => reloadTimeouts.delete(id), reloadTimeoutMs)
        );
      }
    },
    close() {
      isClosed = true;
      [...reloadTimeouts.keys()].forEach(stopExpectingReload);
      deviceSocketServer.off('connection', onDeviceConnection);
      for (const session of sessions.values()) {
        session.close();
      }
    },
  };
}

function parsePageList(data: RawData): DevicePage[] | undefined {
  const text = data.toString();
  if (!text.includes(PAGE_LIST_MARKER)) {
    return undefined;
  }
  try {
    const message: { event?: string; payload?: DevicePage[] } = JSON.parse(text);
    return message.event === 'getPages' && Array.isArray(message.payload)
      ? message.payload
      : undefined;
  } catch {
    return undefined;
  }
}

function toConsoleTarget(
  page: DevicePage,
  deviceId: string,
  deviceName: string,
  serverBaseUrl: string
): ConsoleTarget {
  const debuggerUrl = new URL(DEBUGGER_ENDPOINT, serverBaseUrl);
  debuggerUrl.protocol = debuggerUrl.protocol === 'https:' ? 'wss:' : 'ws:';
  debuggerUrl.searchParams.set('device', deviceId);
  debuggerUrl.searchParams.set('page', page.id);
  return {
    id: `${deviceId}-${page.id}`,
    title: page.title,
    appId: page.app,
    deviceName,
    logicalDeviceId: deviceId,
    webSocketDebuggerUrl: debuggerUrl.href,
  };
}
