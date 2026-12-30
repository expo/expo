import { events } from '2g';
import { vol } from 'memfs';

import { Log } from '../../../../log';
import { CommandError, SilentError } from '../../../../utils/errors';
import * as interactive from '../../../../utils/interactive';
import { DirectBundleCacheDisposedError } from '../DirectBundleCache';
import { MetroTerminalReporter } from '../MetroTerminalReporter';
import {
  DevServerClosedError,
  isDevServerShutdownError,
  runWithDevServerShutdownSignal,
} from '../devServerShutdown';
import { LogBoxLog } from '../log-box/LogBoxLog';
import {
  attachImportStackToRootMessage,
  nearestImportStack,
  likelyContainsCodeFrame,
  dropStackIfContainsCodeFrame,
  logMetroError,
  logMetroErrorAsync,
  logMetroErrorWithStack,
  getErrorOverlayHtmlAsync,
  HAS_LOGGED_SYMBOL,
} from '../metroErrorInterface';

jest.mock('../../../../log');
jest.mock('2g', () => {
  const actual = jest.requireActual('2g');
  const event = Object.assign(jest.fn(), actual.events('metro'));
  return { ...actual, events: Object.assign(() => event, actual.events) };
});
jest.mock('../log-box/LogBoxLog', () => ({
  LogBoxLog: jest.fn(() => ({
    symbolicate: (_type: string, callback: () => void) => callback(),
  })),
}));

interface ErrorWithImportStack extends Error {
  _expoImportStack?: string;
  cause?: ErrorWithImportStack;
}

// `new Error()` is typed as `Error` (whose `cause` is `unknown`), so build the
// loosely-typed test errors through a helper that yields an `ErrorWithImportStack`.
function makeError(message: string): ErrorWithImportStack {
  return new Error(message) as ErrorWithImportStack;
}

describe('attachImportStackToRootMessage', () => {
  it('no change to error', () => {
    const actual = new Error('Test error');
    attachImportStackToRootMessage(actual);

    expect(actual).toEqual(new Error('Test error'));
    expect(actual.stack).toBeDefined();
  });

  it('import from root', () => {
    const actual = makeError('Test error');
    actual._expoImportStack = `
      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`;
    attachImportStackToRootMessage(actual);

    expect(actual.stack).toBeUndefined();
  });

  it('import from root', () => {
    const actual = makeError('Test error');
    actual._expoImportStack = `
      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`;
    attachImportStackToRootMessage(actual);

    expect(actual.message).toEqual(`Test error


      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`);
  });

  it('import from direct cause', () => {
    const actual = makeError('Test error');
    actual.cause = new Error('Direct cause') as ErrorWithImportStack;
    actual.cause._expoImportStack = `
      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`;
    attachImportStackToRootMessage(actual);

    expect(actual.message).toEqual(`Test error


      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`);
  });

  it('import from cause chain', () => {
    const actual = makeError('Test error');
    actual.cause = new Error('Direct cause') as ErrorWithImportStack;
    actual.cause.cause = new Error('Indirect cause') as ErrorWithImportStack;
    actual.cause.cause._expoImportStack = `
      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`;
    attachImportStackToRootMessage(actual);

    expect(actual.message).toEqual(`Test error


      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`);
  });

  it('import from nearest cause in chain', () => {
    const actual = makeError('Test error');
    actual.cause = new Error('Direct cause') as ErrorWithImportStack;
    actual.cause.cause = new Error('Indirect cause') as ErrorWithImportStack;
    actual.cause.cause.cause = new Error('Another indirect cause') as ErrorWithImportStack;
    actual.cause.cause._expoImportStack = `
      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`;
    actual.cause.cause.cause._expoImportStack = `
      Import stack:
        hooks/hooks/useApples.ts
        | import "not-existing-module-2"`;
    attachImportStackToRootMessage(actual);

    expect(actual.message).toEqual(`Test error


      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`);
  });
});

describe('nearestImportStack', () => {
  it('returns undefined for non-error', () => {
    expect(nearestImportStack('not an error')).toBeUndefined();
  });

  it('returns undefined when no import stack exists', () => {
    expect(nearestImportStack(new Error('Test error'))).toBeUndefined();
  });

  it('returns import stack from root error', () => {
    const error = makeError('Test error');
    error._expoImportStack = `
      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`;

    expect(nearestImportStack(error)).toEqual(`
      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`);
  });

  it('returns import stack from direct cause', () => {
    const error = makeError('Test error');
    error.cause = new Error('Direct cause') as ErrorWithImportStack;
    error.cause._expoImportStack = `
      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`;

    expect(nearestImportStack(error)).toEqual(`
      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`);
  });

  it('returns import stack from deeper in cause chain', () => {
    const error = makeError('Test error');
    error.cause = new Error('Direct cause') as ErrorWithImportStack;
    error.cause.cause = new Error('Indirect cause') as ErrorWithImportStack;
    error.cause.cause._expoImportStack = `
      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`;

    expect(nearestImportStack(error)).toEqual(`
      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`);
  });

  it('returns import stack from nearest cause in chain', () => {
    const error = makeError('Test error');
    error.cause = new Error('Direct cause') as ErrorWithImportStack;
    error.cause.cause = new Error('Indirect cause') as ErrorWithImportStack;
    error.cause.cause._expoImportStack = `
      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`;

    // Add another cause with an import stack that should be ignored
    error.cause.cause.cause = new Error('Another indirect cause') as ErrorWithImportStack;
    error.cause.cause.cause._expoImportStack = `
      Import stack:
        hooks/hooks/useApples.ts
        | import "not-existing-module-2"`;

    expect(nearestImportStack(error)).toEqual(`
      Import stack:
        hooks/hooks/useBananas.ts
        | import "not-existing-module"`);
  });
});

describe('likelyContainsCodeFrame', () => {
  it('returns false for undefined', () => {
    expect(likelyContainsCodeFrame(undefined)).toBe(false);
  });

  it('returns false for empty string', () => {
    expect(likelyContainsCodeFrame('')).toBe(false);
  });

  it('returns false for non-code frame message', () => {
    expect(likelyContainsCodeFrame('This is a regular error message')).toBe(false);
  });

  it('returns true for code frame message', () => {
    expect(
      likelyContainsCodeFrame(`
SyntaxError: hooks/useBananas.ts: Unexpected token (3:9)

  2 | import { FruitLabelPrefix } from './useFruit';
> 3 | import { [] } from './useFruit';
    |          ^
  4 |
  5 | export function useBananas() {
    `)
    ).toBe(true);
  });

  it('returns true for code frame with ANSI colors', () => {
    expect(
      likelyContainsCodeFrame(`
\x1b[31mSyntaxError: hooks/useBananas.ts: Unexpected token (3:9)\x1b[0m

\x1b[90m  2 |\x1b[0m import { FruitLabelPrefix } from './useFruit';
\x1b[31m> 3 |\x1b[0m import { [] } from './useFruit';
\x1b[31m    |\x1b[0m          \x1b[31m^\x1b[0m
\x1b[90m  4 |\x1b[0m
\x1b[90m  5 |\x1b[0m export function useBananas() {
      `)
    ).toBe(true);
  });
});

describe('dropStackIfContainsCodeFrame', () => {
  it('keeps stack if no code frame', () => {
    const error = new Error('This is a regular error message');
    const originalStack = error.stack;
    dropStackIfContainsCodeFrame(error);
    expect(error.stack).toEqual(originalStack);
  });

  it('drops stack if code frame is present', () => {
    const error = new Error(`
\x1b[31mSyntaxError: hooks/useBananas.ts: Unexpected token (3:9)\x1b[0m

\x1b[90m  2 |\x1b[0m import { FruitLabelPrefix } from './useFruit';
\x1b[31m> 3 |\x1b[0m import { [] } from './useFruit';
\x1b[31m    |\x1b[0m          \x1b[31m^\x1b[0m
\x1b[90m  4 |\x1b[0m
\x1b[90m  5 |\x1b[0m export function useBananas() {
      `);
    dropStackIfContainsCodeFrame(error);
    expect(error.stack).toBeUndefined();
  });
});

describe('logMetroError', () => {
  it.each([
    ['bundle', true],
    ['bundle', false],
    ['map', true],
    ['map', false],
  ] as const)('preserves %s lifecycle events with interactive=%s', (bundleType, isInteractive) => {
    const event = events('metro');
    const span = jest.spyOn(event, 'span').mockReturnValue(event);
    const terminalMode = jest.spyOn(interactive, 'isInteractive').mockReturnValue(isInteractive);
    const reporter = new MetroTerminalReporter('/app', {
      log: jest.fn(),
      status: jest.fn(),
      persistStatus: jest.fn(),
    } as any);
    const error = Object.assign(new Error('bundle failed'), { [HAS_LOGGED_SYMBOL]: true });
    const start = (buildID: string) =>
      reporter.update({
        type: 'bundle_build_started',
        buildID,
        bundleDetails: {
          entryFile: '/app/index.js',
          platform: 'web',
          bundleType,
          dev: true,
          minify: false,
          customResolverOptions: {},
          customTransformOptions: {},
        },
        isPrefetch: false,
      });
    try {
      start('first');
      start('second');
      reporter.update({
        type: 'bundle_transform_progressed',
        buildID: 'second',
        transformedFileCount: 2,
        totalFileCount: 5,
      });
      reporter.update({ type: 'bundle_build_failed', buildID: 'first' });
      reporter.update({ type: 'bundling_error', error });
      reporter.update({ type: 'bundle_build_done', buildID: 'second' });
      reporter.update({ type: 'bundle_build_done', buildID: 'second' });
      start('third');
      reporter.update({ type: 'bundle_build_failed', buildID: 'third' });
      reporter.update({ type: 'bundling_error', error });
      reporter.update({ type: 'bundling_error', error: new Error('HMR failed') });

      expect(
        jest.mocked(event).mock.calls.map(([name, data]) => [name, 'id' in data && data.id])
      ).toEqual([
        ['bundling:start', 'first'],
        ['bundling:start', 'second'],
        ['bundling:progress', 'second'],
        ['bundling:failed', 'first'],
        ['bundling:done', 'second'],
        ['bundling:start', 'third'],
        ['bundling:failed', 'third'],
        ['bundling:failed', null],
      ]);
      expect(event).toHaveBeenCalledWith(
        'bundling:done',
        expect.objectContaining({ id: 'second', total: 5 })
      );
    } finally {
      span.mockRestore();
      terminalMode.mockRestore();
    }
  });

  it.each([{}, { targetModuleName: 'fs', originModulePath: '/app/index.js' }])(
    'does not repeat a reported bundling error: %j',
    async (details) => {
      const error = Object.assign(new Error('bundle failed'), details);
      const terminal = { log: jest.fn() };
      const reporter = new MetroTerminalReporter('/app', terminal as any);
      reporter._logBundlingError(error);
      await logMetroError('/app', { error });
      await logMetroErrorWithStack('/app', { error, stack: [] });
      expect(events('metro')).toHaveBeenCalledTimes(1);
      expect(events('metro')).toHaveBeenCalledWith('bundling:failed', expect.any(Object));
      expect(terminal.log).toHaveBeenCalledTimes(1);
      expect(Log.log).not.toHaveBeenCalled();
      expect(LogBoxLog).not.toHaveBeenCalled();
    }
  );

  it('does not repeat a formatted error but still generates its overlay', async () => {
    vol.fromJSON({
      '/app/package.json': '{}',
      '/app/node_modules/expo-router/_error.js': 'module.exports = {};',
    });
    try {
      const error = new Error('render failed');
      await logMetroErrorWithStack('/app', { error, stack: [] });
      await logMetroErrorAsync({ projectRoot: '/app', error });
      const html = await getErrorOverlayHtmlAsync({
        projectRoot: '/app',
        routerRoot: 'app',
        error,
      });
      expect(events('metro')).toHaveBeenCalledTimes(1);
      expect(Log.log).toHaveBeenCalledTimes(4);
      expect(html).toContain('_expo-static-error');
      expect(html).toContain('<script src="/node_modules/expo-router/_error.bundle?');
      expect(vol.existsSync('/app/.expo/static-tmp')).toBe(false);
    } finally {
      vol.reset();
    }
  });

  it('symbolicates server bundle frames inside node_modules', async () => {
    const error = new Error('fake-lib: failed during module init');
    error.stack = [
      'Error: fake-lib: failed during module init',
      '    at initializeLibrary (/app/node_modules/@expo/router-server/node/render.js.bundle?platform=web&dev=true:128083:11)',
    ].join('\n');

    await logMetroError('/app', { error });

    expect(LogBoxLog).toHaveBeenCalledWith(
      expect.objectContaining({
        stack: [expect.objectContaining({ methodName: 'initializeLibrary', lineNumber: 128083 })],
      })
    );
  });

  it('normalizes non-object errors and non-string stack fields without throwing in logMetroError', async () => {
    await expect(logMetroError('/app', { error: 'raw string rejection' })).resolves.toBeUndefined();
    expect(LogBoxLog).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.objectContaining({ content: 'raw string rejection' }),
      })
    );

    const plainError: Record<string | symbol, unknown> = { status: 404, stack: 5 };
    await expect(logMetroError('/app', { error: plainError })).resolves.toBeUndefined();
    expect(LogBoxLog).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.objectContaining({ content: expect.stringContaining('status: 404') }),
        stack: [],
      })
    );
    // Keep HAS_LOGGED_SYMBOL writable so other reporters can still assign it
    expect(() => {
      plainError[HAS_LOGGED_SYMBOL] = true;
    }).not.toThrow();

    await logMetroErrorAsync({ projectRoot: '/app', error: { status: 404 } as any });
    expect(LogBoxLog).toHaveBeenLastCalledWith(
      expect.objectContaining({
        message: expect.objectContaining({ content: '{ status: 404 }' }),
      })
    );
  });

  it('suppresses logging and overlay work during dev server shutdown or for disposed errors', async () => {
    const shutdownController = new AbortController();
    shutdownController.abort();

    // 1. Inside an aborted shutdown signal scope, even a plain error without cause is suppressed
    const unrelatedError = new Error('wrapped without cause');
    await runWithDevServerShutdownSignal(shutdownController.signal, async () => {
      await logMetroError('/app', { error: unrelatedError });
      await logMetroErrorWithStack('/app', { error: unrelatedError, stack: [] });
      await logMetroErrorAsync({ projectRoot: '/app', error: unrelatedError });
      const html = await getErrorOverlayHtmlAsync({
        projectRoot: '/app',
        routerRoot: 'app',
        error: unrelatedError,
      });
      expect(html).toBe('');
    });

    // 2. Outside HTTP, DevServerClosedError, DirectBundleCacheDisposedError, and cause-wrapped errors are suppressed
    const closed = new DevServerClosedError();
    const disposed = new DirectBundleCacheDisposedError();
    const wrappedClosed = new CommandError('API_ROUTE', 'failed', { cause: closed });
    const wrappedCommand = new CommandError('API_ROUTE', 'failed', { cause: disposed });
    const wrappedSilent = new SilentError(disposed);
    for (const error of [closed, disposed, wrappedClosed, wrappedCommand, wrappedSilent]) {
      expect(isDevServerShutdownError(error)).toBe(true);
      await logMetroError('/app', { error });
      await logMetroErrorWithStack('/app', { error, stack: [] });
      await logMetroErrorAsync({ projectRoot: '/app', error });
      await expect(
        getErrorOverlayHtmlAsync({ projectRoot: '/app', routerRoot: 'app', error })
      ).resolves.toBe('');
    }

    // 3. Cyclic cause chains terminate safely without throwing
    const cyclicA = new Error('a') as Error & { cause?: unknown };
    const cyclicB = new Error('b') as Error & { cause?: unknown };
    cyclicA.cause = cyclicB;
    cyclicB.cause = cyclicA;
    expect(isDevServerShutdownError(cyclicA)).toBe(false);

    expect(Log.log).not.toHaveBeenCalled();
    expect(LogBoxLog).not.toHaveBeenCalled();
    expect(events('metro')).not.toHaveBeenCalled();

    // 4. MetroTerminalReporter suppresses bundle_build_failed and bundling_error during shutdown
    const terminal = { log: jest.fn(), status: jest.fn(), persistStatus: jest.fn() };
    const reporter = new MetroTerminalReporter('/app', terminal as any);
    reporter.update({
      type: 'bundle_build_started',
      buildID: 'shutdown-build',
      bundleDetails: {
        entryFile: '/app/index.js',
        platform: 'web',
        bundleType: 'bundle',
        dev: true,
        minify: false,
        customResolverOptions: {},
        customTransformOptions: {},
      },
      isPrefetch: false,
    });
    jest.mocked(events('metro')).mockClear();

    runWithDevServerShutdownSignal(shutdownController.signal, () => {
      reporter.update({ type: 'bundle_build_failed', buildID: 'shutdown-build' });
      reporter.update({ type: 'bundling_error', error: new Error('Metro ended') });
    });

    expect((reporter as any)._activeBundles.size).toBe(0);
    expect(terminal.log).not.toHaveBeenCalled();
    expect(events('metro')).not.toHaveBeenCalled();
  });
});
