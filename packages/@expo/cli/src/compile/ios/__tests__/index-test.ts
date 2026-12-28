import spawnAsync from '@expo/spawn-async';
import { vol } from 'memfs';

import { Log } from '../../../log';
import rnFixture from '../../../prebuild/__tests__/fixtures/react-native-project';
import { canResolveDevClient } from '../../../start/detectDevClient';
import { stripAnsi } from '../../../utils/ansi';
import { copyAsync, removeAsync } from '../../../utils/dir';
import { isInteractive } from '../../../utils/interactive';
import { loadEnvFiles } from '../../../utils/nodeEnv.js';
import { event } from '../../events';
import { expoCompileIos } from '../index';

jest.mock('../../../log');
jest.mock('../../../start/detectDevClient');
jest.mock('../../../utils/dir');
jest.mock('../../../utils/interactive', () => ({
  isInteractive: jest.fn(() => false),
}));
jest.mock('../../../utils/nodeEnv.js', () => ({ loadEnvFiles: jest.fn() }), { virtual: true });
jest.mock('../../events', () => {
  const done = jest.fn();
  return {
    event: Object.assign(jest.fn(), {
      span: jest.fn(() => done),
      error: jest.fn((error) => error),
      path: jest.fn((path) => path),
    }),
    debugEvent: Object.assign(jest.fn(), { path: jest.fn((path) => path) }),
  };
});
jest.mock('../../resolveOptions.js', () => jest.requireActual('../../resolveOptions'), {
  virtual: true,
});
jest.mock('../compileIosAsync.js', () => jest.requireActual('../compileIosAsync'), {
  virtual: true,
});

const appPath = '/DerivedData/Build/Products/Debug-iphonesimulator/ReactNativeProject.app';
const buildSettings = JSON.stringify([
  {
    target: 'ReactNativeProject',
    buildSettings: {
      TARGET_BUILD_DIR: '/DerivedData/Build/Products/Debug-iphonesimulator',
      WRAPPER_NAME: 'ReactNativeProject.app',
    },
  },
]);

const mockPlatform = (value: typeof process.platform) =>
  Object.defineProperty(process, 'platform', { value });

const platform = process.platform;

const isBuild = (args?: readonly string[]) =>
  !!args?.includes('-resultBundlePath') && !args.includes('-showBuildSettings');

beforeEach(() => {
  mockPlatform('darwin');
  jest.spyOn(process, 'cwd').mockReturnValue('/app');
  vol.fromJSON({ ...rnFixture, 'package.json': '{}' }, '/app');
  jest.mocked(spawnAsync).mockImplementation(
    (_command, args) =>
      Promise.resolve({
        stdout: args?.includes('-showBuildSettings') ? buildSettings : '',
      }) as any
  );
});

afterEach(() => {
  mockPlatform(platform);
  jest.mocked(process.cwd).mockRestore();
  vol.reset();
});

const output = () =>
  stripAnsi(
    jest
      .mocked(Log.log)
      .mock.calls.map(([message]) => message)
      .join('')
  );

it('documents itself without touching the project', async () => {
  await expoCompileIos(['--help']);

  expect(output()).toContain('  Usage\n    $ npx expo compile:ios\n');
  expect(output()).toContain('--output-type <app|ipa>');
  expect(loadEnvFiles).not.toHaveBeenCalled();
  expect(spawnAsync).not.toHaveBeenCalled();
  expect(Log.exit).not.toHaveBeenCalled();
});

it('builds the app for the simulator', async () => {
  await expoCompileIos(['--dev']);

  expect(loadEnvFiles).toHaveBeenCalledWith('/app', { mode: 'development' });
  expect(spawnAsync).toHaveBeenCalledWith(
    'xcodebuild',
    [
      '-project',
      '/app/ios/ReactNativeProject.xcodeproj',
      '-configuration',
      'Debug',
      '-scheme',
      'ReactNativeProject',
      '-destination',
      'generic/platform=iOS Simulator',
      '-hideShellScriptEnvironment',
      'COCOAPODS_PARALLEL_CODE_SIGN=true',
      'COMPILER_INDEX_STORE_ENABLE=NO',
      'ARCHS=$(NATIVE_ARCH)',
      '-resultBundlePath',
      expect.stringMatching(/build\.xcresult$/),
    ],
    { stdio: 'inherit', env: expect.objectContaining({ RCT_NO_LAUNCH_PACKAGER: 'true' }) }
  );
  expect(spawnAsync).toHaveBeenCalledWith('xattr', [
    '-r',
    '-d',
    'com.apple.FinderInfo',
    '/app/ios',
  ]);
  expect(Log.log).toHaveBeenCalledWith(expect.stringContaining('Build complete'));
  expect(output()).toContain(`Binary: ${appPath}`);
  const done = jest.mocked(event.span).mock.results[0]?.value;
  expect(done).toHaveBeenCalledWith('build:done', { platform: 'ios', mode: 'development' });
  expect(done).toHaveBeenCalledWith('done', {
    platform: 'ios',
    mode: 'development',
    outputType: 'app',
    outputPath: appPath,
  });
});

it('cleans before building with --no-build-cache', async () => {
  await expoCompileIos(['--dev', '--no-build-cache']);

  expect(spawnAsync).toHaveBeenCalledWith(
    'xcodebuild',
    expect.arrayContaining(['clean', 'build', 'COMPILATION_CACHE_ENABLE_CACHING=NO']),
    expect.anything()
  );
});

it('passes --port to the build', async () => {
  await expect(expoCompileIos(['--dev', '--port', '8090'])).resolves.toBeUndefined();

  expect(spawnAsync).toHaveBeenCalledWith(
    'xcodebuild',
    expect.arrayContaining(['RCT_METRO_PORT=8090']),
    expect.anything()
  );
});

it('refuses --port in an app with expo-dev-client', async () => {
  jest.mocked(canResolveDevClient).mockReturnValue(true);

  await expect(expoCompileIos(['--dev', '--port', '8090'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message:
        'The --port option has no effect in apps with expo-dev-client, since the dev launcher picks the dev server. Omit --port.',
    })
  );
});

describe('--device', () => {
  const simulator = (name: string, udid: string) => ({
    name,
    udid,
    isAvailable: true,
    state: 'Shutdown',
    deviceTypeIdentifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro',
  });
  const devices = {
    devices: {
      'com.apple.CoreSimulator.SimRuntime.iOS-27-2': [
        simulator('iPhone 18 Pro', 'AAAA'),
        simulator('iPad Air', 'BBBB'),
      ],
      'com.apple.CoreSimulator.SimRuntime.iOS-26-4': [simulator('iPad Air', 'CCCC')],
    },
  };

  beforeEach(() => {
    jest.mocked(spawnAsync).mockImplementation(
      (command, args) =>
        Promise.resolve({
          stdout: args?.includes('simctl')
            ? JSON.stringify(devices)
            : args?.includes('-showBuildSettings')
              ? JSON.stringify([
                  {
                    target: 'ReactNativeProject',
                    buildSettings: {
                      TARGET_BUILD_DIR: '/DerivedData/Build/Products/Debug-iphonesimulator',
                      WRAPPER_NAME: 'ReactNativeProject.app',
                    },
                  },
                ])
              : '',
        }) as any
    );
  });

  it('builds for the simulator with that name', async () => {
    await expect(expoCompileIos(['--device', 'iphone 18 pro'])).resolves.toBeUndefined();

    expect(spawnAsync).toHaveBeenCalledWith(
      'xcodebuild',
      expect.arrayContaining(['-destination', 'id=AAAA']),
      expect.anything()
    );
  });

  it('refuses a name that several simulators share', async () => {
    await expect(expoCompileIos(['--device', 'iPad Air'])).rejects.toThrow(/EXIT_CALLED/);

    expect(Log.exit).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          'Several simulators are named "iPad Air". Pass one of their UDIDs to --device:\n  iPad Air (27.2) BBBB\n  iPad Air (26.4) CCCC',
      })
    );
    expect(spawnAsync).not.toHaveBeenCalledWith('xcodebuild', expect.anything(), expect.anything());
  });

  it('refuses a name no simulator has', async () => {
    await expect(expoCompileIos(['--device', 'Pixel 9'])).rejects.toThrow(/EXIT_CALLED/);

    expect(Log.exit).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining(
          'No simulator UDID or name matching "Pixel 9". Pass one of these to --device:\n  iPhone 18 Pro (27.2) AAAA'
        ),
      })
    );
  });
});

it('reports working while building and done after', async () => {
  const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  let writesWhileBuilding: unknown[][] = [];
  const spawn = jest.mocked(spawnAsync).getMockImplementation()!;
  jest.mocked(isInteractive).mockReturnValue(true);
  jest.mocked(spawnAsync).mockImplementation((command, args, options) => {
    if (command === 'xcodebuild' && !args?.includes('-showBuildSettings')) {
      writesWhileBuilding = [...write.mock.calls];
    }
    return spawn(command, args, options);
  });

  try {
    await expoCompileIos(['--dev']);

    const id = /:id=(\d+)/.exec(String(write.mock.calls[0]?.[0]))?.[1];
    expect(writesWhileBuilding).toEqual([
      [`\x1b]7501;state=working:app=expo:msg=QnVpbGRpbmcgaU9TIGFwcA==:id=${id}\x1b\\`],
    ]);
    expect(write.mock.calls).toEqual([
      [`\x1b]7501;state=working:app=expo:msg=QnVpbGRpbmcgaU9TIGFwcA==:id=${id}\x1b\\`],
      [`\x1b]7501;state=clear:id=${id}\x1b\\`],
      ['\x1b]7501;state=done:app=expo:msg=QnVpbGQgY29tcGxldGU=\x1b\\'],
    ]);
  } finally {
    write.mockRestore();
    jest.mocked(isInteractive).mockReturnValue(false);
  }
});

it('copies the app to the output directory', async () => {
  vol.mkdirSync('/app/build');
  await expoCompileIos(['--dev', '--output-dir', 'build']);

  expect(removeAsync).toHaveBeenCalledWith('/app/build/ReactNativeProject.app');
  expect(copyAsync).toHaveBeenCalledWith(appPath, '/app/build/ReactNativeProject.app');
  expect(output()).toContain('Binary: /app/build/ReactNativeProject.app');
});

it('builds a production app', async () => {
  await expoCompileIos(['--prod', '--output-type', 'app']);

  expect(loadEnvFiles).toHaveBeenCalledWith('/app', { mode: 'production' });
  expect(spawnAsync).toHaveBeenCalledWith(
    'xcodebuild',
    expect.arrayContaining(['-configuration', 'Release']),
    { stdio: 'inherit', env: expect.objectContaining({ RCT_NO_LAUNCH_PACKAGER: 'true' }) }
  );
});

it('refuses the default production store file', async () => {
  await expect(expoCompileIos([])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: 'Building an ipa is not supported yet. Pass --output-type app to build an app.',
    })
  );
});

it('refuses unsupported flags before finding the project', async () => {
  vol.reset();

  await expect(expoCompileIos(['--dev', '--output-type', 'ipa'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: 'Building an ipa is not supported yet. Pass --output-type app to build an app.',
    })
  );
  expect(loadEnvFiles).not.toHaveBeenCalled();
});

it('only runs on macOS', async () => {
  mockPlatform('win32');

  await expect(expoCompileIos([])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({ message: expect.stringMatching(/eas build -p ios/) })
  );
  expect(spawnAsync).not.toHaveBeenCalled();
});

it('reports a failed build', async () => {
  jest.mocked(spawnAsync).mockImplementation(
    (command, args) =>
      (command === 'xcodebuild' && isBuild(args)
        ? Promise.reject(Object.assign(new Error(), { status: 65 }))
        : Promise.resolve({
            stdout: args?.includes('-showBuildSettings') ? buildSettings : '',
          })) as any
  );

  await expect(expoCompileIos(['--dev'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: 'Failed to build iOS project. "xcodebuild" exited with error code 65.',
    })
  );
  expect(event).toHaveBeenCalledWith('build:failed', {
    platform: 'ios',
    error: expect.objectContaining({ message: expect.stringContaining('error code 65') }),
  });
  expect(Log.log).not.toHaveBeenCalledWith(expect.stringContaining('Build complete'));
});

it('reports the errors from the build', async () => {
  const buildResults = {
    errors: [
      {
        message: "Cannot convert value of type 'String' to specified type 'Int'",
        sourceURL:
          'file:///app/ios/ReactNativeProject/AppDelegate.swift#EndingColumnNumber=28&EndingLineNumber=16&StartingColumnNumber=28&StartingLineNumber=16',
      },
      {
        message: 'Undefined symbol: _missingFunction',
        sourceURL:
          'file:///app/ios/ReactNativeProject.xcodeproj#Timestamp=817937618.3082629&XcodeLocation=%7B%22Selection%22:%7B%22Targets%22:%5B%22ReactNativeProject%22%5D%7D%7D',
      },
      {
        message:
          "The sandbox is not in sync with the Podfile.lock. Run 'pod install' or update your CocoaPods installation.",
      },
    ],
  };
  jest.mocked(spawnAsync).mockImplementation(
    (command, args) =>
      (command === 'xcodebuild' && isBuild(args)
        ? Promise.reject(Object.assign(new Error(), { status: 65 }))
        : Promise.resolve({
            stdout:
              command === 'xcrun'
                ? JSON.stringify(buildResults)
                : args?.includes('-showBuildSettings')
                  ? buildSettings
                  : '',
          })) as any
  );

  await expect(expoCompileIos(['--dev'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: `Failed to build iOS project. "xcodebuild" exited with error code 65.\n/app/ios/ReactNativeProject/AppDelegate.swift:17:29: Cannot convert value of type 'String' to specified type 'Int'\n/app/ios/ReactNativeProject.xcodeproj: Undefined symbol: _missingFunction\nThe sandbox is not in sync with the Podfile.lock. Run 'pod install' or update your CocoaPods installation.`,
    })
  );
});

it('names the build script that failed first', async () => {
  const message = 'Command PhaseScriptExecution failed with a nonzero exit code';
  const failedScript = (title: string, startTime: number, duration: number, output: string[]) => ({
    title,
    startTime,
    duration,
    result: 'failed',
    messages: [
      ...output.map((line) => ({ type: 'notice', title: line })),
      { type: 'error', title: message },
    ],
  });
  const buildLog = {
    title: 'Building workspace ReactNativeProject with scheme ReactNativeProject',
    result: 'failed',
    subsections: [
      { title: 'Compile AppDelegate.swift', result: 'succeeded' },
      failedScript("Run custom shell script '[CP] Copy XCFrameworks'", 0.125, 0.038, [
        'Selected xcframework slice ios-arm64_x86_64-simulator',
      ]),
      failedScript(
        "Run custom shell script '[CP-User] Generate app.config for prebuilt Constants.manifest'",
        0.091,
        0.071,
        [
          'Node found at: /usr/local/bin/node',
          '/app/node_modules/@expo/json-file/build/JsonFile.js:229',
          "            throw new _JsonFileError.default(`Error parsing JSON: ${json}`, e, 'EJSONPARSE', fileName);",
          '                  ^',
          '',
          'JsonFileError: Error parsing JSON: {',
          '  "expo": {',
          '    "name": "ReactNativeProject"',
          '  }',
          '',
          '├─ File: /app/app.json',
          '└─ Cause: SyntaxError: JSON5: invalid end of input at 5:1',
          '\u001b[90m  3 |\u001b[39m   }',
          '  4 | }',
          '> 5 |',
          '    | ^',
          '    at parseJsonString (/app/node_modules/@expo/json-file/build/JsonFile.js:229:19)',
          '    at JsonFile.read (/app/node_modules/@expo/json-file/build/JsonFile.js:192:12)',
          '',
          'Node.js v24.22.2',
        ]
      ),
    ],
  };
  jest.mocked(spawnAsync).mockImplementation(
    (command, args) =>
      (command === 'xcodebuild' && isBuild(args)
        ? Promise.reject(Object.assign(new Error(), { status: 65 }))
        : Promise.resolve({
            stdout:
              command !== 'xcrun'
                ? args?.includes('-showBuildSettings')
                  ? buildSettings
                  : ''
                : JSON.stringify(args?.includes('log') ? buildLog : { errors: [{ message }] }),
          })) as any
  );

  await expect(expoCompileIos(['--dev'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: [
        'Failed to build iOS project. "xcodebuild" exited with error code 65.',
        `Run custom shell script '[CP-User] Generate app.config for prebuilt Constants.manifest': ${message}`,
        'JsonFileError: Error parsing JSON: {',
        '…',
        '  }',
        '├─ File: /app/app.json',
        '└─ Cause: SyntaxError: JSON5: invalid end of input at 5:1',
        '  3 |   }',
        '  4 | }',
        '> 5 |',
        '    | ^',
      ].join('\n'),
    })
  );
});

it('reports when another build is using the build database', async () => {
  const buildResults = {
    errors: [
      {
        message:
          'unable to attach DB: error: accessing build database "/DerivedData/build.db": database is locked Possibly there are two concurrent builds running in the same filesystem location.',
      },
    ],
  };
  jest.mocked(spawnAsync).mockImplementation(
    (command, args) =>
      (command === 'xcodebuild' && isBuild(args)
        ? Promise.reject(Object.assign(new Error(), { status: 65 }))
        : Promise.resolve({
            stdout:
              command === 'xcrun'
                ? JSON.stringify(buildResults)
                : args?.includes('-showBuildSettings')
                  ? buildSettings
                  : '',
          })) as any
  );

  await expect(expoCompileIos(['--dev'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message:
        'Failed to build iOS project. Another build of this app is using the same build folder. Wait for it to finish, then try again.',
    })
  );
});

it(`stops before building when Xcode can't find the scheme`, async () => {
  const stderr =
    'xcodebuild: error: The project named "ReactNativeProject" does not contain a scheme named "ReactNativeProject". The "-list" option can be used to find the names of the schemes in the project.';
  jest
    .mocked(spawnAsync)
    .mockImplementation(
      (command, args) =>
        (command === 'xcodebuild' && args?.includes('-showBuildSettings')
          ? Promise.reject(Object.assign(new Error(), { status: 65, stderr: `${stderr}\n` }))
          : Promise.resolve({ stdout: '' })) as any
    );

  await expect(expoCompileIos(['--dev'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: `Failed to build iOS project. "xcodebuild" exited with error code 65.\n${stderr}`,
    })
  );
  expect(jest.mocked(spawnAsync).mock.calls.some(([, args]) => isBuild(args))).toBe(false);
});

it(`reports when Xcode isn't set up`, async () => {
  const stderr =
    "xcode-select: error: tool 'xcodebuild' requires Xcode, but active developer directory '/Library/Developer/CommandLineTools' is a command line tools instance";
  jest
    .mocked(spawnAsync)
    .mockImplementation(
      (command) =>
        (command === 'xcodebuild'
          ? Promise.reject(Object.assign(new Error(), { status: 1, stderr }))
          : Promise.resolve({ stdout: '' })) as any
    );

  await expect(expoCompileIos(['--dev'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: `Failed to build iOS project. Xcode isn't set up: ${stderr}\nFix the problem above. If Xcode is installed but not selected, run \`sudo xcode-select --switch /Applications/Xcode.app\` or set DEVELOPER_DIR to it.`,
    })
  );
});

it('reports when xcodebuild cannot start', async () => {
  jest
    .mocked(spawnAsync)
    .mockImplementation(
      (command) =>
        (command === 'xcodebuild'
          ? Promise.reject(Object.assign(new Error(), { code: 'ENOENT', status: null }))
          : Promise.resolve({ stdout: '' })) as any
    );

  await expect(expoCompileIos(['--dev'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: 'Failed to build iOS project. Could not run "xcodebuild" (ENOENT).',
    })
  );
});

it('stops xcodebuild and fails when compile is terminated', async () => {
  let fail: ((error: Error) => void) | undefined;
  const kill = jest.fn(() => fail?.(Object.assign(new Error(), { status: 65, signal: null })));
  jest.mocked(spawnAsync).mockImplementation((command, args) => {
    if (command === 'xcodebuild' && isBuild(args)) {
      return Object.assign(new Promise((_, reject) => (fail = reject)), { child: { kill } }) as any;
    }
    return Promise.resolve({
      stdout: args?.includes('-showBuildSettings') ? buildSettings : '',
    }) as any;
  });
  const listeners = process.listeners('SIGTERM');
  const reraise = jest.spyOn(process, 'kill').mockImplementation(() => true);

  const compile = expoCompileIos(['--dev']);
  while (!fail) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  process.emit('SIGTERM', 'SIGTERM');

  await expect(compile).rejects.toThrow(/EXIT_CALLED/);
  listeners.forEach((listener) => process.on('SIGTERM', listener));
  expect(kill).toHaveBeenCalledWith('SIGTERM');
  expect(Log.exception).toHaveBeenCalledWith(
    expect.objectContaining({
      message: 'Failed to build iOS project. "xcodebuild" was stopped by SIGTERM.',
    })
  );
  expect(reraise).toHaveBeenCalledWith(process.pid, 'SIGTERM');
  expect(Log.exit).toHaveBeenCalledWith('', 143);
  reraise.mockRestore();
});

it('reports when xcodebuild is stopped by a signal', async () => {
  jest
    .mocked(spawnAsync)
    .mockImplementation(
      (command) =>
        (command === 'xcodebuild'
          ? Promise.reject(Object.assign(new Error(), { signal: 'SIGKILL', status: null }))
          : Promise.resolve({ stdout: '' })) as any
    );

  await expect(expoCompileIos(['--dev'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: 'Failed to build iOS project. "xcodebuild" was stopped by SIGKILL.',
    }),
    137
  );
});
