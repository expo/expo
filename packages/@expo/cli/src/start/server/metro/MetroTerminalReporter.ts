import { events } from '2g';
import type { SerializedError, SpanEnd } from '2g';
import type { ExpoCustomTransformOptions } from '@expo/metro-config';
import type { Terminal } from '@expo/metro/metro-core';
import { calculateBundleProgressRatio } from '@expo/metro/metro/lib/bundleProgressUtils';
import chalk from 'chalk';
import path from 'path';
import { format as utilFormat, formatWithOptions, stripVTControlCharacters } from 'util';
import wrapAnsi from 'wrap-ansi';

import { env } from '../../../utils/env';
import { isInteractive, shouldReduceLogs } from '../../../utils/interactive';
import { learnMore } from '../../../utils/link';
import { reportProgramIdle, startProgramStatus } from '../../../utils/programStatus';
import {
  printConsoleCallWithChip,
  maybeSymbolicateAndFormatJSErrorStackLogAsync,
  parseErrorStringToObject,
} from '../serverLogLikeMetro';
import type { LiveLogLine } from './LiveLineTerminal';
import { LiveLineTerminal } from './LiveLineTerminal';
import { logWarning, TerminalReporter } from './TerminalReporter';
import type {
  BuildPhase,
  BundleDetails,
  BundleProgress,
  SnippetError,
  TerminalReportableEvent,
} from './TerminalReporter.types';
import { isDevServerShuttingDown } from './devServerShutdown';
import { NODE_STDLIB_MODULES } from './externals';
import {
  attachImportStackToRootMessage,
  HAS_LOGGED_SYMBOL,
  nearestImportStack,
} from './metroErrorInterface';

export type ClientLogLevel =
  | 'trace'
  | 'info'
  | 'error'
  | 'warn'
  | 'log'
  | 'group'
  | 'groupCollapsed'
  | 'groupEnd'
  | 'debug';

const CDP_LOG_MODE = 'cdp';
const SERVER_LOG_MODE = 'server';
const SERVER_LABEL = 'Server';
const SOURCE_COLORS = [chalk.cyan, chalk.magenta, chalk.green, chalk.blueBright];

// One width for every chip, so messages start in one column.
const LEVEL_CHIPS: Record<ClientLogLevel, string> = {
  log: 'LOG',
  info: 'INF',
  debug: 'DBG',
  warn: 'WRN',
  error: 'ERR',
  trace: 'TRC',
  group: 'GRP',
  groupCollapsed: 'GRP',
  groupEnd: 'GRP',
};
const MIN_MESSAGE_WIDTH = 20;
const DIM_BACKGROUND = 237;
const DIVIDER_MAX_WIDTH = 120;

interface RepeatedLog {
  key: string;
  count: number;
  line: LiveLogLine;
}

interface FormattedClientLog {
  text: string;
  messageColumn: number;
}

declare module '2g' {
  interface EventRegistry {
    'metro:bundling:start': {
      id: string | null;
      platform: string | null;
      environment: string | null;
      entry: string;
      bundleType: string;
      dev: boolean;
      minify: boolean;
    };
    'metro:bundling:done': {
      id: string | null;
      platform?: null | string;
      environment?: null | string;
      entry?: string;
      total: number;
    };
    'metro:bundling:failed': {
      id: string | null;
      filename: string | null;
      error: SerializedError;
      lineNumber: number | null;
      column: number | null;
      importStack: string | null;
      targetModuleName: string | null;
      originModulePath: string | null;
    };
    'metro:bundling:progress': {
      id: string | null;
      progress: number;
      current: number;
      total: number;
    };
    'metro:server_log': {
      level: 'info' | 'warn' | 'error' | null;
      data: string | unknown[] | null;
    };
    'metro:worker_log': {
      stream: 'stdout' | 'stderr';
      data: string;
    };
    'metro:client_log': {
      level: ClientLogLevel | null;
      mode: string | null;
      /** App identifier from the HMR client's registered bundle URL, when available. */
      app: string | null;
      /** Bundle platform reported by Metro for the HMR client, when available. */
      platform: string | null;
      data: unknown[] | null;
    };
    'metro:hmr_client_error': {
      error: SerializedError;
    };
    'metro:cache_write_error': {
      error: SerializedError;
    };
    'metro:cache_read_error': {
      error: SerializedError;
    };
  }
}

export const event = events('metro');

const MAX_PROGRESS_BAR_CHAR_WIDTH = 16;
// Metro reports progress several times per module, so progress events are limited to one per bundle
// in this interval, as Metro limits its own progress status
const PROGRESS_EVENT_INTERVAL_MS = 100;
const DARK_BLOCK_CHAR = '\u2593';
const LIGHT_BLOCK_CHAR = '\u2591';
/**
 * Extends the default Metro logger and adds some additional features.
 * Also removes the giant Metro logo from the output.
 */
export class MetroTerminalReporter extends TerminalReporter {
  #lastFailedBuildID: string | undefined;
  #failedBundles = new Map<string, string>();
  #bundleSpans = new Map<
    string,
    {
      end: SpanEnd<'metro'>;
      total: number;
      ratio: number;
      // When the last progress event was emitted, from `performance.now()`
      progressTime: number;
      start: { id: string; platform: null | string; environment: null | string; entry: string };
      label: string;
      status?: ReturnType<typeof startProgramStatus>;
    }
  >();

  constructor(
    public serverRoot: string,
    terminal: Terminal,
    private isExporting = false
  ) {
    super(terminal);
  }

  /**
   * Suppress status messages in non-interactive mode.
   * In TTY mode, Terminal overwrites status lines in-place (progress bars).
   * In non-TTY mode, Terminal writes status via a 3500ms throttle, producing
   * permanent output that interleaves with log messages like "Bundled Xms".
   */
  _getStatusMessage(): string {
    if (!isInteractive()) {
      return '';
    }
    return super._getStatusMessage();
  }

  _log(event: TerminalReportableEvent): void {
    this.#captureLog(event);
    switch (event.type) {
      case 'unstable_server_log':
        if (typeof event.data?.[0] === 'string') {
          const message = event.data[0];
          if (message.match(/JavaScript logs have moved/)) {
            // Hide this very loud message from upstream React Native in favor of the note in the terminal UI:
            // The "› Press j │ open debugger"

            // logger?.info(
            //   '\u001B[1m\u001B[7m💡 JavaScript logs have moved!\u001B[22m They can now be ' +
            //     'viewed in React Native DevTools. Tip: Type \u001B[1mj\u001B[22m in ' +
            //     'the terminal to open (requires Google Chrome or Microsoft Edge).' +
            //     '\u001B[27m',
            // );
            return;
          }

          if (!env.EXPO_DEBUG) {
            // In the context of developing an iOS app or website, the MetroInspectorProxy "connection" logs are very confusing.
            // Here we'll hide them behind EXPO_DEBUG or DEBUG=expo:*. In the future we can reformat them to clearly indicate that the "Connection" is regarding the debugger.
            // These logs are also confusing because they can say "connection established" even when the debugger is not in a usable state. Really they belong in a UI or behind some sort of debug logging.
            if (message.match(/Connection (closed|established|failed|terminated)/i)) {
              // Skip logging.
              return;
            }
          }
        }
        break;
      case 'client_log': {
        if (this.shouldFilterClientLog(event)) {
          return;
        } else if (event.level != null) {
          return this.#onClientLog(event);
        } else {
          break;
        }
      }
    }
    return super._log(event);
  }

  // Used for testing
  _getElapsedTime(startTime: bigint): bigint {
    return process.hrtime.bigint() - startTime;
  }
  /**
   * Extends the bundle progress to include the current platform that we're bundling.
   *
   * @returns `iOS path/to/bundle.js ▓▓▓▓▓░░░░░░░░░░░ 36.6% (4790/7922)`
   */
  _getBundleStatusMessage(progress: BundleProgress, phase: BuildPhase): string {
    const env = getEnvironmentForBuildDetails(progress.bundleDetails);
    const platform = env || getPlatformTagForBuildDetails(progress.bundleDetails);
    const inProgress = phase === 'in_progress';

    const localPath =
      typeof progress.bundleDetails?.customTransformOptions?.dom === 'string' &&
      progress.bundleDetails.customTransformOptions.dom.includes(path.sep)
        ? progress.bundleDetails.customTransformOptions.dom.replace(/^(\.?\.[\\/])+/, '')
        : this.#normalizePath(progress.bundleDetails.entryFile);

    if (!inProgress) {
      const status = phase === 'done' ? `Bundled ` : `Bundling failed `;
      const color = phase === 'done' ? chalk.green : chalk.red;

      const startTime = this._bundleTimers.get(progress.bundleDetails.buildID!);

      let time: string = '';
      let ms: number | null = null;

      if (startTime != null) {
        const elapsed: bigint = this._getElapsedTime(startTime);
        const micro = Number(elapsed) / 1000;
        ms = Number(elapsed) / 1e6;
        // If the milliseconds are < 0.5 then it will display as 0, so we display in microseconds.
        if (ms <= 0.5) {
          const tenthFractionOfMicro = ((micro * 10) / 1000).toFixed(0);
          // Format as microseconds to nearest tenth
          time = chalk.cyan.bold(`0.${tenthFractionOfMicro}ms`);
        } else {
          time = chalk.dim(ms.toFixed(0) + 'ms');
        }
      }

      // iOS Bundled 150ms
      const plural = progress.totalFileCount === 1 ? '' : 's';
      return (
        color(platform + status) +
        time +
        chalk.reset.dim(` ${localPath} (${progress.totalFileCount} module${plural})`)
      );
    }

    if (shouldReduceLogs()) {
      return '';
    }

    const filledBar = Math.floor(progress.ratio * MAX_PROGRESS_BAR_CHAR_WIDTH);
    const _progress = inProgress
      ? chalk.green.bgGreen(DARK_BLOCK_CHAR.repeat(filledBar)) +
        chalk.bgWhite.white(LIGHT_BLOCK_CHAR.repeat(MAX_PROGRESS_BAR_CHAR_WIDTH - filledBar)) +
        chalk.bold(` ${(100 * progress.ratio).toFixed(1).padStart(4)}% `) +
        chalk.dim(
          `(${progress.transformedFileCount
            .toString()
            .padStart(progress.totalFileCount.toString().length)}/${progress.totalFileCount})`
        )
      : '';
    return (
      platform +
      chalk.reset.dim(`${path.dirname(localPath)}${path.sep}`) +
      chalk.bold(path.basename(localPath)) +
      ' ' +
      _progress
    );
  }

  _logInitializing(port: number, hasReducedPerformance: boolean): void {
    // Don't print a giant logo...
    if (!shouldReduceLogs()) {
      this.terminal.log(chalk.dim('Starting Metro Bundler') + '\n');
    }
  }

  shouldFilterClientLog(event: TerminalReportableEvent): boolean {
    if (event.type !== 'client_log') {
      return false;
    }
    const { mode } = event as { mode?: string };
    return (
      isAppRegistryStartupMessage(event.data) ||
      (env.EXPO_UNSTABLE_CDP_LOGS && isNativeHmrLogMode(mode))
    );
  }

  /** Prints a console call read from a connected app over CDP. */
  logDeviceConsole(log: { level: ClientLogLevel; data: string[]; device?: string }): void {
    this.update({ type: 'client_log', mode: CDP_LOG_MODE, ...log } as TerminalReportableEvent);
  }

  /** Prints a console call made by server code, such as an API route, in the device column. */
  logServerConsole(level: ClientLogLevel, data: unknown[]): void {
    this.#staticDeviceLabels.add(SERVER_LABEL);
    const breakLength = this.messageWidth();
    const text = formatWithOptions(
      { colors: chalk.level > 0, ...(breakLength != null && { breakLength }) },
      ...data
    );
    this.update({
      type: 'client_log',
      mode: SERVER_LOG_MODE,
      level,
      data: [text],
    } as TerminalReportableEvent);
  }

  #labelSource = createSourceLabeler();

  /** Labels a device or other log source, in a color that tells it apart from the others. */
  labelSource(key: string, name: string): string {
    return this.#labelSource(key, name);
  }

  /** Prints a full-width divider that marks an event, such as a reload, in one app or in all. */
  logDivider(message: string, device?: string): void {
    this.#repeatedLog = null;
    this.terminal.log('%s', formatDivider(message, device));
  }

  #consoleDeviceNames: () => string[] = () => [];
  #staticDeviceLabels = new Set<string>();

  setConsoleDevices(getNames: () => string[]): void {
    this.#consoleDeviceNames = getNames;
  }

  /** @returns the width of the device column, or 0 while a single device is the only source. */
  deviceColumnWidth(): number {
    const labels = [...this.#consoleDeviceNames(), ...this.#staticDeviceLabels];
    return labels.length > 1 || this.#staticDeviceLabels.size > 0
      ? Math.max(...labels.map((label) => label.length))
      : 0;
  }

  /**
   * @returns the columns a message has after the device column and level chip, or `undefined` when
   * output is not a terminal, where lines are left unwrapped.
   */
  messageWidth(): number | undefined {
    if (!process.stdout.isTTY) {
      return undefined;
    }
    const deviceColumn = this.deviceColumnWidth();
    const gutter = (deviceColumn && deviceColumn + 1) + ` ${LEVEL_CHIPS.log}  `.length;
    return Math.max(MIN_MESSAGE_WIDTH, process.stdout.columns - gutter);
  }

  #deviceColumnLabel(mode: string | undefined, device: string | undefined): string | null {
    let label = device;
    if (mode !== CDP_LOG_MODE) {
      const name = getPlatformTagForClientLog(mode);
      if (name == null) {
        return null;
      }
      this.#staticDeviceLabels.add(name);
      label = this.#labelSource(`static:${name}`, name);
    }
    if (label == null) {
      return null;
    }
    const width = this.deviceColumnWidth();
    return width
      ? label + ' '.repeat(Math.max(0, width - stripVTControlCharacters(label).length))
      : null;
  }

  shouldFilterBundleEvent(event: TerminalReportableEvent): boolean {
    return 'bundleDetails' in event && event.bundleDetails?.bundleType === 'map';
  }

  /** Print the cache clear message. */
  transformCacheReset(): void {
    logWarning(
      this.terminal,
      chalk`Bundler cache is empty, rebuilding {dim (this may take a minute)}`
    );
  }

  /** One of the first logs that will be printed */
  dependencyGraphLoading(hasReducedPerformance: boolean): void {
    // this.terminal.log('Dependency graph is loading...');
    if (hasReducedPerformance) {
      // Extends https://github.com/facebook/metro/blob/347b1d7ed87995d7951aaa9fd597c04b06013dac/packages/metro/src/lib/TerminalReporter.js#L283-L290
      this.terminal.log(
        chalk.red(
          [
            'Metro is operating with reduced performance.',
            'Fix the problem above and restart Metro.',
          ].join('\n')
        )
      );
    }
  }

  /**
   * Workaround to link build ids to bundling errors.
   * This works because `_logBundleBuildFailed` is called before `_logBundlingError` in synchronous manner.
   * https://github.com/facebook/metro/blob/main/packages/metro/src/Server.js#L939-L945
   */
  _logBundleBuildFailed(buildID: string): void {
    if (isDevServerShuttingDown()) {
      this.cancelBundleBuild(buildID);
      return;
    }
    this.#lastFailedBuildID = buildID;
    const span = this.#bundleSpans.get(buildID);
    if (span?.status) {
      span.status.clear();
      this.#reportFailedBundle(
        `${span.label} ${span.start.entry}`,
        `${span.label} Bundling failed ${span.start.entry}`
      );
    }
    this.#bundleSpans.delete(buildID);
    super._logBundleBuildFailed(buildID);
  }

  /** Clear an active bundle build on shutdown without logging or recording a bundling failure. */
  cancelBundleBuild(buildID: string): void {
    const span = this.#bundleSpans.get(buildID);
    if (span) {
      this.#bundleSpans.delete(buildID);
      span.status?.clear();
    }
    (this as unknown as { _activeBundles?: Map<string, unknown> })._activeBundles?.delete(buildID);
    this.terminal.status(this._getStatusMessage());
  }

  _logBundlingError(error: SnippetError & { [HAS_LOGGED_SYMBOL]?: boolean }): void {
    if (isDevServerShuttingDown()) {
      this.#lastFailedBuildID = undefined;
      return;
    }
    const buildID = this.#lastFailedBuildID ?? null;
    this.#lastFailedBuildID = undefined;
    error[HAS_LOGGED_SYMBOL] = true;
    const importStack = nearestImportStack(error);
    const moduleResolutionError = formatUsingNodeStandardLibraryError(this.serverRoot, error);

    if (moduleResolutionError) {
      const message = maybeAppendCodeFrame(moduleResolutionError, error.message);
      event('bundling:failed', {
        id: buildID,
        error: event.error(error),
        lineNumber: error.lineNumber ?? null,
        column: error.column ?? null,
        importStack: importStack ?? null,
        filename: error.filename ?? null,
        targetModuleName: this.#normalizePath(error.targetModuleName),
        originModulePath: this.#normalizePath(error.originModulePath),
      });

      return this.terminal.log(importStack ? `${message}\n\n${importStack}` : message);
    } else {
      event('bundling:failed', {
        id: buildID,
        error: event.error(error),
        lineNumber: error.lineNumber ?? null,
        column: error.column ?? null,
        importStack: importStack ?? null,
        filename: error.filename ?? null,
        targetModuleName: error.targetModuleName ?? null,
        originModulePath: error.originModulePath ?? null,
      });

      attachImportStackToRootMessage(error, importStack);

      // NOTE(@kitten): Metro drops the stack forcefully when it finds a `SyntaxError`. However,
      // this is really unhelpful, since it prevents debugging Babel plugins or reporting bugs
      // in Babel plugins or a transformer entirely
      if (error.snippet == null && error.stack != null && error instanceof SyntaxError) {
        error.message = error.stack;
        delete error.stack;
      }

      return super._logBundlingError(error);
    }
  }

  #reportFailedBundle(key: string, msg: string) {
    this.#failedBundles.delete(key);
    this.#failedBundles.set(key, msg);
    reportProgramIdle(msg);
  }

  #clearFailedBundle(key: string) {
    if (this.#failedBundles.delete(key)) {
      reportProgramIdle([...this.#failedBundles.values()].at(-1));
    }
  }

  #onClientLog(evt: {
    type: 'client_log';
    level?: ClientLogLevel;
    data: unknown[];
    app?: string | null;
    platform?: string | null;
    mode?: string;
    device?: string;
  }) {
    const { level = 'log' } = evt;
    const metadata = {
      level,
      mode: evt.mode ?? null,
      app: evt.app ?? null,
      platform: evt.platform ?? null,
    };
    // Apply printf-style format substitution (e.g. %s, %d) that browsers handle
    // natively in console methods but Node/Metro terminal logging does not.
    const data = evt.mode === CDP_LOG_MODE ? evt.data : applyConsoleFormatting(evt.data);
    const platformTag = usesDeviceColumn(evt.mode)
      ? this.#deviceColumnLabel(evt.mode, evt.device)
      : getPlatformTagForClientLog(evt.mode);
    if (level === 'warn' || (level as string) === 'error') {
      let hasStack = false;
      const parsed = data.map((msg) => {
        // Quick check to see if an unsymbolicated stack is being logged.
        if (
          typeof msg === 'string' &&
          // Native stack frames use `.bundle//&platform=...`; web stack frames use `.bundle?platform=...`.
          (msg.includes('.bundle//&platform=') || msg.includes('.bundle?platform='))
        ) {
          const stack = parseErrorStringToObject(msg);
          if (stack) {
            hasStack = true;
          }
          return stack ?? msg;
        }
        return msg;
      });

      if (hasStack) {
        (async () => {
          const symbolicating = parsed.map((p) => {
            if (typeof p === 'string') {
              return p;
            } else if (
              p &&
              typeof p === 'object' &&
              'message' in p &&
              typeof p.message === 'string'
            ) {
              return maybeSymbolicateAndFormatJSErrorStackLogAsync(
                this.serverRoot,
                level,
                p as any
              );
            } else {
              return null;
            }
          });

          let usefulStackCount = 0;
          const fallbackIndices: number[] = [];
          const symbolicated = (await Promise.allSettled(symbolicating)).map((s, index) => {
            if (s.status === 'rejected') {
              return parsed[index];
            } else if (!s.value) {
              return parsed[index];
            } else if (typeof s.value === 'string') {
              return s.value;
            } else {
              if (!s.value.isFallback) {
                usefulStackCount++;
              } else if (!(parsed[index] as { message: string }).message) {
                fallbackIndices.push(index);
              }
              return usesDeviceColumn(evt.mode)
                ? s.value.stack.replace(/^\n\n/, '\n')
                : s.value.stack;
            }
          });

          // Using EXPO_DEBUG we can print all stack
          const filtered =
            usefulStackCount && !env.EXPO_DEBUG
              ? symbolicated.filter((_, index) => !fallbackIndices.includes(index))
              : symbolicated;

          event('client_log', { ...metadata, data: symbolicated });
          this.#printClientLog(evt.mode, level, platformTag, filtered);
        })();
        return;
      }
    }

    event('client_log', { ...metadata, data });
    // Overwrite the Metro terminal logging so we can improve the warnings, symbolicate stacks, and inject extra info.
    this.#printClientLog(evt.mode, level, platformTag, data);
  }

  #repeatedLog: RepeatedLog | null = null;

  #printClientLog(
    mode: string | undefined,
    level: ClientLogLevel,
    platformTag: string | null,
    data: unknown[]
  ) {
    const terminal = this.terminal;
    if (!usesDeviceColumn(mode) || isGroupLevel(level)) {
      this.#repeatedLog = null;
      const chip = usesDeviceColumn(mode) ? LEVEL_CHIPS[level] : null;
      printConsoleCallWithChip(terminal.log.bind(terminal), level, chip, platformTag, ...data);
      return;
    }
    if (!(terminal instanceof LiveLineTerminal)) {
      const formatted = formatClientLog(level, platformTag, data, 1);
      if (formatted) {
        terminal.log('%s', formatted.text);
      }
      return;
    }

    const key = JSON.stringify([platformTag, level, data]);
    const previous = this.#repeatedLog;
    if (previous?.key === key) {
      const formatted = formatClientLog(level, platformTag, data, previous.count + 1);
      if (formatted && previous.line.update(formatted.text)) {
        previous.count++;
        return;
      }
    }

    const formatted = formatClientLog(level, platformTag, data, 1);
    if (!formatted) {
      this.#repeatedLog = null;
      return;
    }
    const repeated: RepeatedLog = {
      key,
      count: 1,
      line: terminal.logLive(formatted.text, {
        summary: () => formatRepeatSummary(repeated.count - 1, formatted.messageColumn),
      }),
    };
    this.#repeatedLog = repeated;
  }

  #captureLog(evt: TerminalReportableEvent) {
    switch (evt.type) {
      case 'bundle_build_started': {
        const customTransformOptions = evt.bundleDetails?.customTransformOptions as
          | ExpoCustomTransformOptions
          | undefined;
        const entry =
          typeof customTransformOptions?.dom === 'string' &&
          customTransformOptions.dom.includes(path.sep)
            ? customTransformOptions.dom.replace(/^(\.?\.[\\/])+/, '')
            : this.#normalizePath(evt.bundleDetails.entryFile);
        const label = stripVTControlCharacters(
          getEnvironmentForBuildDetails(evt.bundleDetails) ||
            getPlatformTagForBuildDetails(evt.bundleDetails)
        ).trim();
        this.#bundleSpans.set(evt.buildID, {
          end: event.span(),
          total: 1,
          ratio: 0,
          progressTime: -Infinity,
          start: {
            id: evt.buildID,
            platform: evt.bundleDetails.platform ?? null,
            environment: customTransformOptions?.environment ?? null,
            entry,
          },
          label,
          status:
            this.isExporting || this.shouldFilterBundleEvent(evt)
              ? undefined
              : startProgramStatus({
                  state: 'working',
                  msg: `${label} Bundling ${entry}`,
                  progress: 0,
                }),
        });
        event('bundling:start', {
          id: evt.buildID ?? null,
          platform: evt.bundleDetails.platform ?? null,
          environment: customTransformOptions?.environment ?? null,
          entry,
          bundleType: evt.bundleDetails.bundleType,
          dev: evt.bundleDetails.dev,
          minify: evt.bundleDetails.minify,
        });
        return;
      }
      case 'bundle_transform_progressed': {
        const span = this.#bundleSpans.get(evt.buildID);
        if (span) {
          span.total = evt.totalFileCount;
          span.ratio = calculateBundleProgressRatio(
            evt.transformedFileCount,
            evt.totalFileCount,
            span.ratio
          );
          const now = performance.now();
          if (now - span.progressTime >= PROGRESS_EVENT_INTERVAL_MS) {
            span.progressTime = now;
            span.status?.update({
              state: 'working',
              msg: `${span.label} Bundling ${span.start.entry}`,
              progress: span.ratio * 100,
            });
            event('bundling:progress', {
              id: evt.buildID,
              progress: span.ratio,
              total: evt.totalFileCount,
              current: evt.transformedFileCount,
            });
          }
        }
        return;
      }
      case 'bundle_build_done': {
        const span = this.#bundleSpans.get(evt.buildID);
        if (span) {
          this.#bundleSpans.delete(evt.buildID);
          span.end('bundling:done', { ...span.start, total: span.total });
          span.status?.clear();
          if (span.status) {
            this.#clearFailedBundle(`${span.label} ${span.start.entry}`);
          }
        }
        return;
      }
      case 'resolver_warning':
        return event('server_log', { level: 'warn', data: evt.message });
      case 'worker_stdout_chunk':
      case 'worker_stderr_chunk':
        return event('worker_log', {
          stream: evt.type === 'worker_stdout_chunk' ? 'stdout' : 'stderr',
          data: evt.chunk,
        });
      case 'unstable_server_log':
        return event('server_log', {
          level: evt.level ?? null,
          data: evt.data ?? null,
        });
      case 'client_log':
        // Handled separately: see this.#onClientLog
        return;
      case 'hmr_client_error':
      case 'cache_write_error':
      case 'cache_read_error':
        return event(evt.type, {
          error: event.error(evt.error),
        });
    }
  }

  #normalizePath<T extends string | null>(dest: T | undefined): T | string {
    return dest != null && path.isAbsolute(dest)
      ? path.relative(this.serverRoot, dest)
      : ((dest || null) as T);
  }
}

/**
 * Formats an error where the user is attempting to import a module from the Node.js standard library.
 * Exposed for testing.
 *
 * @param error
 * @returns error message or null if not a module resolution error
 */
export function formatUsingNodeStandardLibraryError(
  serverRoot: string,
  error: SnippetError
): string | null {
  if (!error.message) {
    return null;
  }
  const { targetModuleName, originModulePath } = error;
  if (!targetModuleName || !originModulePath) {
    return null;
  }
  const relativePath = path.relative(serverRoot, originModulePath);

  const DOCS_PAGE_URL =
    'https://docs.expo.dev/workflow/using-libraries/#using-third-party-libraries';

  if (isNodeStdLibraryModule(targetModuleName)) {
    if (originModulePath.includes('node_modules')) {
      return [
        `The package at "${chalk.bold(
          relativePath
        )}" attempted to import the Node standard library module "${chalk.bold(
          targetModuleName
        )}".`,
        `It failed because the native React runtime does not include the Node standard library.`,
        learnMore(DOCS_PAGE_URL),
      ].join('\n');
    } else {
      return [
        `You attempted to import the Node standard library module "${chalk.bold(
          targetModuleName
        )}" from "${chalk.bold(relativePath)}".`,
        `It failed because the native React runtime does not include the Node standard library.`,
        learnMore(DOCS_PAGE_URL),
      ].join('\n');
    }
  }
  return `Unable to resolve "${targetModuleName}" from "${relativePath}"`;
}

export function isNodeStdLibraryModule(moduleName: string): boolean {
  return /^node:/.test(moduleName) || NODE_STDLIB_MODULES.includes(moduleName);
}

/** If the code frame can be found then append it to the existing message.  */
function maybeAppendCodeFrame(message: string, rawMessage: string): string {
  const codeFrame = extractCodeFrame(stripMetroInfo(rawMessage));
  if (codeFrame) {
    message += '\n' + codeFrame;
  }
  return message;
}

/** Extract first code frame presented in the error message */
export function extractCodeFrame(errorMessage: string): string {
  const codeFrameLine = /^(?:\s*(?:>?\s*\d+\s*\||\s*\|).*\n?)+/;
  let wasPreviousLineCodeFrame: boolean | null = null;
  return errorMessage
    .split('\n')
    .filter((line) => {
      if (wasPreviousLineCodeFrame === false) return false;
      const keep = codeFrameLine.test(stripVTControlCharacters(line));
      if (keep && wasPreviousLineCodeFrame === null) wasPreviousLineCodeFrame = true;
      else if (!keep && wasPreviousLineCodeFrame) wasPreviousLineCodeFrame = false;
      return keep;
    })
    .join('\n');
}

/**
 * Remove the Metro cache clearing steps if they exist.
 * In future versions we won't need this.
 * Returns the remaining code frame logs.
 */
export function stripMetroInfo(errorMessage: string): string {
  // Newer versions of Metro don't include the list.
  if (!errorMessage.includes('4. Remove the cache')) {
    return errorMessage;
  }
  const lines = errorMessage.split('\n');
  const index = lines.findIndex((line) => line.includes('4. Remove the cache'));
  if (index === -1) {
    return errorMessage;
  }
  return lines.slice(index + 1).join('\n');
}

/** @returns if the message matches the initial startup log */
function isAppRegistryStartupMessage(body: any[]): boolean {
  return (
    body.length === 1 &&
    (/^Running application "main" with appParams:/.test(body[0]) ||
      /^Running "main" with \{/.test(body[0]))
  );
}

function isGroupLevel(level: ClientLogLevel): boolean {
  return level === 'group' || level === 'groupCollapsed' || level === 'groupEnd';
}

/**
 * Formats a CDP, web or DOM log as `printConsoleCall` does, with a three-letter level chip, its lines
 * wrapped and indented to the message column, and a repeat count badge.
 *
 * @returns `undefined` inside a collapsed group, which prints nothing.
 */
function formatClientLog(
  level: ClientLogLevel,
  platformTag: string | null,
  data: unknown[],
  count: number
): FormattedClientLog | undefined {
  let formatted: FormattedClientLog | undefined;
  const badge = count > 1 ? [formatRepeatBadge(level, count)] : [];
  printConsoleCallWithChip(
    (prefix: string, ...args: unknown[]) => {
      const messageColumn = stripVTControlCharacters(prefix).length + 1;
      const message = utilFormat(prefix, ...args).slice(prefix.length + 1);
      const wrapped = process.stdout.isTTY
        ? wrapLines(message, Math.max(MIN_MESSAGE_WIDTH, process.stdout.columns - messageColumn))
        : message.replace(/ +$/gm, '');
      const text = `${prefix} ${wrapped.replaceAll('\n', '\n' + ' '.repeat(messageColumn))}`;
      formatted = { text, messageColumn };
    },
    level,
    LEVEL_CHIPS[level],
    platformTag,
    ...badge,
    ...data
  );
  return formatted;
}

/**
 * Labels each log source with its name: plain for the first source to log, and in a rotating color
 * for each source after it.
 */
export function createSourceLabeler(): (key: string, name: string) => string {
  const orderByKey = new Map<string, number>();
  return (key, name) => {
    let order = orderByKey.get(key);
    if (order == null) {
      order = orderByKey.size;
      orderByKey.set(key, order);
    }
    if (order === 0) {
      return name;
    }
    return SOURCE_COLORS[(order - 1) % SOURCE_COLORS.length]!(name);
  };
}

function wrapLines(message: string, width: number): string {
  return message
    .split('\n')
    .map((line) =>
      wrapAnsi(line, width, { trim: false }).replace(/ +$/gm, '').replaceAll('\n ', '\n')
    )
    .join('\n');
}

function formatDivider(message: string, device?: string): string {
  const width = Math.min(process.stdout.columns ?? 80, DIVIDER_MAX_WIDTH);
  const prefix = device ? `${device}: ` : '';
  const dashes = Math.max(0, width - ` ${stripVTControlCharacters(prefix)}${message} `.length);
  const left = Math.floor(dashes / 2);
  return chalk.bgAnsi256(DIM_BACKGROUND)(
    chalk.dim('-'.repeat(left) + ' ') +
      (device ? chalk.bold(device) + chalk.dim(': ') : '') +
      chalk.dim(`${message} ` + '-'.repeat(dashes - left))
  );
}

function formatRepeatBadge(level: ClientLogLevel, count: number): string {
  const text = `[x${count}]`;
  const colored =
    level === 'error' ? chalk.red(text) : level === 'warn' ? chalk.yellow(text) : text;
  return chalk.bgAnsi256(DIM_BACKGROUND)(colored);
}

function formatRepeatSummary(repeats: number, messageColumn: number): string | undefined {
  if (repeats > 0) {
    const summary = `↳ repeated ${repeats} more ${repeats === 1 ? 'time' : 'times'}`;
    return ' '.repeat(messageColumn) + chalk.gray(summary);
  }
  return undefined;
}

function isNativeHmrLogMode(mode: string | undefined): boolean {
  return mode !== 'web' && mode !== 'dom' && mode !== SERVER_LOG_MODE && mode !== CDP_LOG_MODE;
}

function usesDeviceColumn(mode: string | undefined): boolean {
  return (
    mode === CDP_LOG_MODE ||
    (env.EXPO_UNSTABLE_CDP_LOGS && (mode === 'web' || mode === 'dom' || mode === SERVER_LOG_MODE))
  );
}

/** Apply printf-style format substitutions (%s, %d, %i, %f, %o, %O) that browsers handle natively */
function applyConsoleFormatting(data: unknown[]): unknown[] {
  if (data.length <= 1 || typeof data[0] !== 'string' || !/%[sdifoO%]/.test(data[0])) {
    return data;
  }
  return [utilFormat(...(data as [string, ...unknown[]]))];
}

/** @returns formatted platform name for a client log event, or null if no prefix should be shown */
function getPlatformTagForClientLog(mode?: string): string | null {
  switch (mode) {
    case 'ios':
      return 'iOS';
    case 'android':
      return 'Android';
    case 'web':
      return 'Web';
    case 'dom':
      return 'DOM';
    case SERVER_LOG_MODE:
      return SERVER_LABEL;
    default:
      return null;
  }
}

/** @returns platform specific tag for a `BundleDetails` object */
function getPlatformTagForBuildDetails(
  bundleDetails?: Pick<BundleDetails, 'platform'> | null
): string {
  const platform = bundleDetails?.platform ?? null;
  if (platform) {
    let formatted: string;
    switch (platform) {
      case 'ios':
        formatted = 'iOS';
        break;
      case 'android':
        formatted = 'Android';
        break;
      case 'web':
        formatted = 'Web';
        break;
      case 'dom':
        formatted = 'DOM';
        break;
      default:
        formatted = platform;
    }
    return `${chalk.bold(formatted)} `;
  }

  return '';
}
/** @returns platform specific tag for a `BundleDetails` object */
function getEnvironmentForBuildDetails(
  bundleDetails?: Pick<BundleDetails, 'platform' | 'customTransformOptions'> | null
): string {
  // Expo CLI will pass `customTransformOptions.environment = 'node'` when bundling for the server.
  const customTransformOptions = bundleDetails?.customTransformOptions as
    | ExpoCustomTransformOptions
    | undefined;
  const env = customTransformOptions?.environment ?? null;
  if (env === 'node') {
    return chalk.bold('λ') + ' ';
  } else if (env === 'react-server') {
    return chalk.bold(`RSC(${getPlatformTagForBuildDetails(bundleDetails).trim()})`) + ' ';
  }

  if (customTransformOptions?.dom && typeof customTransformOptions.dom === 'string') {
    return chalk.bold(`DOM`) + ' ';
  }

  return '';
}
