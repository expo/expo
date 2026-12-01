import type { WebSocketServer } from 'ws';

import { setServerLogPrinter } from '../../../serverLogLikeMetro';
import { watchConsoleTargets } from './ConsoleTargetWatcher';
import type { ConsoleTargetWatcher } from './ConsoleTargetWatcher';
import { resolveConsoleArgsAsync } from './resolveConsoleArgs';
import type { CallFrame, ConsoleApiType, ConsoleEntry, ConsoleTarget } from './types';

export type DeviceConsoleLevel =
  | 'trace'
  | 'info'
  | 'error'
  | 'warn'
  | 'log'
  | 'group'
  | 'groupCollapsed'
  | 'groupEnd'
  | 'debug';

interface DeviceConsoleReporter {
  logDeviceConsole(log: { level: DeviceConsoleLevel; data: string[]; device?: string }): void;
  logDeviceDivider(device: string, message: string): void;
  logServerConsole(level: DeviceConsoleLevel, data: unknown[]): void;
  labelSource(key: string, name: string): string;
  setConsoleDevices(getNames: () => string[]): void;
  deviceColumnWidth(): number;
}

interface StreamConsoleLogsOptions {
  serverBaseUrl: string;
  deviceSocketServer: WebSocketServer;
  reporter: DeviceConsoleReporter;
}

const LEVEL_BY_TYPE: Partial<Record<ConsoleApiType, DeviceConsoleLevel>> = {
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

// A level chip and the space after it, which `MetroTerminalReporter` prints before each message.
const LEVEL_CHIP_GUTTER = ' ERR  '.length;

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
      const deviceColumn = reporter.deviceColumnWidth();
      const gutter = (deviceColumn && deviceColumn + 1) + LEVEL_CHIP_GUTTER;
      const resolved = resolveLogDataAsync(entry, level, (process.stdout.columns ?? 80) - gutter);
      printed = printed.then(async () =>
        reporter.logDeviceConsole({ level, data: await resolved, device })
      );
    },
    onReload: (target) => printDivider(target, 'App reloaded'),
    onDisplaced: (target) => printDivider(target, 'Logs moved to React Native DevTools'),
    onResumed: (target) => printDivider(target, 'App reconnected'),
  });

  function printDivider(target: ConsoleTarget, message: string) {
    const device = labelDevice(target);
    printed = printed.then(() => reporter.logDeviceDivider(device, message));
  }
  setServerLogPrinter((level, data) => reporter.logServerConsole(level, data));
  reporter.setConsoleDevices(() =>
    [...watcher.targets.values()].map((target) => target.deviceName)
  );
  return watcher;
}

async function resolveLogDataAsync(
  entry: ConsoleEntry,
  level: DeviceConsoleLevel,
  breakLength: number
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
