import spawnAsync from '@expo/spawn-async';
import { vol } from 'memfs';

import { Log } from '../../../log';
import rnFixture from '../../../prebuild/__tests__/fixtures/react-native-project';
import {
  DeviceABI,
  getAttachedDevicesAsync,
  getDeviceABIsAsync,
} from '../../../start/platforms/android/adb';
import { stripAnsi } from '../../../utils/ansi';
import { copyAsync, removeAsync } from '../../../utils/dir';
import { isInteractive } from '../../../utils/interactive';
import { loadEnvFiles } from '../../../utils/nodeEnv.js';
import { event } from '../../events';
import { expoCompileAndroid } from '../index';

jest.mock('../../../log');
jest.mock('../../../start/detectDevClient');
jest.mock('../../../start/platforms/android/adb', () => ({
  DeviceABI: jest.requireActual('../../../start/platforms/android/adb').DeviceABI,
  getAttachedDevicesAsync: jest.fn(),
  getDeviceABIsAsync: jest.fn(),
}));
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
    debugEvent: jest.fn(),
  };
});
jest.mock('../../resolveOptions.js', () => jest.requireActual('../../resolveOptions'), {
  virtual: true,
});
jest.mock('../compileAndroidAsync.js', () => jest.requireActual('../compileAndroidAsync'), {
  virtual: true,
});

const apkPath = '/app/android/app/build/outputs/apk/debug/app-debug.apk';

beforeEach(() => {
  jest.spyOn(process, 'cwd').mockReturnValue('/app');
  vol.fromJSON(
    {
      ...rnFixture,
      'package.json': '{}',
      'android/app/build/outputs/apk/debug/output-metadata.json': JSON.stringify({
        elements: [{ type: 'SINGLE', outputFile: 'app-debug.apk' }],
      }),
    },
    '/app'
  );
});

afterEach(() => {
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
  await expoCompileAndroid(['--help']);

  expect(output()).toContain('  Usage\n    $ npx expo compile:android\n');
  expect(output()).toContain('--output-type <apk|aab>');
  expect(loadEnvFiles).not.toHaveBeenCalled();
  expect(spawnAsync).not.toHaveBeenCalled();
  expect(Log.exit).not.toHaveBeenCalled();
});

it('builds the app for every architecture', async () => {
  await expoCompileAndroid(['--dev']);

  expect(loadEnvFiles).toHaveBeenCalledWith('/app', { mode: 'development' });
  expect(spawnAsync).toHaveBeenCalledWith(
    '/app/android/gradlew',
    [
      'app:assembleDebug',
      '-x',
      'lint',
      '-x',
      'test',
      '--configure-on-demand',
      '--build-cache',
      '-I',
      expect.stringMatching(/build-failure\.init\.gradle$/),
      '-I',
      expect.stringMatching(/mode-check\.init\.gradle$/),
    ],
    {
      cwd: '/app/android',
      stdio: 'inherit',
      env: expect.objectContaining({
        EXPO_COMPILE_BUILD_FAILURE_PATH: expect.stringMatching(/build-failure\.txt$/),
        EXPO_COMPILE_MODE: 'development',
        EXPO_COMPILE_VARIANT: 'debug',
        EXPO_COMPILE_MODE_CHECK_PATH: expect.stringMatching(/mode-check\.txt$/),
      }),
    }
  );
  expect(Log.log).toHaveBeenCalledWith(expect.stringContaining('Build complete'));
  expect(output()).toContain(`Binary: ${apkPath}`);
  const done = jest.mocked(event.span).mock.results[0]?.value;
  expect(done).toHaveBeenCalledWith('build:done', { platform: 'android', mode: 'development' });
  expect(done).toHaveBeenCalledWith('done', {
    platform: 'android',
    mode: 'development',
    outputType: 'apk',
    outputPath: apkPath,
  });
});

it('builds only the ABIs passed to --arch', async () => {
  await expoCompileAndroid(['--dev', '--arch', 'x86_64,arm64-v8a']);

  expect(spawnAsync).toHaveBeenCalledWith(
    '/app/android/gradlew',
    expect.arrayContaining(['app:assembleDebug', '-PreactNativeArchitectures=x86_64,arm64-v8a']),
    expect.anything()
  );
  expect(output()).toContain(`Binary: ${apkPath}`);
});

it('refuses an unknown --arch before building', async () => {
  await expect(expoCompileAndroid(['--dev', '--arch', 'mips'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message:
        'Invalid option: --arch mips. Pass a comma-separated list of: armeabi-v7a, arm64-v8a, x86, x86_64',
    })
  );
  expect(spawnAsync).not.toHaveBeenCalled();
});

it(`turns off Gradle's build cache with --no-build-cache`, async () => {
  await expoCompileAndroid(['--dev', '--no-build-cache']);

  expect(spawnAsync).toHaveBeenCalledWith(
    '/app/android/gradlew',
    expect.arrayContaining(['--no-build-cache']),
    expect.anything()
  );
});

it('passes --port to the build', async () => {
  await expect(expoCompileAndroid(['--dev', '--port', '8090'])).resolves.toBeUndefined();

  expect(spawnAsync).toHaveBeenCalledWith(
    '/app/android/gradlew',
    expect.arrayContaining(['-PreactNativeDevServerPort=8090']),
    expect.anything()
  );
});

it('reports working while building and done after', async () => {
  const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  let writesWhileBuilding: unknown[][] = [];
  const spawn = jest.mocked(spawnAsync).getMockImplementation()!;
  jest.mocked(isInteractive).mockReturnValue(true);
  jest.mocked(spawnAsync).mockImplementationOnce((command, args, options) => {
    writesWhileBuilding = [...write.mock.calls];
    return spawn(command, args, options);
  });

  try {
    await expoCompileAndroid(['--dev']);

    const id = /:id=(\d+)/.exec(String(write.mock.calls[0]?.[0]))?.[1];
    expect(writesWhileBuilding).toEqual([
      [`\x1b]7501;state=working:app=expo:msg=QnVpbGRpbmcgQW5kcm9pZCBhcHA=:id=${id}\x1b\\`],
    ]);
    expect(write.mock.calls).toEqual([
      [`\x1b]7501;state=working:app=expo:msg=QnVpbGRpbmcgQW5kcm9pZCBhcHA=:id=${id}\x1b\\`],
      [`\x1b]7501;state=clear:id=${id}\x1b\\`],
      ['\x1b]7501;state=done:app=expo:msg=QnVpbGQgY29tcGxldGU=\x1b\\'],
    ]);
  } finally {
    write.mockRestore();
    jest.mocked(isInteractive).mockReturnValue(false);
  }
});

it('builds from a child directory of the project', async () => {
  jest.mocked(process.cwd).mockReturnValue('/app/android');

  await expoCompileAndroid(['--dev']);

  expect(loadEnvFiles).toHaveBeenCalledWith('/app', { mode: 'development' });
  expect(output()).toContain(`Binary: ${apkPath}`);
});

it('copies the app to the output directory', async () => {
  vol.mkdirSync('/app/build');
  await expoCompileAndroid(['--dev', '--output-dir', 'build']);

  expect(removeAsync).toHaveBeenCalledWith('/app/build/app-debug.apk');
  expect(copyAsync).toHaveBeenCalledWith(apkPath, '/app/build/app-debug.apk');
  expect(output()).toContain('Binary: /app/build/app-debug.apk');
});

it('builds a production apk', async () => {
  vol.fromJSON(
    {
      'android/app/build/outputs/apk/release/output-metadata.json': JSON.stringify({
        elements: [{ type: 'SINGLE', outputFile: 'app-release.apk' }],
      }),
    },
    '/app'
  );

  await expoCompileAndroid(['--prod', '--output-type', 'apk']);

  expect(loadEnvFiles).toHaveBeenCalledWith('/app', { mode: 'production' });
  expect(spawnAsync).toHaveBeenCalledWith(
    '/app/android/gradlew',
    [
      'app:assembleRelease',
      '-x',
      'lint',
      '-x',
      'test',
      '--configure-on-demand',
      '--build-cache',
      '-I',
      expect.stringMatching(/build-failure\.init\.gradle$/),
      '-I',
      expect.stringMatching(/mode-check\.init\.gradle$/),
    ],
    {
      cwd: '/app/android',
      stdio: 'inherit',
      env: expect.objectContaining({
        EXPO_COMPILE_BUILD_FAILURE_PATH: expect.stringMatching(/build-failure\.txt$/),
        EXPO_COMPILE_MODE: 'production',
        EXPO_COMPILE_VARIANT: 'release',
      }),
    }
  );
  expect(output()).toContain('Binary: /app/android/app/build/outputs/apk/release/app-release.apk');
});

it('builds a production aab by default', async () => {
  vol.fromJSON({ 'android/app/build/outputs/bundle/release/app-release.aab': '' }, '/app');

  await expoCompileAndroid([]);

  expect(loadEnvFiles).toHaveBeenCalledWith('/app', { mode: 'production' });
  expect(spawnAsync).toHaveBeenCalledWith(
    '/app/android/gradlew',
    [
      'app:bundleRelease',
      '-x',
      'lint',
      '-x',
      'test',
      '--configure-on-demand',
      '--build-cache',
      '-I',
      expect.stringMatching(/build-failure\.init\.gradle$/),
      '-I',
      expect.stringMatching(/mode-check\.init\.gradle$/),
    ],
    {
      cwd: '/app/android',
      stdio: 'inherit',
      env: expect.objectContaining({
        EXPO_COMPILE_BUILD_FAILURE_PATH: expect.stringMatching(/build-failure\.txt$/),
        EXPO_COMPILE_MODE: 'production',
        EXPO_COMPILE_VARIANT: 'release',
      }),
    }
  );
  expect(output()).toContain(
    'Binary: /app/android/app/build/outputs/bundle/release/app-release.aab'
  );
  const done = jest.mocked(event.span).mock.results[0]?.value;
  expect(done).toHaveBeenCalledWith('done', {
    platform: 'android',
    mode: 'production',
    outputType: 'aab',
    outputPath: '/app/android/app/build/outputs/bundle/release/app-release.aab',
  });
});

describe('--device', () => {
  const device = {
    pid: 'emulator-5554',
    name: 'Pixel_9',
    type: 'emulator',
    isBooted: true,
    isAuthorized: true,
  } as const;

  it('builds the ABIs passed to --arch instead of the ABI of the device', async () => {
    jest.mocked(getAttachedDevicesAsync).mockResolvedValue([device]);
    jest.mocked(getDeviceABIsAsync).mockResolvedValue([DeviceABI.arm64v8a]);

    await expect(
      expoCompileAndroid(['--device', 'Pixel_9', '--arch', 'x86_64'])
    ).resolves.toBeUndefined();

    expect(spawnAsync).toHaveBeenCalledWith(
      '/app/android/gradlew',
      expect.arrayContaining(['-PreactNativeArchitectures=x86_64']),
      expect.anything()
    );
    expect(spawnAsync).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.arrayContaining(['-PreactNativeArchitectures=arm64-v8a']),
      expect.anything()
    );
  });

  it('builds only the ABI of the device', async () => {
    jest.mocked(getAttachedDevicesAsync).mockResolvedValue([device]);
    jest.mocked(getDeviceABIsAsync).mockResolvedValue([DeviceABI.arm64v8a, DeviceABI.x8664]);

    await expect(expoCompileAndroid(['--device', 'Pixel_9'])).resolves.toBeUndefined();

    expect(spawnAsync).toHaveBeenCalledWith(
      '/app/android/gradlew',
      expect.arrayContaining(['-PreactNativeArchitectures=arm64-v8a']),
      expect.anything()
    );
  });

  it('refuses --device in production', async () => {
    vol.reset();

    await expect(expoCompileAndroid(['--prod', '--device', 'Pixel_9'])).rejects.toThrow(
      /EXIT_CALLED/
    );

    expect(Log.exit).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          'The --device option only applies to development builds. Build with --dev, or omit --device.',
      })
    );
    expect(loadEnvFiles).not.toHaveBeenCalled();
  });

  it('refuses a device that is not running', async () => {
    jest.mocked(getAttachedDevicesAsync).mockResolvedValue([device]);

    await expect(expoCompileAndroid(['--device', 'Pixel_7'])).rejects.toThrow(/EXIT_CALLED/);

    expect(Log.exit).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          'No connected Android device or emulator matched "Pixel_7" by serial or name.\nAvailable devices:\n  Pixel_9 (emulator-5554, emulator)\nPass a device serial from `adb devices` or a name from the list above to --device.',
      })
    );
    expect(spawnAsync).not.toHaveBeenCalled();
  });

  it(`refuses a device adb doesn't report as ready`, async () => {
    jest
      .mocked(getAttachedDevicesAsync)
      .mockResolvedValue([{ ...device, state: 'offline', isAuthorized: false, isBooted: false }]);

    await expect(expoCompileAndroid(['--device', 'Pixel_9'])).rejects.toThrow(/EXIT_CALLED/);

    expect(Log.exit).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          "Pixel_9 (emulator-5554) isn't ready, adb reports it as offline.\nWait until ADB reports the emulator as ready, then try again.",
      })
    );
    expect(spawnAsync).not.toHaveBeenCalled();
  });
});

it('reports a failed build', async () => {
  jest.mocked(spawnAsync).mockRejectedValueOnce(Object.assign(new Error(), { status: 1 }));

  await expect(expoCompileAndroid(['--dev'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: 'Failed to build Android project. "gradlew" exited with error code 1.',
    })
  );
  expect(event).toHaveBeenCalledWith('build:failed', {
    platform: 'android',
    error: expect.objectContaining({ message: expect.stringContaining('error code 1') }),
  });
  expect(Log.log).not.toHaveBeenCalledWith(expect.stringContaining('Build complete'));
});

it('reports why the build failed', async () => {
  const failure = [
    `Execution failed for task ':app:compileDebugJavaWithJavac'.`,
    'Compilation failed; see the compiler output below.',
    '/app/android/app/src/main/java/com/example/Broken.java:2: error: incompatible types: String cannot be converted to int',
  ].join('\n');
  vol.fromJSON({ 'build-failure.txt': `${failure}\n` }, '/tmp');
  jest.mocked(spawnAsync).mockRejectedValueOnce(Object.assign(new Error(), { status: 1 }));

  await expect(expoCompileAndroid(['--dev'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: `Failed to build Android project. "gradlew" exited with error code 1.\n${failure}`,
    })
  );
});

it('reports why the mode check refused the build', async () => {
  const refusal =
    "The release variant is in React Native's debuggableVariants, so it would be built without its JS bundle. Remove release from debuggableVariants in android/app/build.gradle, or build with --dev.";
  vol.fromJSON(
    {
      'build-failure.txt': `A problem occurred configuring project ':app'.\n${refusal}\n`,
      'mode-check.txt': refusal,
    },
    '/tmp'
  );
  jest.mocked(spawnAsync).mockRejectedValueOnce(Object.assign(new Error(), { status: 1 }));

  await expect(expoCompileAndroid(['--prod', '--output-type', 'apk'])).rejects.toThrow(
    /EXIT_CALLED/
  );

  expect(Log.exit).toHaveBeenCalledWith(expect.objectContaining({ message: refusal }));
});

it(`reports when Java isn't set up`, async () => {
  delete process.env.JAVA_HOME;
  const stderr =
    'The operation couldn’t be completed. Unable to locate a Java Runtime.\nPlease visit http://www.java.com for information on installing Java.';
  jest
    .mocked(spawnAsync)
    .mockRejectedValueOnce(Object.assign(new Error(), { status: 1 }))
    .mockRejectedValueOnce(Object.assign(new Error(), { status: 1, stderr }));

  await expect(expoCompileAndroid(['--dev'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: `Failed to build Android project. Java isn't set up to run Gradle: ${stderr}\nInstall JDK 17 or later (Android Studio includes one) and set JAVA_HOME to it.`,
    })
  );
});

it('reports when gradlew cannot start', async () => {
  jest
    .mocked(spawnAsync)
    .mockRejectedValueOnce(Object.assign(new Error(), { code: 'EACCES', status: null }));

  await expect(expoCompileAndroid(['--dev'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: 'Failed to build Android project. Could not run "gradlew" (EACCES).',
    })
  );
});

it('stops gradlew and fails when compile is terminated', async () => {
  let fail: ((error: Error) => void) | undefined;
  const kill = jest.fn(() => fail?.(Object.assign(new Error(), { status: 1, signal: null })));
  jest
    .mocked(spawnAsync)
    .mockImplementationOnce(
      () => Object.assign(new Promise((_, reject) => (fail = reject)), { child: { kill } }) as any
    );
  const listeners = process.listeners('SIGTERM');
  const reraise = jest.spyOn(process, 'kill').mockImplementation(() => true);

  const compile = expoCompileAndroid(['--dev']);
  while (!fail) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  process.emit('SIGTERM', 'SIGTERM');

  await expect(compile).rejects.toThrow(/EXIT_CALLED/);
  listeners.forEach((listener) => process.on('SIGTERM', listener));
  expect(kill).toHaveBeenCalledWith('SIGTERM');
  expect(Log.exception).toHaveBeenCalledWith(
    expect.objectContaining({
      message: 'Failed to build Android project. "gradlew" was stopped by SIGTERM.',
    })
  );
  expect(reraise).toHaveBeenCalledWith(process.pid, 'SIGTERM');
  expect(Log.exit).toHaveBeenCalledWith('', 143);
  reraise.mockRestore();
});

it('reports when gradlew is stopped by a signal', async () => {
  jest
    .mocked(spawnAsync)
    .mockRejectedValueOnce(Object.assign(new Error(), { signal: 'SIGKILL', status: null }));

  await expect(expoCompileAndroid(['--dev'])).rejects.toThrow(/EXIT_CALLED/);

  expect(Log.exit).toHaveBeenCalledWith(
    expect.objectContaining({
      message: 'Failed to build Android project. "gradlew" was stopped by SIGKILL.',
    }),
    137
  );
});
