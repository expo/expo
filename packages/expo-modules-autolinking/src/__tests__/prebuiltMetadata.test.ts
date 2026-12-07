import { vol } from 'memfs';
import path from 'path';

import { findModulesAsync } from '../autolinking/findModules';
import type { LinkingOptionsLoader } from '../commands/autolinkingOptions';
import { resolvePrebuiltMetadataAsync } from '../prebuiltMetadata';
import { createReactNativeConfigAsync } from '../reactNativeConfig';

jest.mock('../autolinking/findModules', () => ({ findModulesAsync: jest.fn() }));
jest.mock('../reactNativeConfig', () => ({ createReactNativeConfigAsync: jest.fn() }));

const externalConfigsDir = path.join(__dirname, '..', '..', 'external-configs', 'ios');

const optionsLoader = {
  getCommandRoot: () => '/app',
  getAppRoot: async () => '/app',
  getPlatformOptions: async () => ({}),
} as unknown as LinkingOptionsLoader;

const config = (products: object[]) => JSON.stringify({ products });

const findModulesMock = jest.mocked(findModulesAsync) as jest.Mock;
const createReactNativeConfigMock = jest.mocked(createReactNativeConfigAsync) as jest.Mock;

const APP_ROOT = '/app';
const PACKAGE_VERSION = '15.15.4';
const VERSIONS = { reactNativeVersion: '0.87.1', hermesVersion: '250829098.0.17' };
const VERSION_PREFIX = `${PACKAGE_VERSION}/${VERSIONS.reactNativeVersion}/${VERSIONS.hermesVersion}`;

/** findExpoRepoRoot() resolves this from its own location, so a test that wants the
 * monorepo candidates has to plant the marker it probes for. */
const REPO_ROOT = path.resolve(__dirname, '../../../..');
const MONOREPO_BASE = path.join(REPO_ROOT, 'packages/precompile/.build');
const REPO_MARKER = path.join(REPO_ROOT, 'packages/expo-modules-core/spm.config.json');

function mockInternalPackage(name: string, products: unknown[], { inRepo = false } = {}) {
  const packageRoot = `${APP_ROOT}/node_modules/${name}`;
  vol.fromJSON(
    {
      'package.json': JSON.stringify({ name }),
      'spm.config.json': JSON.stringify({ products }),
    },
    packageRoot
  );
  if (inRepo) {
    vol.fromJSON({ [REPO_MARKER]: '{}' });
  }
  findModulesMock.mockResolvedValue({ [name]: { path: packageRoot } });
  return packageRoot;
}

/** Accumulates across calls so a test can install more than one external package. */
let externalDependencies: Record<string, unknown> = {};

function mockExternalPackage(
  name: string,
  products: unknown[],
  { iosVersion, manifestVersion }: { iosVersion?: string; manifestVersion?: string } = {}
) {
  const packageRoot = `${APP_ROOT}/node_modules/${name}`;
  vol.fromJSON({
    [`${externalConfigsDir}/${name}/spm.config.json`]: JSON.stringify({ products }),
    [`${packageRoot}/package.json`]: JSON.stringify({ name, version: manifestVersion }),
  });
  externalDependencies[name] = {
    root: packageRoot,
    name,
    ...(iosVersion && { platforms: { ios: { version: iosVersion } } }),
  };
  createReactNativeConfigMock.mockResolvedValue({ dependencies: externalDependencies });
  return packageRoot;
}

beforeEach(() => {
  vol.reset();
  // The resolver falls back to this variable, so an exported one would silently add a
  // candidate base and turn the suite red on a machine set up for the pipeline.
  delete process.env.EXPO_PRECOMPILED_MODULES_PATH;
  externalDependencies = {};
  findModulesMock.mockResolvedValue({});
  createReactNativeConfigMock.mockResolvedValue({ dependencies: {} });
});

describe('resolvePrebuiltMetadataAsync artifact locator', () => {
  it('locates an internal product and its shared SPM dependencies, without a version prefix', async () => {
    const packageRoot = mockInternalPackage('expo-image', [
      { name: 'ExpoImage', podName: 'ExpoImage', spmPackages: [{ productName: 'Lottie' }] },
    ]);

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoImage?.artifact).toEqual({
      bases: [`${packageRoot}/prebuilds/output`],
      debug: {
        dir: 'debug/xcframeworks',
        framework: 'debug/xcframeworks/ExpoImage.xcframework',
        tarball: 'debug/xcframeworks/ExpoImage.tar.gz',
      },
      release: {
        dir: 'release/xcframeworks',
        framework: 'release/xcframeworks/ExpoImage.xcframework',
        tarball: 'release/xcframeworks/ExpoImage.tar.gz',
      },
      sharedSpmDeps: {
        Lottie: {
          bases: [`${packageRoot}/prebuilds/spm-deps/Lottie`],
          debug: 'debug/Lottie.xcframework',
          release: 'release/Lottie.xcframework',
        },
      },
    });
  });

  it('describes an external product completely, under its own version prefix', async () => {
    const packageRoot = mockExternalPackage(
      'react-native-svg',
      [{ name: 'RNSVG', podName: 'RNSVG', spmPackages: [{ productName: 'SVGNative' }] }],
      { iosVersion: PACKAGE_VERSION }
    );

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, {
      mode: 'app-plan',
      ...VERSIONS,
    });

    expect(document.RNSVG?.artifact).toEqual({
      bases: [
        `${packageRoot}/prebuilds/output/${VERSION_PREFIX}`,
        `${packageRoot}/prebuilds/output`,
      ],
      debug: {
        dir: 'debug/xcframeworks',
        framework: 'debug/xcframeworks/RNSVG.xcframework',
        tarball: 'debug/xcframeworks/RNSVG.tar.gz',
        remoteKey: `react-native-svg/output/${VERSION_PREFIX}/debug/xcframeworks/RNSVG.tar.gz`,
      },
      release: {
        dir: 'release/xcframeworks',
        framework: 'release/xcframeworks/RNSVG.xcframework',
        tarball: 'release/xcframeworks/RNSVG.tar.gz',
        remoteKey: `react-native-svg/output/${VERSION_PREFIX}/release/xcframeworks/RNSVG.tar.gz`,
      },
      sharedSpmDeps: {
        SVGNative: {
          bases: [`${packageRoot}/prebuilds/spm-deps/SVGNative`],
          debug: 'debug/SVGNative.xcframework',
          release: 'release/SVGNative.xcframework',
        },
      },
    });
  });

  it('prefers a custom modules path over the package-bundled directory', async () => {
    const packageRoot = mockInternalPackage('expo-image', [
      { name: 'ExpoImage', podName: 'ExpoImage' },
    ]);

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, {
      mode: 'app-plan',
      customModulesPath: '/custom',
    });

    expect(document.ExpoImage?.artifact.bases).toEqual([
      '/custom/expo-image/output',
      `${packageRoot}/prebuilds/output`,
    ]);
  });

  it('offers the monorepo build directory when running inside an expo checkout', async () => {
    const packageRoot = mockInternalPackage(
      'expo-image',
      [{ name: 'ExpoImage', podName: 'ExpoImage', spmPackages: [{ productName: 'Lottie' }] }],
      { inRepo: true }
    );

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoImage?.artifact.bases).toEqual([
      `${MONOREPO_BASE}/expo-image/output`,
      `${packageRoot}/prebuilds/output`,
    ]);
    expect(document.ExpoImage?.artifact.sharedSpmDeps.Lottie?.bases).toEqual([
      `${MONOREPO_BASE}/.spm-deps/Lottie`,
      `${packageRoot}/prebuilds/spm-deps/Lottie`,
    ]);
  });

  it('keeps the monorepo directory for shared SPM deps that a custom path replaces for products', async () => {
    const packageRoot = mockInternalPackage(
      'expo-image',
      [{ name: 'ExpoImage', podName: 'ExpoImage', spmPackages: [{ productName: 'Lottie' }] }],
      { inRepo: true }
    );

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, {
      mode: 'app-plan',
      customModulesPath: '/custom',
    });

    expect(document.ExpoImage?.artifact.bases).toEqual([
      '/custom/expo-image/output',
      `${packageRoot}/prebuilds/output`,
    ]);
    expect(document.ExpoImage?.artifact.sharedSpmDeps.Lottie?.bases).toEqual([
      '/custom/.spm-deps/Lottie',
      `${MONOREPO_BASE}/.spm-deps/Lottie`,
      `${packageRoot}/prebuilds/spm-deps/Lottie`,
    ]);
  });

  it('never versions an internal product, whatever versions the caller supplies', async () => {
    const packageRoot = mockInternalPackage('expo-image', [
      { name: 'ExpoImage', podName: 'ExpoImage' },
    ]);

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, {
      mode: 'app-plan',
      ...VERSIONS,
    });

    expect(document.ExpoImage?.artifact.bases).toEqual([`${packageRoot}/prebuilds/output`]);
    expect(document.ExpoImage?.artifact.debug).not.toHaveProperty('remoteKey');
  });

  it('omits the remote key for internal products, which the store never holds', async () => {
    mockInternalPackage('expo-image', [{ name: 'ExpoImage', podName: 'ExpoImage' }]);

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoImage?.artifact.release).not.toHaveProperty('remoteKey');
  });

  it('names artifacts after the product, not the pod', async () => {
    mockInternalPackage('expo-image', [{ name: 'ExpoImageCore', podName: 'ExpoImage' }]);

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoImage?.artifact.debug.framework).toBe(
      'debug/xcframeworks/ExpoImageCore.xcframework'
    );
  });

  it('lets an explicit null custom path suppress the environment fallback', async () => {
    const packageRoot = mockInternalPackage('expo-image', [
      { name: 'ExpoImage', podName: 'ExpoImage' },
    ]);
    process.env.EXPO_PRECOMPILED_MODULES_PATH = '/from-env';

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, {
      mode: 'app-plan',
      customModulesPath: null,
    });

    expect(document.ExpoImage?.artifact.bases).toEqual([`${packageRoot}/prebuilds/output`]);
  });

  it('reads the environment fallback when the caller says nothing', async () => {
    const packageRoot = mockInternalPackage('expo-image', [
      { name: 'ExpoImage', podName: 'ExpoImage' },
    ]);
    process.env.EXPO_PRECOMPILED_MODULES_PATH = '/from-env';

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoImage?.artifact.bases).toEqual([
      '/from-env/expo-image/output',
      `${packageRoot}/prebuilds/output`,
    ]);
  });

  it('prefixes each external package with its own version', async () => {
    const svgRoot = mockExternalPackage('react-native-svg', [{ podName: 'RNSVG' }], {
      iosVersion: '15.15.4',
    });
    const screensRoot = mockExternalPackage('react-native-screens', [{ podName: 'RNScreens' }], {
      iosVersion: '4.26.0',
    });

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, {
      mode: 'app-plan',
      ...VERSIONS,
    });

    const suffix = `${VERSIONS.reactNativeVersion}/${VERSIONS.hermesVersion}`;
    expect(document.RNSVG?.artifact.bases).toEqual([
      `${svgRoot}/prebuilds/output/15.15.4/${suffix}`,
      `${svgRoot}/prebuilds/output`,
    ]);
    expect(document.RNSVG?.artifact.debug.remoteKey).toBe(
      `react-native-svg/output/15.15.4/${suffix}/debug/xcframeworks/RNSVG.tar.gz`
    );
    expect(document.RNScreens?.artifact.bases).toEqual([
      `${screensRoot}/prebuilds/output/4.26.0/${suffix}`,
      `${screensRoot}/prebuilds/output`,
    ]);
    expect(document.RNScreens?.artifact.release.remoteKey).toBe(
      `react-native-screens/output/4.26.0/${suffix}/release/xcframeworks/RNScreens.tar.gz`
    );
  });

  it('falls back to the package manifest when the React Native config carries no ios version', async () => {
    const packageRoot = mockExternalPackage('react-native-svg', [{ podName: 'RNSVG' }], {
      manifestVersion: '15.15.4',
    });

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, {
      mode: 'app-plan',
      ...VERSIONS,
    });

    expect(document.RNSVG?.artifact.bases).toEqual([
      `${packageRoot}/prebuilds/output/${VERSION_PREFIX}`,
      `${packageRoot}/prebuilds/output`,
    ]);
  });

  it('prefers the React Native config version over the package manifest', async () => {
    mockExternalPackage('react-native-svg', [{ podName: 'RNSVG' }], {
      iosVersion: '15.15.4',
      manifestVersion: '9.9.9',
    });

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, {
      mode: 'app-plan',
      ...VERSIONS,
    });

    expect(document.RNSVG?.artifact.debug.remoteKey).toBe(
      `react-native-svg/output/${VERSION_PREFIX}/debug/xcframeworks/RNSVG.tar.gz`
    );
  });

  it.each([
    ['the package version', {}, VERSIONS],
    [
      'the React Native version',
      { iosVersion: PACKAGE_VERSION },
      { ...VERSIONS, reactNativeVersion: undefined },
    ],
    [
      'the Hermes version',
      { iosVersion: PACKAGE_VERSION },
      { ...VERSIONS, hermesVersion: undefined },
    ],
  ])('leaves an external product unversioned when %s is missing', async (_, pkg, versions) => {
    const packageRoot = mockExternalPackage('react-native-svg', [{ podName: 'RNSVG' }], pkg);

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, {
      mode: 'app-plan',
      ...versions,
    });

    expect(document.RNSVG?.artifact.bases).toEqual([`${packageRoot}/prebuilds/output`]);
    expect(document.RNSVG?.artifact.debug.remoteKey).toBe(
      'react-native-svg/output/debug/xcframeworks/RNSVG.tar.gz'
    );
    expect(document.RNSVG?.artifact.release.remoteKey).toBe(
      'react-native-svg/output/release/xcframeworks/RNSVG.tar.gz'
    );
  });
});

describe('resolvePrebuiltMetadataAsync', () => {
  beforeEach(() => {
    vol.reset();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.mocked(findModulesAsync).mockResolvedValue({
      'expo-modules-core': {
        name: 'expo-modules-core',
        path: '/app/node_modules/expo-modules-core',
        version: '58.0.0',
      },
    });
    jest.mocked(createReactNativeConfigAsync).mockResolvedValue({
      root: '/app',
      reactNativePath: '/app/node_modules/react-native',
      project: {},
      dependencies: {
        'react-native-worklets': {
          root: '/app/node_modules/react-native-worklets',
          name: 'react-native-worklets',
          platforms: {},
        },
      },
    });
    vol.fromJSON({
      '/app/node_modules/expo-modules-core/package.json': '{ "name": "expo-modules-core" }',
      '/app/node_modules/expo-modules-core/spm.config.json': config([
        {
          name: 'ExpoModulesCore',
          podName: 'ExpoModulesCore',
          platforms: ['iOS("16.4")', 'macOS("13.0")'],
        },
        {
          name: 'ExpoModulesWorkletsAdapter',
          podName: 'ExpoModulesWorkletsAdapter',
          sourceOnly: true,
          platforms: ['iOS(.v15)'],
        },
        { name: 'ExpoFloorless', podName: 'ExpoFloorless' },
        {
          name: 'ExpoSpmCoordinates',
          podName: 'ExpoSpmCoordinates',
          spmPackages: [
            {
              url: 'https://github.com/SDWebImage/SDWebImage.git',
              productName: 'SDWebImage',
              version: { exact: '5.21.6' },
            },
            {
              url: 'https://github.com/SDWebImage/libavif-Xcode.git',
              productName: 'libavif',
              version: { from: '1.0.0' },
            },
            {
              url: 'https://github.com/expo/spm-branch.git',
              productName: 'Branchy',
              version: { branch: 'main' },
            },
            {
              url: 'https://github.com/expo/spm-revision.git',
              productName: 'Pinned',
              version: { revision: 'c0ffee' },
            },
            {
              url: 'https://github.com/expo/spm-floating.git',
              productName: 'Floating',
            },
            {
              url: 'https://github.com/expo/spm-numeric.git',
              productName: 'Numeric',
              version: { exact: 5 },
            },
            {
              url: 'https://github.com/expo/spm-ambiguous.git',
              productName: 'Ambiguous',
              version: { exact: '1.0.0', branch: 'main' },
            },
            {
              url: 'https://github.com/expo/spm-renamed.git',
              productName: 'Renamed',
              packageName: 'spm-renamed',
              version: { exact: '2.0.0' },
            },
            {
              url: '',
              productName: 'Urlless',
              version: { exact: '3.0.0' },
            },
            {
              url: 'https://github.com/expo/spm-anonymous.git',
              productName: '',
              version: { exact: '4.0.0' },
            },
          ],
        },
        {
          name: 'ExpoWithDeps',
          podName: 'ExpoWithDeps',
          spmPackages: [
            { productName: 'SDWebImage' },
            { packageName: 'nameless-package' },
            { productName: 'libavif' },
          ],
        },
        {
          name: 'ExpoSpmGated',
          podName: 'ExpoSpmGated',
          spmPackages: [
            {
              url: 'https://github.com/SDWebImage/libavif-Xcode.git',
              productName: 'libavif',
              version: { exact: '1.0.0' },
              manifestPatches: [{ find: 'aom', replace: 'dav1d' }],
              variants: [
                {
                  name: 'core',
                  when: { podfileProperty: 'expo-image.disable-libdav1d', equals: 'true' },
                  manifestPatches: [{ find: 'aom', replace: '' }],
                },
              ],
            },
            {
              url: 'https://github.com/SDWebImage/libdav1d-Xcode.git',
              productName: 'libdav1d',
              version: { exact: '1.2.0' },
              autolinkWhen: {
                podfileProperty: 'expo-image.disable-libdav1d',
                disabledValue: 'true',
              },
            },
            {
              url: 'https://github.com/expo/spm-gate-opt-in.git',
              productName: 'GateOptIn',
              version: { exact: '1.0.0' },
              autolinkWhen: { podfileProperty: 'expo.flag', equals: 'true' },
            },
            {
              url: 'https://github.com/expo/spm-gate-both-values.git',
              productName: 'GateBothValues',
              version: { exact: '1.0.0' },
              autolinkWhen: { podfileProperty: 'expo.flag', disabledValue: 'true', equals: 'true' },
            },
            {
              url: 'https://github.com/expo/spm-gate-string.git',
              productName: 'GateString',
              version: { exact: '1.0.0' },
              autolinkWhen: 'never',
            },
            {
              url: 'https://github.com/expo/spm-gate-no-property.git',
              productName: 'GateNoProperty',
              version: { exact: '1.0.0' },
              autolinkWhen: { disabledValue: 'true' },
            },
            {
              url: 'https://github.com/expo/spm-gate-empty-property.git',
              productName: 'GateEmptyProperty',
              version: { exact: '1.0.0' },
              autolinkWhen: { podfileProperty: '' },
            },
            {
              url: 'https://github.com/expo/spm-gate-number-property.git',
              productName: 'GateNumberProperty',
              version: { exact: '1.0.0' },
              autolinkWhen: { podfileProperty: 1 },
            },
            {
              url: 'https://github.com/expo/spm-variant-unnamed.git',
              productName: 'VariantUnnamed',
              version: { exact: '1.0.0' },
              variants: [{ when: { podfileProperty: 'expo.flag', equals: 'true' } }],
            },
            {
              url: 'https://github.com/expo/spm-variant-boolean.git',
              productName: 'VariantBoolean',
              version: { exact: '1.0.0' },
              variants: [{ name: 'off', when: { podfileProperty: 'expo.flag', equals: true } }],
            },
            {
              url: 'https://github.com/expo/spm-variant-escaping.git',
              productName: 'VariantEscaping',
              version: { exact: '1.0.0' },
              variants: [{ name: '..', when: { podfileProperty: 'expo.flag', equals: 'true' } }],
            },
            {
              url: 'https://github.com/expo/spm-variant-double-dot.git',
              productName: 'VariantDoubleDot',
              version: { exact: '1.0.0' },
              variants: [
                { name: 'core..v2', when: { podfileProperty: 'expo.flag', equals: 'true' } },
              ],
            },
            {
              url: 'https://github.com/expo/spm-variant-value-key.git',
              productName: 'VariantValueKey',
              version: { exact: '1.0.0' },
              variants: [{ name: 'core', when: { podfileProperty: 'expo.flag', value: 'true' } }],
            },
            {
              url: 'https://github.com/expo/spm-gate-null-equals.git',
              productName: 'GateNullEquals',
              version: { exact: '1.0.0' },
              autolinkWhen: { podfileProperty: 'expo.flag', equals: null },
            },
            {
              url: 'https://github.com/expo/spm-gate-boolean-disabled.git',
              productName: 'GateBooleanDisabled',
              version: { exact: '1.0.0' },
              autolinkWhen: { podfileProperty: 'expo.flag', disabledValue: true },
            },
            {
              url: 'https://github.com/expo/spm-variant-extra-key.git',
              productName: 'VariantExtraKey',
              version: { exact: '1.0.0' },
              variants: [
                {
                  name: 'core',
                  when: { podfileProperty: 'expo.flag', equals: 'true', disabledValue: 'true' },
                },
              ],
            },
            {
              url: 'https://github.com/expo/spm-variant-two.git',
              productName: 'VariantTwo',
              version: { exact: '1.0.0' },
              variants: [
                { name: 'core', when: { podfileProperty: 'expo.flag', equals: 'true' } },
                { name: 'Core', when: { podfileProperty: 'expo.other', equals: 'true' } },
              ],
            },
            {
              url: 'https://github.com/expo/spm-gate-pod-name.git',
              productName: 'GatePodName',
              version: { exact: '1.0.0' },
              autolinkWhen: { podName: 'ExpoCamera' },
            },
            {
              url: 'https://github.com/expo/spm-variants-null.git',
              productName: 'VariantsNull',
              version: { exact: '1.0.0' },
              variants: null,
            },
            {
              url: 'https://github.com/expo/spm-variant-no-patches.git',
              productName: 'VariantNoPatches',
              version: { exact: '1.0.0' },
              variants: [{ name: 'core', when: { podfileProperty: 'expo.flag', equals: 'true' } }],
            },
          ],
        },
        { name: 'ExpoMacOnly', podName: 'ExpoMacOnly', platforms: ['macOS("13.0")'] },
        { name: 'ExpoOddFloor', podName: 'ExpoOddFloor', platforms: ['iOS(SomeConstant)'] },
        {
          name: 'ExpoTwoFloors',
          podName: 'ExpoTwoFloors',
          platforms: ['iOS(.v16)', 'iOS("16.4")'],
        },
        {
          name: 'ExpoGatedByProperty',
          podName: 'ExpoGatedByProperty',
          autolinkWhen: {
            podfileProperty: 'expo.camera.barcode-scanner-enabled',
            disabledValue: 'false',
          },
        },
        {
          name: 'ExpoEnabledByProperty',
          podName: 'ExpoEnabledByProperty',
          sourceOnly: true,
          manifestOnly: true,
          autolinkWhen: {
            podfileProperty: 'expo.sqlite.withSQLiteVecExtension',
            equals: 'true',
          },
        },
        {
          name: 'ExpoConditionBothValues',
          podName: 'ExpoConditionBothValues',
          autolinkWhen: {
            podfileProperty: 'expo.flag',
            disabledValue: 'false',
            equals: 'true',
          },
        },
        {
          name: 'ExpoGatedByPod',
          podName: 'ExpoGatedByPod',
          autolinkWhen: { podName: 'ExpoCamera', reason: 'companion' },
        },
        {
          name: 'ExpoConditionString',
          podName: 'ExpoConditionString',
          autolinkWhen: 'ExpoCamera',
        },
        {
          name: 'ExpoConditionArray',
          podName: 'ExpoConditionArray',
          autolinkWhen: [{ podName: 'ExpoCamera' }],
        },
        { name: 'ExpoConditionEmpty', podName: 'ExpoConditionEmpty', autolinkWhen: {} },
        {
          name: 'ExpoConditionValueOnly',
          podName: 'ExpoConditionValueOnly',
          autolinkWhen: { disabledValue: 'false' },
        },
        {
          name: 'ExpoConditionNumericSubject',
          podName: 'ExpoConditionNumericSubject',
          autolinkWhen: { podName: 42, disabledValue: 'false' },
        },
        {
          name: 'ExpoConditionBooleanValue',
          podName: 'ExpoConditionBooleanValue',
          autolinkWhen: { podfileProperty: 'expo.flag', disabledValue: false },
        },
        {
          name: 'ExpoConditionNumericValue',
          podName: 'ExpoConditionNumericValue',
          autolinkWhen: { podfileProperty: 'expo.count', disabledValue: 0 },
        },
        {
          name: 'ExpoConditionNullValue',
          podName: 'ExpoConditionNullValue',
          autolinkWhen: { podfileProperty: 'expo.unset', disabledValue: null },
        },
        {
          name: 'ExpoConditionObjectValue',
          podName: 'ExpoConditionObjectValue',
          autolinkWhen: { podfileProperty: 'expo.deep', disabledValue: { nested: true } },
        },
        {
          name: 'ExpoConditionArrayValue',
          podName: 'ExpoConditionArrayValue',
          autolinkWhen: { podfileProperty: 'expo.list', disabledValue: ['off'] },
        },
        {
          name: 'ExpoConditionNullCondition',
          podName: 'ExpoConditionNullCondition',
          autolinkWhen: null,
        },
      ]),
      [path.join(externalConfigsDir, 'react-native-worklets', 'spm.config.json')]: config([
        {
          name: 'RNWorklets',
          podName: 'RNWorklets',
          sourceOnly: true,
          platforms: ['iOS("16.4")'],
          spmPackages: [
            {
              url: 'https://github.com/expo/rn-worklets-dep.git',
              productName: 'RNWorkletsDep',
              version: { exact: '0.6.0' },
            },
            { url: 'https://github.com/expo/rn-worklets-unpinned.git', productName: 'Unpinned' },
          ],
        },
        {
          name: 'RNWorkletsCompanion',
          podName: 'RNWorkletsCompanion',
          autolinkWhen: { npmPackage: 'react-native-reanimated' },
        },
      ]),
    });
  });

  // A source-only product never becomes an artifact — consumers need that from
  // the document, because the config it comes from is not theirs to read.
  it('marks a source-only internal product', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoModulesWorkletsAdapter).toMatchObject({
      type: 'internal',
      productName: 'ExpoModulesWorkletsAdapter',
      sourceOnly: true,
    });
  });

  it('marks a source-only external product', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.RNWorklets).toMatchObject({
      type: 'external',
      productName: 'RNWorklets',
      sourceOnly: true,
    });
  });

  it('leaves the flag off a product that does build an artifact', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoModulesCore).toMatchObject({ productName: 'ExpoModulesCore' });
    expect(document.ExpoModulesCore).not.toHaveProperty('sourceOnly');
  });

  // Only the package's checked-in Package.swift exports such a product, so a consumer must not
  // read its entry as a pod.
  it('marks a manifest-only product, and only that one', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoEnabledByProperty).toMatchObject({ manifestOnly: true });
    expect(document.ExpoModulesWorkletsAdapter).not.toHaveProperty('manifestOnly');
  });

  // The iOS floor belongs to the product, and consumers outside CocoaPods have
  // nowhere else to read it from.
  it('publishes the iOS floor a product declares as a version literal', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoModulesCore).toMatchObject({ iosDeploymentTarget: '16.4' });
  });

  it('publishes a floor declared as a PackageDescription case as the version it means', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoModulesWorkletsAdapter).toMatchObject({ iosDeploymentTarget: '15.0' });
  });

  it('publishes the floor of an external product too', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.RNWorklets).toMatchObject({ type: 'external', iosDeploymentTarget: '16.4' });
  });

  // The schema admits three iOS literals, so a product may legally declare two.
  // The first wins, the way a Package.swift would take the first `.iOS` it sees.
  it('takes the first iOS floor where a product declares several', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoTwoFloors).toMatchObject({ iosDeploymentTarget: '16.0' });
  });

  // No floor is a floor the consumer picks itself, not a floor of zero.
  it('omits the floor where the product declares none this can read', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoFloorless).not.toHaveProperty('iosDeploymentTarget');
    expect(document.ExpoMacOnly).not.toHaveProperty('iosDeploymentTarget');
    expect(document.ExpoOddFloor).not.toHaveProperty('iosDeploymentTarget');
  });

  // A consumer linking a precompiled product's SPM packages as the XCFrameworks
  // shipped beside it reads their product names from spmPackages. A second list
  // of names could only disagree with it.
  it.each([
    ['an internal', 'ExpoSpmCoordinates', ['SDWebImage', 'libavif', 'Branchy', 'Pinned']],
    ['an external', 'RNWorklets', ['RNWorkletsDep']],
  ])(
    'publishes the SPM packages of %s product as spmPackages alone',
    async (_, podName, productNames) => {
      const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

      expect(document[podName]?.spmPackages?.map((pkg) => pkg.productName)).toEqual(productNames);
      expect(document[podName]).not.toHaveProperty('spmDependencies');
    }
  );

  // A source-emitted module declares its SwiftPM dependencies in the generated
  // manifest, which needs the whole coordinate — a product name alone resolves
  // to no package.
  it('publishes the full SPM coordinates of an internal product', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoSpmCoordinates?.spmPackages).toEqual([
      {
        url: 'https://github.com/SDWebImage/SDWebImage.git',
        productName: 'SDWebImage',
        version: { exact: '5.21.6' },
      },
      {
        url: 'https://github.com/SDWebImage/libavif-Xcode.git',
        productName: 'libavif',
        version: { from: '1.0.0' },
      },
      {
        url: 'https://github.com/expo/spm-branch.git',
        productName: 'Branchy',
        version: { branch: 'main' },
      },
      {
        url: 'https://github.com/expo/spm-revision.git',
        productName: 'Pinned',
        version: { revision: 'c0ffee' },
      },
    ]);
  });

  it('publishes the full SPM coordinates of an external product too', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.RNWorklets?.spmPackages).toEqual([
      {
        url: 'https://github.com/expo/rn-worklets-dep.git',
        productName: 'RNWorkletsDep',
        version: { exact: '0.6.0' },
      },
    ]);
  });

  // A coordinate that cannot be rendered into a manifest is worse than none: it
  // would emit a `.package` declaration SwiftPM refuses to resolve.
  it('skips entries that carry no renderable coordinate', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    const products = document.ExpoSpmCoordinates?.spmPackages?.map((pkg) => pkg.productName);
    expect(products).not.toContain('Floating');
    expect(products).not.toContain('Numeric');
    expect(products).not.toContain('Ambiguous');
    expect(document.ExpoWithDeps).not.toHaveProperty('spmPackages');
  });

  // An empty string is a string, so the coordinate reads as present and renders
  // `.package(url: "")` or `package: ""` — a declaration SwiftPM cannot resolve,
  // which is the whole class this skip exists to keep out of a manifest.
  it('skips entries whose url or product name is empty', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    const products = document.ExpoSpmCoordinates?.spmPackages?.map((pkg) => pkg.productName);
    expect(products).not.toContain('Urlless');
    expect(products).not.toContain('');
  });

  // SwiftPM derives a package's identity from its URL, and that is the only
  // identity a generated manifest can render. An entry naming its own is a
  // coordinate this cannot honour, so it is skipped and the pod behind it is
  // reported as having no SwiftPM counterpart.
  it('skips an entry that names its own package identity', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    const products = document.ExpoSpmCoordinates?.spmPackages?.map((pkg) => pkg.productName);
    expect(products).not.toContain('Renamed');
  });

  // CocoaPods links every entry that names a product, so a product linked without an entry
  // skipped here would miss a package under SwiftPM. The plugin refuses a product with problems.
  it.each([
    ['ExpoSpmCoordinates', 'spmPackages[4] ("Floating")', 'no version requirement'],
    ['ExpoSpmCoordinates', 'spmPackages[5] ("Numeric")', 'no version requirement'],
    ['ExpoSpmCoordinates', 'spmPackages[6] ("Ambiguous")', 'no version requirement'],
    ['ExpoSpmCoordinates', 'spmPackages[7] ("Renamed")', 'packageName'],
    ['ExpoSpmCoordinates', 'spmPackages[8] ("Urlless")', 'no url'],
    ['ExpoSpmCoordinates', 'spmPackages[9]', 'no productName'],
    ['ExpoWithDeps', 'spmPackages[0] ("SDWebImage")', 'no url'],
    ['ExpoWithDeps', 'spmPackages[1]', 'no productName'],
    ['RNWorklets', 'spmPackages[1] ("Unpinned")', 'no version requirement'],
  ])('lists why %s cannot link its %s', async (podName, pkg, why) => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    const problems = document[podName]?.spmPackageProblems?.filter((problem) =>
      problem.startsWith(`${pkg} `)
    );
    expect(problems).toEqual([expect.stringContaining(why)]);
  });

  it('warns with the cause and the fix about a config that is not valid JSON', async () => {
    const configPath = '/app/node_modules/expo-modules-core/spm.config.json';
    vol.writeFileSync(configPath, '{ "products": [');

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document).not.toHaveProperty('ExpoModulesCore');
    const warnings = warningsAbout(configPath);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(
      /^warning: \[prebuilt-metadata\] Could not read .*spm\.config\.json/
    );
    expect(warnings[0]).toContain('is not valid JSON');
    expect(warnings[0]).toContain('Fix the JSON syntax');
  });

  it('warns with the read error, not a JSON error, about a config it cannot read', async () => {
    const configPath = '/app/node_modules/expo-modules-core/spm.config.json';
    vol.rmSync(configPath);
    vol.mkdirSync(configPath);

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document).not.toHaveProperty('ExpoModulesCore');
    const warnings = warningsAbout(configPath);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(
      /^warning: \[prebuilt-metadata\] Could not read .*spm\.config\.json/
    );
    expect(warnings[0]).toContain('EISDIR');
    expect(warnings[0]).not.toContain('not valid JSON');
  });

  it('warns with the cause and the fix about a config whose products it cannot process', async () => {
    const configPath = '/app/node_modules/expo-modules-core/spm.config.json';
    vol.writeFileSync(configPath, '{ "products": 5 }');

    await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    const warnings = warningsAbout(configPath);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(
      /^warning: \[prebuilt-metadata\] Could not process .*spm\.config\.json/
    );
    expect(warnings[0]).toContain('left out of the prebuilt metadata');
    expect(warnings[0]).toContain('Make `products` an array of objects');
  });

  it('lists one problem for each entry it cannot read, in the document and not as a warning', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoSpmCoordinates?.spmPackageProblems).toHaveLength(6);
    expect(document.ExpoWithDeps?.spmPackageProblems).toHaveLength(3);
    expect(document.RNWorklets?.spmPackageProblems).toHaveLength(1);
    expect(document.ExpoModulesCore).not.toHaveProperty('spmPackageProblems');
    expect(warningsAbout('ExpoSpmCoordinates')).toEqual([]);
    expect(warningsAbout('RNWorklets')).toEqual([]);
  });

  it('lists a problem for spmPackages that is not a list', async () => {
    vol.writeFileSync(
      '/app/node_modules/expo-modules-core/spm.config.json',
      config([
        {
          name: 'ExpoSpmMap',
          podName: 'ExpoSpmMap',
          spmPackages: { SDWebImage: { url: 'https://github.com/SDWebImage/SDWebImage.git' } },
        },
      ])
    );
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoSpmMap?.spmPackageProblems).toEqual([
      expect.stringContaining('not a list'),
    ]);
  });

  // The plugin links one build of a package, so it could follow only one of two entries.
  it.each([
    [
      'one Swift package',
      'https://github.com/sdwebimage/LIBDAV1D-xcode/',
      'libdav1d',
      'the Swift package libdav1d-xcode',
    ],
    [
      'one package product',
      'https://github.com/example/dav1d-fork.git',
      'libdav1d',
      'the package product libdav1d',
    ],
  ])('lists a problem for two entries that declare %s', async (_, url, productName, shared) => {
    const libdav1d = {
      url: 'https://github.com/SDWebImage/libdav1d-Xcode.git',
      productName: 'libdav1d',
      version: { exact: '1.2.0' },
    };
    vol.writeFileSync(
      '/app/node_modules/expo-modules-core/spm.config.json',
      config([
        {
          name: 'ExpoSpmTwice',
          podName: 'ExpoSpmTwice',
          spmPackages: [
            { ...libdav1d, autolinkWhen: { podfileProperty: 'p', disabledValue: 'true' } },
            { ...libdav1d, url, productName },
          ],
        },
      ])
    );
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoSpmTwice?.spmPackageProblems).toEqual([
      expect.stringContaining(`spmPackages[0] and spmPackages[1] both declare ${shared}`),
    ]);
  });

  // The plugin leaves out a package whose gate is not met, and links the variant the app's
  // Podfile properties select; the variants' patches matter only to the producer.
  it("publishes an SPM package's autolinking condition and the name and condition of each variant", async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoSpmGated?.spmPackages).toEqual([
      {
        url: 'https://github.com/SDWebImage/libavif-Xcode.git',
        productName: 'libavif',
        version: { exact: '1.0.0' },
        variants: [
          {
            name: 'core',
            when: { podfileProperty: 'expo-image.disable-libdav1d', equals: 'true' },
          },
        ],
      },
      {
        url: 'https://github.com/SDWebImage/libdav1d-Xcode.git',
        productName: 'libdav1d',
        version: { exact: '1.2.0' },
        autolinkWhen: { podfileProperty: 'expo-image.disable-libdav1d', disabledValue: 'true' },
      },
      {
        url: 'https://github.com/expo/spm-gate-opt-in.git',
        productName: 'GateOptIn',
        version: { exact: '1.0.0' },
        autolinkWhen: { podfileProperty: 'expo.flag', equals: 'true' },
      },
    ]);
  });

  // The plugin evaluates neither a gate it cannot read nor a variant it cannot read, and linking
  // the default build in place of either would link what the config leaves out.
  it.each([
    ['GateBothValues', 'disabledValue or equals, not both'],
    ['GateString', 'podfileProperty'],
    ['GateNoProperty', 'podfileProperty'],
    ['GateEmptyProperty', 'podfileProperty'],
    ['GateNumberProperty', 'podfileProperty'],
    ['VariantUnnamed', 'variant'],
    ['VariantBoolean', 'variant'],
    ['VariantEscaping', 'variant'],
    ['VariantDoubleDot', 'variant'],
    ['VariantValueKey', 'variant'],
    ['VariantExtraKey', 'variant'],
    ['GateNullEquals', 'not a string'],
    ['GateBooleanDisabled', 'not a string'],
    ['VariantTwo', 'at most one variant'],
    ['GatePodName', 'podName', 'gate it on a podfileProperty'],
    ['VariantsNull', 'not a list'],
    ['VariantNoPatches', 'manifestPatches'],
  ])('leaves out %s, and lists why ExpoSpmGated cannot link it', async (productName, ...why) => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoSpmGated?.spmPackages?.map((pkg) => pkg.productName)).not.toContain(
      productName
    );
    const problems = document.ExpoSpmGated?.spmPackageProblems?.filter((problem) =>
      problem.includes(`("${productName}")`)
    );
    expect(problems).toHaveLength(1);
    for (const part of why) expect(problems?.[0]).toContain(part);
  });

  it('omits the coordinates of a product that declares none', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoModulesCore).not.toHaveProperty('spmPackages');
  });

  // The gate that decides whether a companion product is linked at all lives in
  // the config, which no consumer outside CocoaPods can read.
  it('publishes the autolinking condition of an internal product', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoGatedByProperty?.autolinkWhen).toEqual({
      podfileProperty: 'expo.camera.barcode-scanner-enabled',
      disabledValue: 'false',
    });
  });

  it('publishes the enabled value of an opt-in condition', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoEnabledByProperty?.autolinkWhen).toEqual({
      podfileProperty: 'expo.sqlite.withSQLiteVecExtension',
      equals: 'true',
    });
  });

  it('publishes the autolinking condition of an external product too', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.RNWorkletsCompanion).toMatchObject({
      type: 'external',
      autolinkWhen: { npmPackage: 'react-native-reanimated' },
    });
  });

  // A key this cannot honour would read as a condition the consumer must
  // evaluate, so only the five the gate understands survive.
  it('keeps only the keys the condition is made of', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoGatedByPod?.autolinkWhen).toEqual({ podName: 'ExpoCamera' });
  });

  it('drops a subject that is not a string, keeping the condition', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoConditionNumericSubject?.autolinkWhen).toEqual({ disabledValue: 'false' });
  });

  // disabledValue is compared against a Podfile property, never rendered, so
  // narrowing its type to a string would answer a comparison the config did not
  // ask for — and differently from CocoaPods.
  it('keeps a disabledValue of any scalar type verbatim', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoConditionBooleanValue?.autolinkWhen).toEqual({
      podfileProperty: 'expo.flag',
      disabledValue: false,
    });
    expect(document.ExpoConditionNumericValue?.autolinkWhen).toEqual({
      podfileProperty: 'expo.count',
      disabledValue: 0,
    });
    expect(document.ExpoConditionNullValue?.autolinkWhen).toEqual({
      podfileProperty: 'expo.unset',
      disabledValue: null,
    });
  });

  // Dropping a container would change the answer rather than withhold it: Ruby
  // compares an unset property against it as not-equal and links the product,
  // where a gate left with only a podfileProperty is never met.
  it('keeps a container disabledValue verbatim', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoConditionObjectValue?.autolinkWhen).toEqual({
      podfileProperty: 'expo.deep',
      disabledValue: { nested: true },
    });
    expect(document.ExpoConditionArrayValue?.autolinkWhen).toEqual({
      podfileProperty: 'expo.list',
      disabledValue: ['off'],
    });
  });

  // An unreadable gate is a gate that is never met, not an absent one: dropping
  // the key would link a product under SwiftPM that CocoaPods leaves out.
  it('keeps the key for a declared condition nothing survives', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoConditionString?.autolinkWhen).toEqual({});
    expect(document.ExpoConditionArray?.autolinkWhen).toEqual({});
    expect(document.ExpoConditionEmpty?.autolinkWhen).toEqual({});
    expect(document.ExpoConditionValueOnly?.autolinkWhen).toEqual({ disabledValue: 'false' });
  });

  // An unconditional product is linked always, which is not the same as a
  // condition a consumer has to evaluate and find unmet.
  it('omits the condition where the product declares none', async () => {
    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoModulesCore).not.toHaveProperty('autolinkWhen');
    expect(document.RNWorklets).not.toHaveProperty('autolinkWhen');
    expect(document.ExpoConditionNullCondition).not.toHaveProperty('autolinkWhen');
  });

  // A typo in a gate is otherwise invisible: it withholds a native module from
  // the build and nothing anywhere says so.
  it('warns once, naming the pod and the config, about a condition it cannot read whole', async () => {
    await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(warningsAbout('ExpoGatedByPod')).toEqual([
      expect.stringContaining('/app/node_modules/expo-modules-core/spm.config.json'),
    ]);
    expect(warningsAbout('ExpoGatedByPod')[0]).toContain('reason');
    expect(warningsAbout('ExpoConditionString')).toHaveLength(1);
    expect(warningsAbout('ExpoConditionValueOnly')).toHaveLength(1);
  });

  it('warns about a condition declaring both a disabled and an enabled value', async () => {
    await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(warningsAbout('ExpoConditionBothValues')).toEqual([
      expect.stringContaining('declares both disabledValue and equals'),
    ]);
  });

  it('names every accepted key, equals too, in the fix for a condition it cannot read whole', async () => {
    await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(warningsAbout('ExpoConditionBothValues')[0]).toContain(
      'use only podName, npmPackage, podfileProperty, and one of disabledValue or equals'
    );
  });

  it('stays silent about a condition it reads whole', async () => {
    await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(warningsAbout('ExpoGatedByProperty')).toEqual([]);
    expect(warningsAbout('ExpoEnabledByProperty')).toEqual([]);
    expect(warningsAbout('RNWorkletsCompanion')).toEqual([]);
    expect(warningsAbout('ExpoConditionNullCondition')).toEqual([]);
    expect(warningsAbout('ExpoConditionObjectValue')).toEqual([]);
  });
});

function warningsAbout(podName: string): string[] {
  return jest
    .mocked(console.warn)
    .mock.calls.map(([message]) => String(message))
    .filter((message) => message.includes(podName));
}

// A product built from source imports these Expo products, so a generated manifest
// must declare each one that is built from source too. ExpoModulesCore and
// ExpoModulesJSI reach every module another way, and a bare name is no npm package.
describe('resolvePrebuiltMetadataAsync expoDependencies', () => {
  const productWith = (externalDependencies: unknown, fields: object = {}) => [
    { name: 'ExpoWidgets', podName: 'ExpoWidgets', externalDependencies, ...fields },
  ];

  it('publishes each <package>/<product> entry, splitting a scoped package from its product', async () => {
    mockInternalPackage(
      'expo-widgets',
      productWith([
        'ReactNativeDependencies',
        'React',
        'Hermes',
        'RNWorklets',
        'expo-modules-core/ExpoModulesCore',
        'expo-modules-core/ExpoModulesWorklets',
        'expo-modules-jsi/ExpoModulesJSI',
        '@expo/ui/ExpoUI',
        'expo-maps/ExpoMaps',
      ])
    );

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoWidgets?.expoDependencies).toEqual([
      { npmPackage: '@expo/ui', productName: 'ExpoUI' },
      { npmPackage: 'expo-maps', productName: 'ExpoMaps' },
    ]);
  });

  it('keeps the field on a source-only product', async () => {
    mockInternalPackage('expo-widgets', productWith(['@expo/ui/ExpoUI'], { sourceOnly: true }));

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoWidgets).toMatchObject({
      sourceOnly: true,
      expoDependencies: [{ npmPackage: '@expo/ui', productName: 'ExpoUI' }],
    });
  });

  it('skips entries that name no product of an npm package, and repeats', async () => {
    mockInternalPackage(
      'expo-widgets',
      productWith([
        '@expo/ui',
        '@expo/ui/',
        '/ExpoUI',
        'a/b/c',
        '',
        42,
        null,
        '@expo/ui/ExpoUI',
        '@expo/ui/ExpoUI',
      ])
    );

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoWidgets?.expoDependencies).toEqual([
      { npmPackage: '@expo/ui', productName: 'ExpoUI' },
    ]);
  });

  it('skips entries with a blank package, scope or product name', async () => {
    mockInternalPackage(
      'expo-widgets',
      productWith(['expo-ui/ ', ' /ExpoUI', '@/ui/ExpoUI', '@ /ui/ExpoUI', '@expo/ui/ExpoUI'])
    );

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoWidgets?.expoDependencies).toEqual([
      { npmPackage: '@expo/ui', productName: 'ExpoUI' },
    ]);
  });

  it('skips entries whose package part is no npm package name', async () => {
    mockInternalPackage(
      'expo-widgets',
      productWith([
        'provider@1/WidgetKit',
        '../WidgetKit',
        '.hidden/WidgetKit',
        '_private/WidgetKit',
        '@expo/ui@1/ExpoUI',
        '@expo/ui/ExpoUI',
      ])
    );

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoWidgets?.expoDependencies).toEqual([
      { npmPackage: '@expo/ui', productName: 'ExpoUI' },
    ]);
  });

  it('reads the package part by the rules validate-npm-package-name applies', async () => {
    mockInternalPackage(
      'expo-widgets',
      productWith([
        'node_modules/Kit',
        'Favicon.ico/Kit',
        '@expo/.hidden/Kit',
        '@expo/_internal/Kit',
        '@expo/ui/ExpoUI',
      ])
    );

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoWidgets?.expoDependencies).toEqual([
      { npmPackage: '@expo/_internal', productName: 'Kit' },
      { npmPackage: '@expo/ui', productName: 'ExpoUI' },
    ]);
  });

  it('omits the field where no entry remains', async () => {
    mockInternalPackage('expo-widgets', [
      ...productWith(['@expo/ui/ExpoUI']),
      ...[
        ['React', 'expo-modules-core/ExpoModulesCore', 'expo-modules-jsi/ExpoModulesJSI'],
        [],
        undefined,
      ].map((externalDependencies, index) => ({
        name: `ExpoPlain${index}`,
        podName: `ExpoPlain${index}`,
        externalDependencies,
      })),
    ]);

    const document = await resolvePrebuiltMetadataAsync(optionsLoader, { mode: 'app-plan' });

    expect(document.ExpoWidgets).toHaveProperty('expoDependencies');
    for (const podName of ['ExpoPlain0', 'ExpoPlain1', 'ExpoPlain2']) {
      expect(document[podName]).toBeDefined();
      expect(document[podName]).not.toHaveProperty('expoDependencies');
    }
  });
});
