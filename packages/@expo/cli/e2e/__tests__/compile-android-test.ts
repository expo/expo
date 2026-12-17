import fs from 'fs/promises';

import { executeExpoAsync } from '../utils/expo';
import { getLoadedModulesAsync, projectRoot } from './utils';

const originalForceColor = process.env.FORCE_COLOR;
const originalCI = process.env.CI;

beforeAll(async () => {
  await fs.mkdir(projectRoot, { recursive: true });
  process.env.FORCE_COLOR = '0';
  process.env.CI = '1';
});

afterAll(() => {
  process.env.FORCE_COLOR = originalForceColor;
  process.env.CI = originalCI;
});

it('loads expected modules by default', async () => {
  const modules = await getLoadedModulesAsync(
    `require('../../build/src/compile/android').expoCompileAndroid`
  );
  expect(modules).toStrictEqual([
    '@expo/cli/build/src/compile/android/help.js',
    '@expo/cli/build/src/compile/android/index.js',
    '@expo/cli/build/src/compile/args.js',
    '@expo/cli/build/src/log.js',
    '@expo/cli/build/src/utils/errors.js',
    '@expo/cli/build/src/utils/findUp.js',
  ]);
});

it('runs `npx expo compile:android --help`', async () => {
  const results = await executeExpoAsync(projectRoot, ['compile:android', '--help']);
  expect(results.stdout).toMatchInlineSnapshot(`
    "
      Info
        Build the Android app binary locally

      Usage
        $ npx expo compile:android

      Options
        --dev                    Build in development mode
        --prod                   Build in production mode (default)
        --device <device>        Serial or name of a connected device. Builds only its ABI
        --arch <archs>           Comma-separated ABIs to build for. Overrides the device ABI
        --output-dir <dir>       Directory to copy the built app to
        --output-type <apk|aab>  Type of app binary to build
        --no-build-cache         Build without Gradle's build cache
        --port <port>            Dev server port the app connects to. Default: 8081
        -h, --help               Usage info

      Build the app in development mode:
        $ npx expo compile:android --dev

      Copy the built app into a folder in your project:
        $ npx expo compile:android --dev --output-dir ./build
    "
  `);
});
