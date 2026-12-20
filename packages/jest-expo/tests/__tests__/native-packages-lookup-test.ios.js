const fs = require('fs');
const os = require('os');
const path = require('path');

const FIXTURES_DIRECTORY = path.join(__dirname, '../__fixtures__');

// An app with isolated `node_modules`, like pnpm makes it. The app links its own dependencies,
// and the dependencies of each other package are links next to it.
const appDirectory = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), 'jest-expo-native-packages-'))
);
const consumerStoreDirectory = path.join(
  appDirectory,
  'node_modules/.pnpm/consumer@0.0.0/node_modules'
);

function link(fixtureName, linkPath) {
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  fs.symlinkSync(path.join(FIXTURES_DIRECTORY, fixtureName), linkPath, 'dir');
}

link('native-package', path.join(appDirectory, 'node_modules/jest-expo-fixture-native-package'));
link(
  'native-package-broken',
  path.join(appDirectory, 'node_modules/jest-expo-fixture-broken-package')
);
link(
  'native-package-cycle',
  path.join(appDirectory, 'node_modules/jest-expo-fixture-cycle-package')
);
link(
  'native-package-views',
  path.join(consumerStoreDirectory, 'jest-expo-fixture-native-package-views')
);
fs.mkdirSync(path.join(consumerStoreDirectory, 'consumer'));
fs.writeFileSync(
  path.join(consumerStoreDirectory, 'consumer/package.json'),
  JSON.stringify({ name: 'consumer', version: '0.0.0' })
);
fs.writeFileSync(
  path.join(consumerStoreDirectory, 'consumer/index.js'),
  "module.exports = () => globalThis.expo.packages['jest-expo-fixture-native-package-views'];\n"
);

// Jest runs from the app folder. It's not a mock function, because the tests reset them.
process.cwd = () => appDirectory;

const { requireNative, requireOptionalNative } = require('expo-modules-core');

afterAll(() => {
  fs.rmSync(appDirectory, { recursive: true, force: true });
});

describe('lookup of the package mocks of Expo Modules API 2.0', () => {
  it('finds a dependency of the app', () => {
    const { ExampleModule } = requireNative('jest-expo-fixture-native-package');
    const exampleModulePath = path.join(
      appDirectory,
      'node_modules/jest-expo-fixture-native-package/src/ExampleModule'
    );

    expect(ExampleModule).toBeInstanceOf(globalThis.expo.NativeModule);
    expect(require(exampleModulePath)).toBe(ExampleModule);
  });

  it('finds a dependency of another package from the code of that package', () => {
    const readPackage = require(path.join(consumerStoreDirectory, 'consumer'));

    expect(requireOptionalNative('jest-expo-fixture-native-package-views')).toBeNull();
    expect(readPackage().OtherView.displayName).toBe('OtherView');
  });

  it('throws the error of a mock that fails to load on each read', () => {
    const message =
      "Cannot load the Jest mock of the 'jest-expo-fixture-broken-package' package from " +
      `'${path.join(FIXTURES_DIRECTORY, 'native-package-broken/mocks/native.js')}': ` +
      'Example error in the mock';

    expect(() => requireOptionalNative('jest-expo-fixture-broken-package')).toThrow(message);
    expect(() => requireOptionalNative('jest-expo-fixture-broken-package')).toThrow(message);
  });

  it('throws when a mock reads its own package while it loads', () => {
    expect(() => requireOptionalNative('jest-expo-fixture-cycle-package')).toThrow(
      "The Jest mock of the 'jest-expo-fixture-cycle-package' package reads its own package while it loads"
    );
  });
});
