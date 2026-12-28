import { events, flushEventLogger, type SerializedError } from '2g';
import { AssertionError } from 'assert';
import chalk from 'chalk';
import { execSync } from 'child_process';

import { exit, exception, warn } from '../log';

const ERROR_PREFIX = 'Error: ';

declare module '2g' {
  interface EventRegistry {
    'cli:error': { error: SerializedError };
  }
}

const event = events('cli');

/**
 * General error, formatted as a message in red text when caught by expo-cli (no stack trace is printed). Should be used in favor of `log.error()` in most cases.
 */
export class CommandError extends Error {
  name = 'CommandError';
  readonly isCommandError = true;
  [prop: string]: unknown;

  constructor(
    public code: string,
    message: string = '',
    options?: ErrorOptions
  ) {
    super('', options);
    // If e.toString() was called to get `message` we don't want it to look
    // like "Error: Error:".
    if (message.startsWith(ERROR_PREFIX)) {
      message = message.substring(ERROR_PREFIX.length);
    }

    this.message = message || code;
  }
}

export class AbortCommandError extends CommandError {
  constructor() {
    super('ABORTED', 'Interactive prompt was cancelled.');
  }
}

/**
 * Used to end a CLI process without printing a stack trace in the Expo CLI. Should be used in favor of `process.exit`.
 */
export class SilentError extends CommandError {
  constructor(messageOrError?: string | Error) {
    const message =
      (typeof messageOrError === 'string' ? messageOrError : messageOrError?.message) ??
      'This error should fail silently in the CLI';
    super(
      'SILENT',
      message,
      messageOrError instanceof Error ? { cause: messageOrError } : undefined
    );
    if (typeof messageOrError !== 'string') {
      // forward the props of the incoming error for tests or processes outside of expo-cli that use expo cli internals.
      this.stack = messageOrError?.stack ?? this.stack;
      this.name = messageOrError?.name ?? this.name;
    }
  }
}

export async function logCmdError(error: any): Promise<never> {
  if (!(error instanceof Error)) {
    throw error;
  }
  const { reportProgramResult } = require('./programStatus') as typeof import('./programStatus');
  if (error instanceof AbortCommandError || error instanceof SilentError) {
    if (error instanceof SilentError) {
      reportProgramResult({ state: 'error' });
    }
    // Do nothing, this is used for prompts or other cases that were custom logged.
    await flushEventLogger();
    process.exit(1);
  }
  reportProgramResult({ state: 'error', msg: error.message });
  event('error', { error: event.error(error) });
  await flushEventLogger();
  if (
    error instanceof CommandError ||
    error instanceof AssertionError ||
    error.name === 'ApiV2Error' ||
    error.name === 'ConfigError'
  ) {
    // Print the stack trace in debug mode only.
    if (error instanceof CommandError && typeof error.exitCode === 'number') {
      if (typeof error.signal === 'string') {
        exception(error);
        process.removeAllListeners(error.signal);
        process.kill(process.pid, error.signal);
        exit('', error.exitCode);
      }
      exit(error, error.exitCode);
    }
    exit(error);
  }

  const errorDetails = error.stack ? '\n' + chalk.gray(error.stack) : '';

  exit(chalk.red(error.toString()) + errorDetails);
}

/** This should never be thrown in production. */
export class UnimplementedError extends Error {
  constructor() {
    super('Unimplemented');
    this.name = 'UnimplementedError';
  }
}

/**
 * Add additional information when EMFILE errors are encountered.
 * These errors originate from Metro's FSEventsWatcher due to `fsevents` going over MacOS system limit.
 * Unfortunately, these limits in macOS are relatively low compared to an average React Native project.
 *
 * @see https://github.com/expo/expo/issues/29083
 * @see https://github.com/facebook/metro/issues/834
 * @see https://github.com/fsevents/fsevents/issues/42#issuecomment-62632234
 */
function handleTooManyOpenFileErrors(error: any) {
  // Only enable special logging when running on macOS and are running into the `EMFILE` error
  if ('code' in error && error.code === 'EMFILE' && process.platform === 'darwin') {
    try {
      // Try to recover watchman, if it's not installed this will throw
      execSync('watchman shutdown-server', { stdio: 'ignore' });
      // NOTE(cedric): this both starts the watchman server and resets all watchers
      execSync('watchman watch-del-all', { stdio: 'ignore' });

      warn(
        'Watchman is installed but was likely not enabled when starting Metro, try starting your project again.\nIf this problem persists, follow the troubleshooting guide of Watchman: https://facebook.github.io/watchman/docs/troubleshooting'
      );
    } catch {
      warn(
        `Your macOS system limit does not allow enough watchers for Metro, install Watchman instead. Learn more: https://facebook.github.io/watchman/docs/install`
      );
    }

    exception(error);
    process.exit(1);
  }

  throw error;
}

process.on('uncaughtException', handleTooManyOpenFileErrors);
