import type { WebSocketServer } from 'ws';

import { setServerLogPrinter } from '../../../serverLogLikeMetro';
import type { ClientLogLevel } from '../../MetroTerminalReporter';
import { watchConsoleTargets } from './ConsoleTargetWatcher';
import type { ConsoleTargetWatcher } from './ConsoleTargetWatcher';
import { resolveConsoleArgsAsync } from './resolveConsoleArgs';
import type { CallFrame, ConsoleApiType, ConsoleEntry, ConsoleTarget } from './types';

interface DeviceConsoleReporter {
  logDeviceConsole(log: { level: ClientLogLevel; data: string[]; device?: string }): void;
  logDivider(message: string, device?: string): void;
  logServerConsole(level: ClientLogLevel, data: unknown[]): void;
  labelSource(key: string, name: string): string;
  setConsoleDevices(getNames: () => string[]): void;
  messageWidth(): number | undefined;
}

interface StreamConsoleLogsOptions {
  serverBaseUrl: string;
  deviceSocketServer: WebSocketServer;
  reporter: DeviceConsoleReporter;
}

const LEVEL_BY_TYPE: Partial<Record<ConsoleApiType, ClientLogLevel>> = {
  log: 'log',
  debug: 'debug',
  info: 'info',
  error: 'error',
  assert: 'error',
  warning: 'warn',
  dir: 'log',
  dirxml: 'log',
  table: 'log',
  count: 'log',
  timeEnd: 'log',
  trace: 'trace',
  startGroup: 'group',
  startGroupCollapsed: 'groupCollapsed',
  endGroup: 'groupEnd',
};

/**
 * Prints the console output of each connected app, plus server code such as API routes, through the
 * terminal reporter.
 */
export function streamConsoleLogs({
  serverBaseUrl,
  deviceSocketServer,
  reporter,
}: StreamConsoleLogsOptions): ConsoleTargetWatcher {
  let printed = Promise.resolve();
  const labelDevice = (target: ConsoleTarget) =>
    reporter.labelSource(target.logicalDeviceId, target.deviceName);

  const watcher = watchConsoleTargets({
    serverBaseUrl,
    deviceSocketServer,
    onEntry(entry) {
      const level = LEVEL_BY_TYPE[entry.type];
      if (!level) {
        return;
      }
      const device = labelDevice(entry.target);
      const resolved = resolveLogDataAsync(entry, level, reporter.messageWidth());
      printed = printed
        .then(async () => reporter.logDeviceConsole({ level, data: await resolved, device }))
        .catch(() => {});
    },
    onReload: (target) => printDivider(target, 'App reloaded'),
    onDisplaced: (target) => printDivider(target, 'Logs moved to React Native DevTools'),
    onResumed: (target) => printDivider(target, 'App reconnected'),
  });

  function printDivider(target: ConsoleTarget, message: string) {
    const device = labelDevice(target);
    printed = printed.then(() => reporter.logDivider(message, device));
  }
  setServerLogPrinter((level, data) => reporter.logServerConsole(level, data));
  reporter.setConsoleDevices(() =>
    [...watcher.targets.values()].map((target) => target.deviceName)
  );
  return {
    targets: watcher.targets,
    expectReloads() {
      printed = printed.then(() => reporter.logDivider('Reloading apps'));
      watcher.expectReloads();
    },
    close: watcher.close,
  };
}

async function resolveLogDataAsync(
  entry: ConsoleEntry,
  level: ClientLogLevel,
  breakLength: number | undefined
): Promise<string[]> {
  const data = await resolveConsoleArgsAsync(entry.session, entry.args, breakLength);
  const hasErrorStack = entry.args.some((arg) => arg.subtype === 'error');
  if (level === 'error' && !hasErrorStack && entry.callFrames.length) {
    data.push(formatCallSiteStack(entry.callFrames));
  }
  return data;
}

function formatCallSiteStack(callFrames: CallFrame[]): string {
  return callFrames
    .map(
      (frame) =>
        `\n    at ${frame.functionName || 'anonymous'} (${frame.url}:${frame.lineNumber + 1}:${frame.columnNumber + 1})`
    )
    .join('');
}
