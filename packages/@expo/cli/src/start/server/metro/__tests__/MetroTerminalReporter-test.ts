import type { Terminal } from '@expo/metro/metro-core';
import chalk from 'chalk';
import { format, stripVTControlCharacters } from 'node:util';

import { stripAnsi } from '../../../../utils/ansi';
import {
  maybeSymbolicateAndFormatJSErrorStackLogAsync,
  parseErrorStringToObject,
} from '../../serverLogLikeMetro';
import { LiveLineTerminal } from '../LiveLineTerminal';
import {
  createSourceLabeler,
  event,
  extractCodeFrame,
  formatUsingNodeStandardLibraryError,
  isNodeStdLibraryModule,
  MetroTerminalReporter,
  stripMetroInfo,
} from '../MetroTerminalReporter';
import type { BundleDetails } from '../TerminalReporter.types';
import { createFakePipeStream, createFakeTTYStream } from './fixtures/fakeTerminalStream';
import {
  LOG_ERROR_TEXT_STRINGS_MUST_WRAPPED_SDK_52,
  LOG_ERROR_TEXT_STRINGS_MUST_WRAPPED_SDK_54,
  LOG_MULTIPLE_ERRORS_AND_OTHER_VALUES_SDK_54,
} from './fixtures/terminal-logs';

const asBundleDetails = (value: any) => value as BundleDetails;
const DARK_BLOCK_CHAR = '\u2593';
const LIGHT_BLOCK_CHAR = '\u2591';

jest.useFakeTimers();

jest.mock('2g', () => {
  const actual = jest.requireActual('2g');
  return {
    ...actual,
    events: Object.assign(
      (category: string) => Object.assign(jest.fn(), actual.events(category)),
      actual.events
    ),
  };
});

const mockIsInteractive = jest.fn(() => false);
jest.mock('../../../../utils/interactive', () => ({
  isInteractive: () => mockIsInteractive(),
  shouldReduceLogs: () => false,
}));

jest.mock('../../serverLogLikeMetro', () => {
  const original = jest.requireActual('../../serverLogLikeMetro');
  return {
    ...original,
    parseErrorStringToObject: jest.fn(original.parseErrorStringToObject),
    maybeSymbolicateAndFormatJSErrorStackLogAsync: jest.fn(),
  };
});

describe('symbolicate React stacks', () => {
  beforeAll(() => {
    process.env.EXPO_UNSTABLE_CDP_LOGS = '0';
  });

  afterAll(() => {
    delete process.env.EXPO_UNSTABLE_CDP_LOGS;
  });

  const buildID = '1';

  const terminal = {
    // Only the bare minimum to pass the tests.
    log: jest.fn(),
    persistStatus: jest.fn(),
    status: jest.fn(),
    flush: jest.fn(),
    // `_update` is a private member of `Terminal`, so it must be added explicitly.
    _update: jest.fn(),
  } satisfies Partial<Terminal> & { _update: jest.Mock };

  const reporter = new MetroTerminalReporter('/', terminal as any);
  reporter._getElapsedTime = jest.fn(() => BigInt(100));
  reporter._bundleTimers.set(buildID, BigInt(0));

  beforeEach(() => {
    terminal.log.mockReset();
  });

  it(`should symbolicate a react error stack - SDK 52 style`, async () => {
    let parsedError: any;
    jest
      .mocked(maybeSymbolicateAndFormatJSErrorStackLogAsync)
      .mockImplementationOnce((_projectRoot, _level, error) => {
        parsedError = error;
        return Promise.resolve({
          isFallback: false,
          stack: '\n\n  at App.js:1:1\n  at index.js:2:2',
        });
      });

    reporter._log(LOG_ERROR_TEXT_STRINGS_MUST_WRAPPED_SDK_52 as any);
    expect(parseErrorStringToObject).toHaveBeenCalledWith(
      expect.stringMatching(
        /http:\/\/192.168.1.245:8081\/packages\/expo-router\/entry.bundle\/\/&platform=ios/
      )
    );

    expect(maybeSymbolicateAndFormatJSErrorStackLogAsync).toHaveBeenCalledTimes(1);

    expect(parsedError.message).toEqual(
      'Warning: Text strings must be rendered within a <Text> component.'
    );
    expect(parsedError.stack[1]).toEqual({
      arguments: [],
      column: 42,
      file: 'http://192.168.1.245:8081/packages/expo-router/entry.bundle//&platform=ios&dev=true&hot=false&lazy=true&transform.engine=hermes&transform.bytecode=1&transform.routerRoot=__e2e__%2Fstatic-rendering%2Fapp&unstable_transformProfile=hermes-stable',
      lineNumber: 62489,
      methodName: 'View',
    });

    // Wait for mocked symbolication promise to resolve.
    await jest.runAllTimersAsync();

    expect(terminal.log).toHaveBeenCalledTimes(1);
    expect(stripVTControlCharacters(terminal.log.mock.calls[0].join(''))).toMatchInlineSnapshot(`
" ERROR 

  at App.js:1:1
  at index.js:2:2"
`);
  });

  it(`should symbolicate a react error stack - SDK 54 style`, async () => {
    const parsedErrorsSentToSymbolication: any[] = [];
    jest
      .mocked(maybeSymbolicateAndFormatJSErrorStackLogAsync)
      .mockImplementationOnce((_projectRoot, _level, error) => {
        parsedErrorsSentToSymbolication.push(error);
        return Promise.resolve({
          isFallback: false,
          stack: '\n\n  at App.js:1:1\n  at index.js:2:2',
        });
      })
      .mockImplementationOnce((_projectRoot, _level, error) => {
        parsedErrorsSentToSymbolication.push(error);
        return Promise.resolve({
          isFallback: false,
          stack: '\n\n  at App2.js:1:1\n  at index2.js:2:2',
        });
      });

    reporter._log(LOG_ERROR_TEXT_STRINGS_MUST_WRAPPED_SDK_54 as any);
    expect(parseErrorStringToObject).toHaveBeenCalledWith(
      expect.stringMatching(
        /http:\/\/localhost:8081\/packages\/expo-router\/entry.bundle\/\/&platform=ios/
      )
    );

    expect(maybeSymbolicateAndFormatJSErrorStackLogAsync).toHaveBeenCalledTimes(2);

    // Only data string items containing a stack should be sent for symbolication.
    expect(parsedErrorsSentToSymbolication).toHaveLength(2);
    expect(parsedErrorsSentToSymbolication[0].message).toEqual('');
    expect(parsedErrorsSentToSymbolication[0].stack[2]).toEqual({
      arguments: [],
      column: 66,
      file: 'http://localhost:8081/packages/expo-router/entry.bundle//&platform=ios&dev=true&lazy=true&minify=false&inlineSourceMap=false&modulesOnly=false&runModule=true&excludeSource=true&sourcePaths=url-server&app=com.expo.routere2e&transform.routerRoot=__e2e__%2Fstatic-rendering%2Fapp&transform.engine=hermes&transform.bytecode=1&unstable_transformProfile=hermes-stable',
      lineNumber: 5517,
      methodName: '_construct',
    });
    expect(parsedErrorsSentToSymbolication[1].message).toEqual('');
    expect(parsedErrorsSentToSymbolication[1].stack[1]).toEqual({
      arguments: [],
      column: 72,
      file: 'http://localhost:8081/packages/expo-router/entry.bundle//&platform=ios&dev=true&lazy=true&minify=false&inlineSourceMap=false&modulesOnly=false&runModule=true&excludeSource=true&sourcePaths=url-server&app=com.expo.routere2e&transform.routerRoot=__e2e__%2Fstatic-rendering%2Fapp&transform.engine=hermes&transform.bytecode=1&unstable_transformProfile=hermes-stable',
      lineNumber: 63388,
      methodName: 'View',
    });

    await jest.runAllTimersAsync();

    expect(terminal.log).toHaveBeenCalledTimes(1);
    expect(stripVTControlCharacters(terminal.log.mock.calls[0].join(''))).toMatchInlineSnapshot(`
" ERROR Text strings must be rendered within a <Text> component.

  at App.js:1:1
  at index.js:2:2

  at App2.js:1:1
  at index2.js:2:2"
`);
  });

  it('should symbolicate a web error stack', async () => {
    let parsedError: any;
    jest
      .mocked(maybeSymbolicateAndFormatJSErrorStackLogAsync)
      .mockImplementationOnce((_projectRoot, _level, error) => {
        parsedError = error;
        return Promise.resolve({
          isFallback: false,
          stack: '\n\n  at app/index.tsx:1:1',
        });
      });

    reporter._log({
      type: 'client_log',
      level: 'error',
      data: [
        '[Error: Hello]',
        'Error: Hello\n    at Page (http://localhost:8081/packages/expo-router/entry.bundle?platform=web&dev=true&hot=false:123:45)',
      ],
      mode: 'web',
    } as any);

    expect(parseErrorStringToObject).toHaveBeenCalledWith(
      expect.stringContaining('/packages/expo-router/entry.bundle?platform=web')
    );
    expect(maybeSymbolicateAndFormatJSErrorStackLogAsync).toHaveBeenCalledTimes(1);
    expect(parsedError.stack[0]).toEqual({
      arguments: [],
      column: 44,
      file: 'http://localhost:8081/packages/expo-router/entry.bundle?platform=web&dev=true&hot=false',
      lineNumber: 123,
      methodName: 'Page',
    });

    await jest.runAllTimersAsync();

    expect(terminal.log).toHaveBeenCalledTimes(1);
    expect(stripVTControlCharacters(terminal.log.mock.calls[0].join(''))).toMatchInlineSnapshot(`
"Web  ERROR [Error: Hello]

  at app/index.tsx:1:1"
`);
  });

  it(`should symbolicate multiple errors stacks - SDK 54 style`, async () => {
    jest
      .mocked(maybeSymbolicateAndFormatJSErrorStackLogAsync)
      .mockResolvedValueOnce({
        // First error in console.error call
        isFallback: false,
        stack: '\n\n  at App.js:1:1\n  at index.js:2:2',
      })
      .mockResolvedValueOnce({
        // Second error in console.error call
        isFallback: false,
        stack: '\n\n  at App2.js:1:1\n  at index2.js:2:2',
      })
      .mockResolvedValueOnce({
        // Owner stack generated for the call
        isFallback: false,
        stack: '\n\n  at App3.js:1:1\n  at index3.js:2:2',
      });

    reporter._log(LOG_MULTIPLE_ERRORS_AND_OTHER_VALUES_SDK_54 as any);
    await jest.runAllTimersAsync();

    expect(terminal.log).toHaveBeenCalledTimes(1);
    expect(stripVTControlCharacters(terminal.log.mock.calls[0].join(''))).toMatchInlineSnapshot(`
" ERROR [Error: Err1][Error: Err2]String

  at App.js:1:1
  at index.js:2:2

  at App2.js:1:1
  at index2.js:2:2

  at App3.js:1:1
  at index3.js:2:2"
`);
  });

  it(`shows the stack of a thrown error when all of its frames are collapsed`, async () => {
    jest
      .mocked(maybeSymbolicateAndFormatJSErrorStackLogAsync)
      .mockResolvedValueOnce({
        isFallback: true,
        stack: '\n\n  at fromImport (useScreens.js:189)',
      })
      .mockResolvedValueOnce({
        isFallback: false,
        stack: '\n\n  at Layout (_layout.tsx:4:10)',
      });

    reporter._log({
      type: 'client_log',
      level: 'error',
      data: [
        '[TypeError: Cannot read property of undefined]',
        'TypeError: Cannot read property of undefined\n    at fromImport (http://localhost:8081/node_modules/expo-router/entry.bundle//&platform=ios:1:1)',
        '\n    at Layout (http://localhost:8081/node_modules/expo-router/entry.bundle//&platform=ios:2:2)',
      ],
      mode: 'NOBRIDGE',
    } as any);
    await jest.runAllTimersAsync();

    expect(stripVTControlCharacters(terminal.log.mock.calls[0].join(''))).toMatchInlineSnapshot(`
" ERROR [TypeError: Cannot read property of undefined]

  at fromImport (useScreens.js:189)

  at Layout (_layout.tsx:4:10)"
`);
  });

  it(`hides the collapsed stack of a log call when another stack has visible frames`, async () => {
    jest
      .mocked(maybeSymbolicateAndFormatJSErrorStackLogAsync)
      .mockResolvedValueOnce({
        isFallback: true,
        stack: '\n\n  at warn (VirtualizedList.js:1:1)',
      })
      .mockResolvedValueOnce({
        isFallback: false,
        stack: '\n\n  at NestedList (nested-list.tsx:8:7)',
      });

    reporter._log({
      type: 'client_log',
      level: 'error',
      app: 'dev.example',
      platform: 'ios',
      data: [
        'VirtualizedLists should never be nested inside plain ScrollViews',
        '\n    at warn (http://localhost:8081/node_modules/expo-router/entry.bundle//&platform=ios:1:1)',
        '\n    at NestedList (http://localhost:8081/node_modules/expo-router/entry.bundle//&platform=ios:2:2)',
      ],
      mode: 'NOBRIDGE',
    } as any);
    await jest.runAllTimersAsync();

    expect(event).toHaveBeenCalledWith(
      'client_log',
      expect.objectContaining({ app: 'dev.example', platform: 'ios' })
    );
    expect(stripVTControlCharacters(terminal.log.mock.calls[0].join(''))).toMatchInlineSnapshot(`
" ERROR VirtualizedLists should never be nested inside plain ScrollViews

  at NestedList (nested-list.tsx:8:7)"
`);
  });
});

describe('client log platform prefix and format substitution', () => {
  beforeAll(() => {
    process.env.EXPO_UNSTABLE_CDP_LOGS = '0';
  });

  afterAll(() => {
    delete process.env.EXPO_UNSTABLE_CDP_LOGS;
  });

  const terminal = {
    log: jest.fn(),
    persistStatus: jest.fn(),
    status: jest.fn(),
    flush: jest.fn(),
    // `_update` is a private member of `Terminal`, so it must be added explicitly.
    _update: jest.fn(),
  } satisfies Partial<Terminal> & { _update: jest.Mock };

  const reporter = new MetroTerminalReporter('/', terminal as any);

  beforeEach(() => {
    terminal.log.mockReset();
  });

  it('distinguishes identical HMR errors from the same app on different platforms', () => {
    for (const platform of ['ios', 'android']) {
      reporter._log({
        type: 'client_log',
        level: 'error',
        data: ['Oops'],
        app: 'dev.example',
        platform,
      });
    }
    reporter._log({ type: 'client_log', level: 'error', data: ['Oops'] });

    expect(jest.mocked(event).mock.calls).toEqual([
      ['client_log', expect.objectContaining({ app: 'dev.example', platform: 'ios' })],
      ['client_log', expect.objectContaining({ app: 'dev.example', platform: 'android' })],
      ['client_log', expect.objectContaining({ app: null, platform: null })],
    ]);
  });

  it(`prefixes web client logs with "Web"`, () => {
    reporter._log({
      type: 'client_log',
      level: 'log',
      data: ['hello world'],
      mode: 'web',
    } as any);

    expect(terminal.log).toHaveBeenCalledTimes(1);
    const output = stripVTControlCharacters(terminal.log.mock.calls[0].join(''));
    expect(output).toMatch(/^Web /);
    expect(output).toContain('LOG');
    expect(output).toContain('hello world');
  });

  it(`does not prefix native client logs (NOBRIDGE)`, () => {
    reporter._log({
      type: 'client_log',
      level: 'log',
      data: ['hello world'],
      mode: 'NOBRIDGE',
    } as any);

    expect(terminal.log).toHaveBeenCalledTimes(1);
    const output = stripVTControlCharacters(terminal.log.mock.calls[0].join(''));
    expect(output).not.toMatch(/^(Web|iOS|Android) /);
    expect(output).toContain('LOG');
  });

  it(`does not prefix client logs without mode`, () => {
    reporter._log({
      type: 'client_log',
      level: 'log',
      data: ['hello world'],
    } as any);

    expect(terminal.log).toHaveBeenCalledTimes(1);
    const output = stripVTControlCharacters(terminal.log.mock.calls[0].join(''));
    expect(output).not.toMatch(/^(Web|iOS|Android) /);
  });

  it(`applies printf-style %s format substitution`, () => {
    reporter._log({
      type: 'client_log',
      level: 'warn',
      data: ['%s\n\n%s', 'An error occurred.', 'Visit https://react.dev for more info.'],
      mode: 'web',
    } as any);

    expect(terminal.log).toHaveBeenCalledTimes(1);
    const output = stripVTControlCharacters(terminal.log.mock.calls[0].join(''));
    expect(output).not.toContain('%s');
    expect(output).toContain('An error occurred.');
    expect(output).toContain('Visit https://react.dev for more info.');
  });

  it(`does not apply format substitution when first arg has no specifiers`, () => {
    reporter._log({
      type: 'client_log',
      level: 'log',
      data: ['plain message', 'extra arg'],
    } as any);

    expect(terminal.log).toHaveBeenCalledTimes(1);
    const args = terminal.log.mock.calls[0];
    // Both items should be passed through as separate arguments
    expect(args).toContain('plain message');
    expect(args).toContain('extra arg');
  });
});

describe('_getBundleStatusMessage', () => {
  const buildID = '1';
  const reporter = new MetroTerminalReporter('/', {
    log: jest.fn(),
    persistStatus: jest.fn(),
    status: jest.fn(),
    flush: jest.fn(),
  } as any);
  reporter._getElapsedTime = jest.fn(() => BigInt(100));
  reporter._bundleTimers.set(buildID, BigInt(0));

  it(`should format standard progress`, () => {
    expect(
      stripAnsi(
        reporter._getBundleStatusMessage(
          {
            bundleDetails: asBundleDetails({
              entryFile: './index.js',
              platform: 'ios',
              buildID,
            }),
            ratio: 0.5,
            totalFileCount: 100,
            transformedFileCount: 50,
          },
          'in_progress'
        )
      )
    ).toMatchInlineSnapshot(`"iOS ./index.js ▓▓▓▓▓▓▓▓░░░░░░░░ 50.0% ( 50/100)"`);
  });
  it(`should format standard progress for a server invocation`, () => {
    expect(
      stripAnsi(
        reporter._getBundleStatusMessage(
          {
            bundleDetails: asBundleDetails({
              entryFile: './index.js',
              platform: 'ios',
              buildID,
              customTransformOptions: {
                environment: 'node',
              },
            }),
            ratio: 0.5,
            totalFileCount: 100,
            transformedFileCount: 50,
          },
          'in_progress'
        )
      )
    ).toMatchSnapshot();
  });
  it(`should format standard progress for a React Server invocation`, () => {
    const msg = stripAnsi(
      reporter._getBundleStatusMessage(
        {
          bundleDetails: asBundleDetails({
            entryFile: './index.js',
            platform: 'ios',
            buildID,
            customTransformOptions: {
              environment: 'react-server',
            },
          }),
          ratio: 0.5,
          totalFileCount: 100,
          transformedFileCount: 50,
        },
        'in_progress'
      )
    );
    expect(msg).toMatchSnapshot();
    expect(msg).toMatch(/iOS/);
  });
  it(`should format standard progress for a web-based React Server invocation`, () => {
    const msg = stripAnsi(
      reporter._getBundleStatusMessage(
        {
          bundleDetails: asBundleDetails({
            entryFile: './index.js',
            platform: 'web',
            buildID,
            customTransformOptions: {
              environment: 'react-server',
            },
          }),
          ratio: 0.5,
          totalFileCount: 100,
          transformedFileCount: 50,
        },
        'in_progress'
      )
    );
    expect(msg).toMatchSnapshot();
    expect(msg).toMatch(/Web/);
  });

  it(`should format standard progress at 0%`, () => {
    expect(
      stripAnsi(
        reporter._getBundleStatusMessage(
          {
            bundleDetails: asBundleDetails({
              entryFile: './index.js',
              platform: 'android',
              buildID,
            }),
            ratio: 0,
            totalFileCount: 100,
            transformedFileCount: 0,
          },
          'in_progress'
        )
      )
    ).toMatchInlineSnapshot(`"Android ./index.js ░░░░░░░░░░░░░░░░  0.0% (  0/100)"`);
  });
  it(`should format complete loading`, () => {
    expect(
      stripAnsi(
        reporter._getBundleStatusMessage(
          {
            bundleDetails: asBundleDetails({
              entryFile: './index.js',
              platform: 'android',
              buildID,
            }),
            ratio: 1.0,
            totalFileCount: 100,
            transformedFileCount: 100,
          },
          'done'
        )
      )
    ).toMatchInlineSnapshot(`"Android Bundled 0.0ms ./index.js (100 modules)"`);
  });
  it(`should format failed loading`, () => {
    expect(
      stripAnsi(
        reporter._getBundleStatusMessage(
          {
            bundleDetails: asBundleDetails({
              entryFile: './index.js',
              platform: 'android',
              buildID,
            }),
            ratio: 1.0,
            totalFileCount: 100,
            transformedFileCount: 100,
          },
          'failed'
        )
      )
    ).toMatchInlineSnapshot(`"Android Bundling failed 0.0ms ./index.js (100 modules)"`);
  });
});

describe(stripMetroInfo, () => {
  it(`sanitizes`, () => {
    const input = [
      'Unable to resolve module path from /Users/evanbacon/Documents/GitHub/examples/with-apple-auth/App.js: path could not be found within the project or in these directories:',
      '  node_modules',
      '  ../../node_modules',
      '  ../../../../node_modules',
      '',
      'If you are sure the module exists, try these steps:',
      ' 1. Clear watchman watches: watchman watch-del-all',
      ' 2. Delete node_modules and run yarn install',
      " 3. Reset Metro's cache: yarn start --reset-cache",
      ' 4. Remove the cache: rm -rf /tmp/metro-*',
      '\x1B[0m \x1B[90m 77 |\x1B[39m }\x1B[0m',
      '\x1B[0m \x1B[90m 78 |\x1B[39m\x1B[0m',
      '\x1B[0m\x1B[31m\x1B[1m>\x1B[22m\x1B[39m\x1B[90m 79 |\x1B[39m \x1B[36mimport\x1B[39m \x1B[32m"path"\x1B[39m\x1B[33m;\x1B[39m\x1B[0m',
      '\x1B[0m \x1B[90m    |\x1B[39m         \x1B[31m\x1B[1m^\x1B[22m\x1B[39m\x1B[0m',
      '\x1B[0m \x1B[90m 80 |\x1B[39m\x1B[0m',
    ].join('\n');
    expect(stripAnsi(stripMetroInfo(input))).toMatchInlineSnapshot(`
      "  77 | }
        78 |
      > 79 | import "path";
           |         ^
        80 |"
    `);
  });
});

describe(isNodeStdLibraryModule, () => {
  it(`returns true for node standard library modules`, () => {
    for (const moduleName of ['node:fs', 'fs/promises', 'net']) {
      expect(isNodeStdLibraryModule(moduleName)).toBe(true);
    }
  });
  it(`returns false for etc modules`, () => {
    for (const moduleName of ['expo', '@expo/config', 'uuid']) {
      expect(isNodeStdLibraryModule(moduleName)).toBe(false);
    }
  });
});

describe(formatUsingNodeStandardLibraryError, () => {
  it(`formats node standard library error`, () => {
    const format = formatUsingNodeStandardLibraryError('/Users/evanbacon/my-app', {
      message: 'foobar',
      originModulePath: '/Users/evanbacon/my-app/App.js',
      targetModuleName: 'path',
    } as any);
    expect(stripAnsi(format)).toMatchInlineSnapshot(`
      "You attempted to import the Node standard library module "path" from "App.js".
      It failed because the native React runtime does not include the Node standard library.
      Learn more: https://docs.expo.dev/workflow/using-libraries/#using-third-party-libraries"
    `);
  });
});

describe('non-interactive terminal output', () => {
  /**
   * Reproduces the bug where progress bar status lines interleave with "Bundled" log messages
   * in non-TTY mode. In TTY mode, status lines are overwritten in-place by the Terminal class.
   * In non-TTY mode, Terminal.log() writes immediately while Terminal.status() writes through
   * a 3500ms throttle (#writeStatusThrottled), causing progress bars to appear as permanent
   * output between "Bundled" completion messages:
   *
   *   Web Bundled 2967ms node_modules/expo-router/entry.js (964 modules)
   *   Web node_modules/expo-router/entry.js ▓▓▓░░░░░░░░░░░░░ 21.3% ( 97/210)
   *   Web Bundled 1185ms node_modules/expo-router/entry.js (965 modules)
   */

  const buildID1 = 'build-1';
  const buildID2 = 'build-2';
  const entryFile = 'node_modules/expo-router/entry.js';
  const bundleDetails = asBundleDetails({
    entryFile,
    platform: 'web',
    bundleType: 'bundle',
  });

  function createNonInteractiveReporter() {
    const terminal = {
      log: jest.fn(),
      persistStatus: jest.fn(),
      status: jest.fn(),
      flush: jest.fn(),
    } satisfies Partial<Terminal>;

    const reporter = new MetroTerminalReporter('/', terminal as any);
    reporter._getElapsedTime = jest.fn(() => BigInt(2_967_000_000));
    return { reporter, terminal };
  }

  /**
   * Helper that collects the interleaved order of terminal.log and terminal.status calls.
   * Each entry records the call type and stripped content to make assertions readable.
   */
  function collectOutputOrder(terminal: { log: jest.Mock; status: jest.Mock }) {
    const output: { type: 'log' | 'status'; content: string }[] = [];
    terminal.log.mockImplementation((...args: any[]) => {
      output.push({ type: 'log', content: stripAnsi(args.join(' ')) ?? '' });
    });
    terminal.status.mockImplementation((...args: any[]) => {
      const content = stripAnsi(args.join(' '));
      if (content) {
        output.push({ type: 'status', content });
      }
    });
    return output;
  }

  it('progress bar status should not interleave with Bundled log messages', () => {
    const { reporter, terminal } = createNonInteractiveReporter();
    const output = collectOutputOrder(terminal);

    // Simulate first bundle: start → progress → done
    reporter.update({
      type: 'bundle_build_started',
      buildID: buildID1,
      bundleDetails: { ...bundleDetails, buildID: buildID1 },
      isPrefetch: false,
    } as any);

    // Progress updates
    reporter.update({
      type: 'bundle_transform_progressed',
      buildID: buildID1,
      transformedFileCount: 500,
      totalFileCount: 964,
    } as any);

    // First bundle completes
    reporter.update({
      type: 'bundle_build_done',
      buildID: buildID1,
      bundleDetails: { ...bundleDetails, buildID: buildID1 },
    } as any);

    // Second bundle starts immediately (e.g. HMR rebuild)
    reporter.update({
      type: 'bundle_build_started',
      buildID: buildID2,
      bundleDetails: { ...bundleDetails, buildID: buildID2 },
      isPrefetch: false,
    } as any);

    // Progress update for second bundle
    reporter.update({
      type: 'bundle_transform_progressed',
      buildID: buildID2,
      transformedFileCount: 97,
      totalFileCount: 210,
    } as any);

    // Second bundle completes
    reporter._getElapsedTime = jest.fn(() => BigInt(1_185_000_000));
    reporter.update({
      type: 'bundle_build_done',
      buildID: buildID2,
      bundleDetails: { ...bundleDetails, buildID: buildID2 },
    } as any);

    // Extract only the log calls (what gets permanently written in non-TTY mode)
    const logMessages = output.filter((o) => o.type === 'log');

    // Both "Bundled" messages should appear in the logs
    expect(logMessages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ content: expect.stringContaining('Bundled') }),
        expect.objectContaining({ content: expect.stringContaining('Bundled') }),
      ])
    );

    // No progress bar should appear in the log output (progress bars belong only in status)
    for (const msg of logMessages) {
      expect(msg.content).not.toContain(DARK_BLOCK_CHAR);
      expect(msg.content).not.toContain(LIGHT_BLOCK_CHAR);
    }

    // Now check the status calls: in non-TTY mode, these become permanent output.
    // After a bundle completes, the status should not contain progress bars for completed bundles.

    // Find the status call that happens right after the first "Bundled" log
    const firstBundledIndex = output.findIndex(
      (o) => o.type === 'log' && o.content.includes('Bundled')
    );
    const statusAfterFirstBundled = output
      .slice(firstBundledIndex + 1)
      .filter((o) => o.type === 'status');

    // The status after the first "Bundled" should not contain a progress bar for the completed bundle
    for (const msg of statusAfterFirstBundled) {
      // If there's a progress bar, it should only be for bundle 2 (not stale data from bundle 1)
      if (msg.content.includes(DARK_BLOCK_CHAR) || msg.content.includes(LIGHT_BLOCK_CHAR)) {
        // This is the bug: a progress bar status appears in the output stream
        // between the two "Bundled" messages, which in non-TTY mode is permanent output.
        // The status should be empty or suppressed in non-interactive mode.
        expect(msg.content).not.toContain(DARK_BLOCK_CHAR);
      }
    }
  });

  it('_getStatusMessage returns empty string in non-interactive mode', () => {
    const { reporter } = createNonInteractiveReporter();

    // Start a bundle so there's an active bundle
    reporter.update({
      type: 'bundle_build_started',
      buildID: buildID1,
      bundleDetails: { ...bundleDetails, buildID: buildID1 },
      isPrefetch: false,
    } as any);

    // Add some progress
    reporter.update({
      type: 'bundle_transform_progressed',
      buildID: buildID1,
      transformedFileCount: 50,
      totalFileCount: 100,
    } as any);

    // In non-interactive mode, _getStatusMessage() should return empty
    // since status lines can't be overwritten and would produce permanent noise.
    expect(reporter._getStatusMessage()).toBe('');
  });
});

describe('bundling events', () => {
  const buildID = 'build-1';
  const bundleDetails = asBundleDetails({
    buildID,
    entryFile: 'node_modules/expo-router/entry.js',
    platform: 'ios',
    bundleType: 'bundle',
  });

  afterEach(() => jest.restoreAllMocks());

  it('reports the last progress total when a bundle is done', () => {
    const end = jest.fn();
    jest.spyOn(event, 'span').mockReturnValue(end);
    const terminal = { log: jest.fn(), status: jest.fn(), flush: jest.fn() };
    const reporter = new MetroTerminalReporter('/', terminal as any);
    reporter._getElapsedTime = jest.fn(() => BigInt(100_000_000));

    reporter.update({ type: 'bundle_build_started', buildID, bundleDetails } as any);
    // Within one progress event interval, so only the first emits an event
    reporter.update({
      type: 'bundle_transform_progressed',
      buildID,
      transformedFileCount: 1,
      totalFileCount: 5,
    } as any);
    reporter.update({
      type: 'bundle_transform_progressed',
      buildID,
      transformedFileCount: 9,
      totalFileCount: 10,
    } as any);
    reporter.update({ type: 'bundle_build_done', buildID, bundleDetails } as any);

    expect(end).toHaveBeenCalledWith('bundling:done', expect.objectContaining({ total: 10 }));
  });
});

describe('bundling program status', () => {
  const bundleDetails = asBundleDetails({
    entryFile: 'index.js',
    platform: 'ios',
    bundleType: 'bundle',
  });
  const msg = (text: string) => `:msg=${Buffer.from(text).toString('base64')}`;

  beforeEach(() => mockIsInteractive.mockReturnValue(true));
  afterEach(() => {
    mockIsInteractive.mockReturnValue(false);
    jest.restoreAllMocks();
  });

  function createReporter(isExporting?: boolean) {
    const terminal = { log: jest.fn(), status: jest.fn(), flush: jest.fn() };
    const reporter = new MetroTerminalReporter('/', terminal as any, isExporting);
    reporter._getElapsedTime = jest.fn(() => BigInt(100_000_000));
    return reporter;
  }

  function getProgramStatusWrites(write: jest.SpyInstance) {
    return write.mock.calls
      .map(([data]) => String(data))
      .filter((data) => data.startsWith('\x1b]7501;'))
      .map((data) => data.replace(/:id=\d+/, ':id=<id>'));
  }

  it('reports working with progress for each bundle until it is done', () => {
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    const reporter = createReporter();

    reporter.update({ type: 'bundle_build_started', buildID: '1', bundleDetails } as any);
    reporter.update({
      type: 'bundle_transform_progressed',
      buildID: '1',
      transformedFileCount: 5,
      totalFileCount: 10,
    } as any);
    reporter.update({ type: 'bundle_build_done', buildID: '1', bundleDetails } as any);

    expect(getProgramStatusWrites(write)).toEqual([
      `\x1b]7501;state=working:app=expo:progress=0${msg('iOS Bundling index.js')}:id=<id>\x1b\\`,
      `\x1b]7501;state=working:app=expo:progress=25${msg('iOS Bundling index.js')}:id=<id>\x1b\\`,
      `\x1b]7501;state=clear:id=<id>\x1b\\`,
    ]);
  });

  it('reports idle with a message while a bundle fails, until that bundle succeeds again', () => {
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    const reporter = createReporter();
    const androidDetails = { ...bundleDetails, platform: 'android' };

    reporter.update({ type: 'bundle_build_started', buildID: '1', bundleDetails } as any);
    reporter.update({ type: 'bundle_build_failed', buildID: '1' } as any);
    reporter.update({
      type: 'bundle_build_started',
      buildID: '2',
      bundleDetails: androidDetails,
    } as any);
    reporter.update({ type: 'bundle_build_failed', buildID: '2' } as any);
    reporter.update({
      type: 'bundle_build_started',
      buildID: '3',
      bundleDetails: androidDetails,
    } as any);
    reporter.update({
      type: 'bundle_build_done',
      buildID: '3',
      bundleDetails: androidDetails,
    } as any);
    reporter.update({ type: 'bundle_build_started', buildID: '4', bundleDetails } as any);
    reporter.update({ type: 'bundle_build_done', buildID: '4', bundleDetails } as any);

    expect(getProgramStatusWrites(write).filter((data) => data.includes('state=idle'))).toEqual([
      `\x1b]7501;state=idle:app=expo${msg('iOS Bundling failed index.js')}\x1b\\`,
      `\x1b]7501;state=idle:app=expo${msg('Android Bundling failed index.js')}\x1b\\`,
      `\x1b]7501;state=idle:app=expo${msg('iOS Bundling failed index.js')}\x1b\\`,
      `\x1b]7501;state=idle:app=expo\x1b\\`,
    ]);
  });

  it('does not report bundles while exporting', () => {
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    const reporter = createReporter(true);

    reporter.update({ type: 'bundle_build_started', buildID: '1', bundleDetails } as any);
    reporter.update({ type: 'bundle_build_failed', buildID: '1' } as any);

    expect(getProgramStatusWrites(write)).toEqual([]);
  });
});

describe('extractCodeFrame', () => {
  it('extracts code frame from a message', () => {
    const inputMessage = `
Metro error: Unable to resolve module @expo/ui/swift-ui-primitives from /Users/krystofwoldrich/repos/krystofwoldrich/ev-charging-map/app/(tabs)/index.tsx: @expo/ui/swift-ui-primitives could not be found within the project or in these directories:
  node_modules
  33 |
  34 |
> 35 | import { Button, ContextMenu, Host, HStack, Image, TextField, VStack } from "@expo/ui/swift-ui-primitives";
     |                                                                              ^
  36 | // import { Button, ContextMenu, Host, HStack, Image, TextField, VStack } from "@expo/ui/swift-ui";
  37 | import {
  38 |   cornerRadius,
    `;

    const expectedCodeFrame = `  33 |
  34 |
> 35 | import { Button, ContextMenu, Host, HStack, Image, TextField, VStack } from "@expo/ui/swift-ui-primitives";
     |                                                                              ^
  36 | // import { Button, ContextMenu, Host, HStack, Image, TextField, VStack } from "@expo/ui/swift-ui";
  37 | import {
  38 |   cornerRadius,`;

    const actualCodeFrame = extractCodeFrame(inputMessage);
    expect(actualCodeFrame).toBe(expectedCodeFrame);
  });

  it('extracts code frame with ANSI codes', () => {
    const inputMessage = `
Unable to resolve module @expo/ui/swift-ui-primitives from /Users/krystofwoldrich/repos/krystofwoldrich/ev-charging-map/app/(tabs)/index.tsx: @expo/ui/swift-ui-primitives could not be found within the project or in these directories:
  node_modules
\x1b[0m \x1b[90m 33 |\x1b[39m
\x1b[90m 34 |\x1b[39m
\x1b[31m\x1b[1m>\x1b[22m\x1b[39m\x1b[90m 35 |\x1b[39m \x1b[36mimport\x1b[39m { \x1b[33mButton\x1b[39m\x1b[33m,\x1b[39m \x1b[33mContextMenu\x1b[39m\x1b[33m,\x1b[39m \x1b[33mHost\x1b[39m\x1b[33m,\x1b[39m \x1b[33mHStack\x1b[39m\x1b[33m,\x1b[39m \x1b[33mImage\x1b[39m\x1b[33m,\x1b[39m \x1b[33mTextField\x1b[39m\x1b[33m,\x1b[39m \x1b[33mVStack\x1b[39m } \x1b[36mfrom\x1b[39m \x1b[32m"@expo/ui/swift-ui-primitives"\x1b[39m\x1b[33m;\x1b[39m
\x1b[90m    |\x1b[39m                                                                              \x1b[31m\x1b[1m^\x1b[22m\x1b[39m
\x1b[90m 36 |\x1b[39m \x1b[90m// import { Button, ContextMenu, Host, HStack, Image, TextField, VStack } from "@expo/ui/swift-ui";\x1b[39m
\x1b[90m 37 |\x1b[39m \x1b[36mimport\x1b[39m {
\x1b[90m 38 |\x1b[39m   cornerRadius\x1b[33m,\x1b[39m\x1b[0m
    `.trim();

    const expectedCodeFrame = `\x1b[0m \x1b[90m 33 |\x1b[39m
\x1b[90m 34 |\x1b[39m
\x1b[31m\x1b[1m>\x1b[22m\x1b[39m\x1b[90m 35 |\x1b[39m \x1b[36mimport\x1b[39m { \x1b[33mButton\x1b[39m\x1b[33m,\x1b[39m \x1b[33mContextMenu\x1b[39m\x1b[33m,\x1b[39m \x1b[33mHost\x1b[39m\x1b[33m,\x1b[39m \x1b[33mHStack\x1b[39m\x1b[33m,\x1b[39m \x1b[33mImage\x1b[39m\x1b[33m,\x1b[39m \x1b[33mTextField\x1b[39m\x1b[33m,\x1b[39m \x1b[33mVStack\x1b[39m } \x1b[36mfrom\x1b[39m \x1b[32m"@expo/ui/swift-ui-primitives"\x1b[39m\x1b[33m;\x1b[39m
\x1b[90m    |\x1b[39m                                                                              \x1b[31m\x1b[1m^\x1b[22m\x1b[39m
\x1b[90m 36 |\x1b[39m \x1b[90m// import { Button, ContextMenu, Host, HStack, Image, TextField, VStack } from "@expo/ui/swift-ui";\x1b[39m
\x1b[90m 37 |\x1b[39m \x1b[36mimport\x1b[39m {
\x1b[90m 38 |\x1b[39m   cornerRadius\x1b[33m,\x1b[39m\x1b[0m`;

    const actualCodeFrame = extractCodeFrame(inputMessage);
    expect(actualCodeFrame).toBe(expectedCodeFrame);
  });

  it('returns empty string when no code frame is found', () => {
    const inputMessage = `This is a test message without a code frame.`;
    const actualCodeFrame = extractCodeFrame(inputMessage);
    expect(actualCodeFrame).toBeFalsy();
  });

  it('returns empty string for code frame look alike', () => {
    const inputMessage = `This is a test error message 37 | import {`;
    const actualCodeFrame = extractCodeFrame(inputMessage);
    expect(actualCodeFrame).toBeFalsy();
  });

  it('returns only the first code frame when multiple are present', () => {
    const inputMessage = `
This is error with multiple code frames.
  34 |
> 35 | const a = 1;
     |       ^
  36 | // comment

Caused by: Another message
  78 |
> 79 | const b = 2;
     |       ^
  80 | // another comment
    `;

    const expectedCodeFrame = `  34 |
> 35 | const a = 1;
     |       ^
  36 | // comment`;

    const actualCodeFrame = extractCodeFrame(inputMessage);
    expect(actualCodeFrame).toBe(expectedCodeFrame);
  });
});

describe('EXPO_UNSTABLE_CDP_LOGS', () => {
  const terminal = {
    log: jest.fn(),
    persistStatus: jest.fn(),
    status: jest.fn(),
    flush: jest.fn(),
    _update: jest.fn(),
  };
  const reporter = new MetroTerminalReporter('/', terminal as any);

  beforeEach(() => {
    process.env.EXPO_UNSTABLE_CDP_LOGS = '1';
    terminal.log.mockReset();
    reporter.setConsoleDevices(() => []);
  });

  afterEach(() => {
    delete process.env.EXPO_UNSTABLE_CDP_LOGS;
  });

  it('prints a console call read over CDP without formatting it again', () => {
    reporter.logDeviceConsole({ level: 'log', data: ['100%s', 'done'] });

    expect(stripVTControlCharacters(format(...terminal.log.mock.calls[0]))).toBe(
      ' LOG  100%s done'
    );
  });

  it('prefixes a console call with its device when several devices are connected', () => {
    reporter.setConsoleDevices(() => ['iPhone 18 Pro', 'Pixel 10a']);
    reporter.logDeviceConsole({ level: 'log', data: ['hello'], device: 'iPhone 18 Pro' });
    reporter.logDeviceConsole({ level: 'log', data: ['hello'], device: 'Pixel 10a' });

    expect(
      terminal.log.mock.calls.map((call) => stripVTControlCharacters(format(...call)))
    ).toEqual(['iPhone 18 Pro  LOG  hello', 'Pixel 10a      LOG  hello']);
  });

  it('labels server logs in the device column', () => {
    const reporter = new MetroTerminalReporter('/', terminal as any);
    reporter.setConsoleDevices(() => ['iPhone 18 Pro']);

    reporter.logServerConsole('log', ['GET /api/articles %d', 200, { cached: true }]);

    expect(stripVTControlCharacters(format(...terminal.log.mock.calls[0]))).toBe(
      'Server         LOG  GET /api/articles 200 { cached: true }'
    );
  });

  it('omits the device while a single device is connected', () => {
    reporter.setConsoleDevices(() => ['iPhone 18 Pro']);
    reporter.logDeviceConsole({ level: 'log', data: ['hello'], device: 'iPhone 18 Pro' });

    expect(stripVTControlCharacters(format(...terminal.log.mock.calls[0]))).toBe(' LOG  hello');
  });

  it('labels web and DOM logs in the device column', () => {
    const reporter = new MetroTerminalReporter('/', terminal as any);
    reporter.setConsoleDevices(() => ['iPhone 18 Pro']);

    reporter._log({ type: 'client_log', level: 'log', data: ['hello'], mode: 'web' } as any);
    reporter.logDeviceConsole({ level: 'log', data: ['hello'], device: 'iPhone 18 Pro' });
    reporter._log({ type: 'client_log', level: 'warn', data: ['hello'], mode: 'dom' } as any);

    expect(
      terminal.log.mock.calls.map((call) => stripVTControlCharacters(format(...call)))
    ).toEqual([
      'Web            LOG  hello',
      'iPhone 18 Pro  LOG  hello',
      'DOM            WRN  hello',
    ]);
  });

  it('indents continuation lines to the message column', () => {
    reporter.logDeviceConsole({ level: 'warn', data: ['Parsed article {\n  words: 1\n}'] });

    expect(stripVTControlCharacters(format(...terminal.log.mock.calls[0])).split('\n')).toEqual([
      ' WRN  Parsed article {',
      '        words: 1',
      '      }',
    ]);
  });

  describe('with 80 columns', () => {
    const { isTTY, columns } = process.stdout;

    beforeEach(() => {
      process.stdout.isTTY = true;
      process.stdout.columns = 80;
    });

    afterEach(() => {
      process.stdout.isTTY = isTTY;
      process.stdout.columns = columns;
    });

    it('wraps a long message under the message column', () => {
      reporter.logDeviceConsole({ level: 'log', data: [Array(20).fill('word').join(' ')] });

      expect(stripVTControlCharacters(format(...terminal.log.mock.calls[0])).split('\n')).toEqual([
        ' LOG  word word word word word word word word word word word word word word word',
        '      word word word word word',
      ]);
    });

    it('starts a wrapped line at the message column when the line before fills the width', () => {
      reporter.logDeviceConsole({ level: 'log', data: ['x'.repeat(74) + ' tail'] });

      expect(stripVTControlCharacters(format(...terminal.log.mock.calls[0])).split('\n')).toEqual([
        ' LOG  ' + 'x'.repeat(74),
        '      tail',
      ]);
    });

    it('leaves a word longer than the line whole, such as a URL', () => {
      const url = 'https://example.com/' + 'a'.repeat(80);
      reporter.logDeviceConsole({ level: 'log', data: [`Fetching ${url}`] });

      expect(stripVTControlCharacters(format(...terminal.log.mock.calls[0]))).toContain(url);
    });

    it('does not wrap a message when output is not a terminal', () => {
      Object.assign(process.stdout, { isTTY: false });
      const message = Array(40).fill('word').join(' ');
      reporter.logDeviceConsole({ level: 'log', data: [message] });

      expect(stripVTControlCharacters(format(...terminal.log.mock.calls[0]))).toBe(
        ` LOG  ${message}`
      );
    });
  });

  it('labels a server log when server code is the only source', () => {
    const reporter = new MetroTerminalReporter('/', terminal as any);

    reporter.logServerConsole('log', ['GET /api/articles 200']);

    expect(stripVTControlCharacters(format(...terminal.log.mock.calls[0]))).toBe(
      'Server  LOG  GET /api/articles 200'
    );
  });

  it('prints an error string that names a bundle URL without being a stack', async () => {
    jest.mocked(parseErrorStringToObject).mockReturnValueOnce(null);
    jest.mocked(maybeSymbolicateAndFormatJSErrorStackLogAsync).mockResolvedValueOnce({
      isFallback: false,
      stack: '\n\n  at App.js:1:1',
    });

    reporter.logDeviceConsole({
      level: 'error',
      data: [
        'Failed to load http://localhost:8081/index.bundle//&platform=ios',
        'Error: boom\n    at render (http://localhost:8081/index.bundle//&platform=ios:1:2)',
      ],
    });
    await jest.runAllTimersAsync();

    expect(terminal.log.mock.calls[0].join(' ')).toContain(
      'Failed to load http://localhost:8081/index.bundle//&platform=ios'
    );
  });

  it('prints a symbolicated stack directly under its message', async () => {
    jest.mocked(maybeSymbolicateAndFormatJSErrorStackLogAsync).mockResolvedValueOnce({
      isFallback: false,
      stack: '\n\nCall Stack\n  render (App.js:1:1)',
    });

    reporter.logDeviceConsole({
      level: 'error',
      data: [
        'Failed',
        'Error: boom\n    at render (http://localhost:8081/index.bundle//&platform=ios:1:2)',
      ],
    });
    await jest.runAllTimersAsync();

    expect(stripVTControlCharacters(format(...terminal.log.mock.calls[0])).split('\n')).toEqual([
      ' ERR  Failed',
      '      Call Stack',
      '        render (App.js:1:1)',
    ]);
  });

  it('drops the same log sent by a native app over the HMR socket', () => {
    reporter._log({ type: 'client_log', level: 'log', data: ['hello'], mode: 'NOBRIDGE' } as any);

    expect(terminal.log).not.toHaveBeenCalled();
  });
});

describe('app dividers', () => {
  const terminal = {
    log: jest.fn(),
    persistStatus: jest.fn(),
    status: jest.fn(),
    flush: jest.fn(),
    _update: jest.fn(),
  };
  const reporter = new MetroTerminalReporter('/', terminal as any);
  const columns = process.stdout.columns;

  beforeEach(() => {
    terminal.log.mockReset();
  });

  afterEach(() => {
    process.stdout.columns = columns;
  });

  function printed() {
    return stripVTControlCharacters(format(...terminal.log.mock.calls[0]));
  }

  it('centers the device and message in a divider as wide as the terminal', () => {
    process.stdout.columns = 40;
    reporter.logDivider('App reloaded', 'iPhone 18 Pro');

    expect(printed()).toBe('----- iPhone 18 Pro: App reloaded ------');
  });

  it('centers a message that belongs to no device', () => {
    process.stdout.columns = 40;
    reporter.logDivider('Reloading apps');

    expect(printed()).toBe('------------ Reloading apps ------------');
  });

  it('stops the divider at 120 columns', () => {
    process.stdout.columns = 200;
    reporter.logDivider('App reloaded', 'iPhone 18 Pro');

    expect(printed()).toHaveLength(120);
  });
});

describe('repeated CDP logs', () => {
  beforeEach(() => {
    process.env.EXPO_UNSTABLE_CDP_LOGS = '1';
  });

  afterEach(() => {
    delete process.env.EXPO_UNSTABLE_CDP_LOGS;
  });

  function createReporter(fake: { stream: NodeJS.WritableStream; lines(): string[] }) {
    const terminal = new LiveLineTerminal(fake.stream as any);
    const reporter = new MetroTerminalReporter('/', terminal);
    return {
      setDevices(names: string[]) {
        reporter.setConsoleDevices(() => names);
      },
      log(data: string, options: { level?: 'log' | 'warn' | 'error'; device?: string } = {}) {
        reporter.logDeviceConsole({
          level: options.level ?? 'log',
          data: [data],
          device: options.device,
        });
      },
      async lines() {
        await terminal.flush();
        return fake.lines();
      },
    };
  }

  it('collapses consecutive repeats into one line with a count', async () => {
    const reporter = createReporter(createFakeTTYStream());

    reporter.log('Tapped send');
    reporter.log('Tapped send');
    reporter.log('Tapped send');

    expect(await reporter.lines()).toEqual([' LOG  [x3] Tapped send']);
  });

  it('starts a new line when a different message is logged', async () => {
    const reporter = createReporter(createFakeTTYStream());

    reporter.log('Tapped send');
    reporter.log('Tapped send');
    reporter.log('Sent 3 pages');
    reporter.log('Tapped send');

    expect(await reporter.lines()).toEqual([
      ' LOG  [x2] Tapped send',
      ' LOG  Sent 3 pages',
      ' LOG  Tapped send',
    ]);
  });

  it('counts repeats per device and level', async () => {
    const reporter = createReporter(createFakeTTYStream());
    reporter.setDevices(['iPhone 18 Pro', 'Pixel 10a']);

    reporter.log('Polling inbox', { device: 'iPhone 18 Pro' });
    reporter.log('Polling inbox', { device: 'iPhone 18 Pro' });
    reporter.log('Polling inbox', { device: 'Pixel 10a' });
    reporter.log('Polling inbox', { device: 'Pixel 10a', level: 'warn' });

    expect(await reporter.lines()).toEqual([
      'iPhone 18 Pro  LOG  [x2] Polling inbox',
      'Pixel 10a      LOG  Polling inbox',
      'Pixel 10a      WRN  Polling inbox',
    ]);
  });

  it('prints a summary under the first call in a pipe', async () => {
    const reporter = createReporter(createFakePipeStream());

    reporter.log('Tapped send');
    reporter.log('Tapped send');
    reporter.log('Tapped send');
    reporter.log('Sent 3 pages');

    expect(await reporter.lines()).toEqual([
      ' LOG  Tapped send',
      '      ↳ repeated 2 more times',
      ' LOG  Sent 3 pages',
    ]);
  });

  it('starts a new count after a divider', async () => {
    const fake = createFakeTTYStream();
    const terminal = new LiveLineTerminal(fake.stream);
    const reporter = new MetroTerminalReporter('/', terminal);

    reporter.logDeviceConsole({ level: 'log', data: ['Tapped send'] });
    reporter.logDeviceConsole({ level: 'log', data: ['Tapped send'] });
    reporter.logDivider('App reloaded', 'iPhone 18 Pro');
    reporter.logDeviceConsole({ level: 'log', data: ['Tapped send'] });
    await terminal.flush();

    expect(fake.lines()).toEqual([
      ' LOG  [x2] Tapped send',
      expect.stringContaining(' iPhone 18 Pro: App reloaded '),
      ' LOG  Tapped send',
    ]);
  });

  it('collapses repeats of a web log', async () => {
    const fake = createFakeTTYStream();
    const terminal = new LiveLineTerminal(fake.stream);
    const reporter = new MetroTerminalReporter('/', terminal);

    reporter._log({ type: 'client_log', level: 'log', data: ['hello'], mode: 'web' } as any);
    reporter._log({ type: 'client_log', level: 'log', data: ['hello'], mode: 'web' } as any);
    await terminal.flush();

    expect(fake.lines()).toEqual(['Web  LOG  [x2] hello']);
  });
});

describe(createSourceLabeler, () => {
  const originalLevel = chalk.level;

  beforeAll(() => {
    chalk.level = 1;
  });

  afterAll(() => {
    chalk.level = originalLevel;
  });

  it('labels the first source plainly and each later source in the next color', () => {
    const labelSource = createSourceLabeler();

    expect(labelSource('a', 'iPhone 18 Pro')).toBe('iPhone 18 Pro');
    expect(labelSource('static:Web', 'Web')).toBe(chalk.cyan('Web'));
    expect(labelSource('c', 'Pixel 10a')).toBe(chalk.magenta('Pixel 10a'));
    expect(labelSource('a', 'iPhone 18 Pro')).toBe('iPhone 18 Pro');
  });

  it('gives two sources with the same name different colors', () => {
    const labelSource = createSourceLabeler();

    labelSource('a', 'iPhone 18 Pro');

    expect(labelSource('b', 'iPhone 18 Pro')).toBe(chalk.cyan('iPhone 18 Pro'));
  });

  it('repeats the colors after the last one', () => {
    const labelSource = createSourceLabeler();

    const labels = ['a', 'b', 'c', 'd', 'e', 'f'].map((key) => labelSource(key, key));

    expect(labels[5]).toBe(chalk.cyan('f'));
  });
});
