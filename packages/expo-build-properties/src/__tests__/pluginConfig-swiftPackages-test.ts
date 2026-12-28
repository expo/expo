import type { validateConfig as validateConfigType } from '../pluginConfig';

jest.mock('expo/config-plugins', () => ({
  ...jest.requireActual('expo/config-plugins'),
  WarningAggregator: { addWarningIOS: jest.fn() },
}));

const SWIFT_PACKAGE_CHECKS = 'expo/scripts/spm/swift-packages';

const swiftPackage = {
  url: 'https://github.com/apple/swift-collections.git',
  version: '1.1.4',
  products: ['Collections'],
};

const FIX_ENTRY =
  'Fix this entry in the expo-build-properties config: each entry needs a `url` (an https, ssh, or git@host:path address), an exact `version` such as "1.2.3", and a non-empty `products` list.';

const moduleNotFound = (message: string) =>
  Object.assign(new Error(message), { code: 'MODULE_NOT_FOUND' });

function loadPluginConfig(loadChecks?: () => unknown) {
  jest.resetModules();
  if (loadChecks) {
    jest.doMock(SWIFT_PACKAGE_CHECKS, loadChecks);
  } else {
    jest.dontMock(SWIFT_PACKAGE_CHECKS);
  }
  const {
    validateConfig,
  }: { validateConfig: typeof validateConfigType } = require('../pluginConfig');
  const { addWarningIOS }: { addWarningIOS: jest.Mock } =
    require('expo/config-plugins').WarningAggregator;
  return { validateConfig, addWarningIOS };
}

describe('ios.swiftPackages checks from expo', () => {
  it.each([
    ['url without a package name', { ...swiftPackage, url: 'https://github.com/acme/.git' }],
    ['range version', { ...swiftPackage, version: '^1.2.3' }],
    ['missing version', { url: swiftPackage.url, products: swiftPackage.products }],
    ['url with whitespace', { ...swiftPackage, url: 'https://127.0.0.1/Kit With Spaces.git' }],
    ['url that is not a URL', { ...swiftPackage, url: 'github.com/acme/Kit.git' }],
    ['url with a double quote', { ...swiftPackage, url: `${swiftPackage.url}"` }],
    ['empty products', { ...swiftPackage, products: [] }],
    ['empty product name', { ...swiftPackage, products: [''] }],
  ])('rejects a %s with the message of the expo SwiftPM plugin', (_, entry) => {
    const {
      swiftPackageProblem,
    }: { swiftPackageProblem: (entry: unknown) => string | null } = require(SWIFT_PACKAGE_CHECKS);
    const { validateConfig } = loadPluginConfig();
    const problem = swiftPackageProblem(entry);

    expect(problem).not.toBeNull();
    expect(() => validateConfig({ ios: { swiftPackages: [swiftPackage, entry] } })).toThrow(
      new Error(`\`ios.swiftPackages[1]\` ${problem}. ${FIX_ENTRY}`)
    );
  });

  it('accepts a usable package without a warning', () => {
    const { validateConfig, addWarningIOS } = loadPluginConfig();

    expect(() => validateConfig({ ios: { swiftPackages: [swiftPackage] } })).not.toThrow();
    expect(addWarningIOS).not.toHaveBeenCalled();
  });

  it('does not load the checks when there are no Swift packages', () => {
    const { validateConfig } = loadPluginConfig(() => {
      throw new SyntaxError('Unexpected token');
    });

    expect(() => validateConfig({ ios: { swiftPackages: [] } })).not.toThrow();
    expect(() => validateConfig({})).not.toThrow();
  });

  it.each([
    `Cannot find module '${SWIFT_PACKAGE_CHECKS}' from 'src/pluginConfig.ts'`,
    `Cannot find module '/app/node_modules/expo/scripts/spm/swift-packages.js'`,
    `Cannot find module 'C:\\app\\node_modules\\expo\\scripts\\spm\\swift-packages.js'`,
  ])('skips the checks with one warning when expo has no checks: %s', (message) => {
    const { validateConfig, addWarningIOS } = loadPluginConfig(() => {
      throw moduleNotFound(message);
    });

    expect(() =>
      validateConfig({ ios: { swiftPackages: [{ ...swiftPackage, version: '^1.2.3' }] } })
    ).not.toThrow();
    expect(addWarningIOS).toHaveBeenCalledTimes(1);
    expect(addWarningIOS).toHaveBeenCalledWith(
      'swiftPackages',
      'The entries in `ios.swiftPackages` were not checked, because the installed expo package has no expo/scripts/spm/swift-packages module. Upgrade expo to the version that matches expo-build-properties.'
    );
  });

  it('rethrows a module the checks require that is missing', () => {
    const error = moduleNotFound(
      `Cannot find module './manifests'\nRequire stack:\n- /app/node_modules/expo/scripts/spm/swift-packages.js`
    );
    const { validateConfig } = loadPluginConfig(() => {
      throw error;
    });

    expect(() => validateConfig({ ios: { swiftPackages: [swiftPackage] } })).toThrow(error);
  });

  it('rethrows an error other than a missing module', () => {
    const error = new SyntaxError('Unexpected token');
    const { validateConfig } = loadPluginConfig(() => {
      throw error;
    });

    expect(() => validateConfig({ ios: { swiftPackages: [swiftPackage] } })).toThrow(error);
  });
});
