'use strict';

jest.mock('../cli', () => ({ prebuiltMetadata: jest.fn() }));

const { prebuiltMetadata } = require('../cli');
const { isPluginError } = require('../diagnostics');
const { readPrebuiltMetadata } = require('../metadata');
const { thrownBy } = require('./helpers');

const read = (document) => {
  prebuiltMetadata.mockReturnValue(document);
  return readPrebuiltMetadata('/app');
};

describe('readPrebuiltMetadata', () => {
  it('asks the autolinking CLI for the document from the app root', () => {
    read({});

    expect(prebuiltMetadata).toHaveBeenLastCalledWith('/app');
  });

  it('fills in every field an entry leaves out', () => {
    expect(read({ ExpoAsset: {} }).get('ExpoAsset')).toEqual({
      podName: 'ExpoAsset',
      packageRoot: null,
      productName: 'ExpoAsset',
      sourceOnly: false,
      manifestOnly: false,
      iosDeploymentTarget: null,
      spmPackages: [],
      spmPackagesError: null,
      expoDependencies: [],
      autolinkWhen: null,
    });
  });

  it('keeps every field it reads, and nothing else', () => {
    const spmPackages = [
      {
        url: 'https://github.com/SDWebImage/SDWebImage.git',
        productName: 'SDWebImage',
        version: { exact: '5.21.6' },
      },
    ];
    const autolinkWhen = { podfileProperty: 'expo.image.enabled', disabledValue: false };
    const expoDependencies = [{ npmPackage: '@expo/ui', productName: 'ExpoUI' }];

    expect(
      read({
        ExpoImage: {
          type: 'internal',
          npmPackage: 'expo-image',
          packageRoot: '/app/node_modules/expo-image',
          podspecDir: '/app/node_modules/expo-image/ios',
          productName: 'ExpoImageProduct',
          sourceOnly: true,
          manifestOnly: true,
          iosDeploymentTarget: '16.4',
          spmPackages,
          expoDependencies,
          autolinkWhen,
        },
      }).get('ExpoImage')
    ).toEqual({
      podName: 'ExpoImage',
      packageRoot: '/app/node_modules/expo-image',
      productName: 'ExpoImageProduct',
      sourceOnly: true,
      manifestOnly: true,
      iosDeploymentTarget: '16.4',
      spmPackages,
      spmPackagesError: null,
      expoDependencies,
      autolinkWhen,
    });
  });

  const spmPackage = (fields) => ({
    spmPackages: [
      {
        url: 'https://github.com/SDWebImage/SDWebImage.git',
        productName: 'SDWebImage',
        version: { exact: '5.21.6' },
        ...fields,
      },
    ],
  });

  it.each([
    ['packageRoot', { packageRoot: 17 }],
    ['productName', { productName: '' }],
    ['sourceOnly', { sourceOnly: 'true' }],
    ['manifestOnly', { manifestOnly: 'true' }],
    ['iosDeploymentTarget', { iosDeploymentTarget: 16.4 }],
    ['spmPackages', { spmPackages: { SDWebImage: '5.21.6' } }],
    ['spmPackages[0]', { spmPackages: ['SDWebImage'] }],
    ['spmPackages[0].url', spmPackage({ url: undefined })],
    ['spmPackages[0].url', spmPackage({ url: '' })],
    ['spmPackages[0].productName', spmPackage({ productName: 7 })],
    ['spmPackages[0].version', spmPackage({ version: undefined })],
    ['spmPackages[0].version', spmPackage({ version: { exact: 5 } })],
    ['spmPackages[0].version', spmPackage({ version: { exact: '1.0.0', branch: 'main' } })],
    ['spmPackages[0].version', spmPackage({ version: { tag: '1.0.0' } })],
    ['expoDependencies', { expoDependencies: '@expo/ui/ExpoUI' }],
    ['expoDependencies[0]', { expoDependencies: ['@expo/ui/ExpoUI'] }],
    ['expoDependencies[0].npmPackage', { expoDependencies: [{ productName: 'ExpoUI' }] }],
    [
      'expoDependencies[0].productName',
      { expoDependencies: [{ npmPackage: '@expo/ui', productName: '' }] },
    ],
    ['autolinkWhen', { autolinkWhen: 'ExpoCamera' }],
    ['autolinkWhen.podName', { autolinkWhen: { podName: 42 } }],
    ['spmPackages[0].autolinkWhen', spmPackage({ autolinkWhen: 'libdav1d' })],
    [
      'spmPackages[0].autolinkWhen.podName',
      spmPackage({ autolinkWhen: { podName: 'ExpoCamera' } }),
    ],
    [
      'spmPackages[0].autolinkWhen.npmPackage',
      spmPackage({ autolinkWhen: { npmPackage: 'expo-camera' } }),
    ],
    [
      'spmPackages[0].autolinkWhen.podfileProperty',
      spmPackage({ autolinkWhen: { disabledValue: 'true' } }),
    ],
    [
      'spmPackages[0].autolinkWhen',
      spmPackage({ autolinkWhen: { podfileProperty: 'p', disabledValue: 'true', equals: 'true' } }),
    ],
    [
      'spmPackages[0].autolinkWhen.equals',
      spmPackage({ autolinkWhen: { podfileProperty: 'p', equals: null } }),
    ],
    [
      'spmPackages[0].autolinkWhen.disabledValue',
      spmPackage({ autolinkWhen: { podfileProperty: 'p', disabledValue: false } }),
    ],
    [
      'spmPackages[0].autolinkWhen.disabledValue',
      spmPackage({ autolinkWhen: { podfileProperty: 'p', disabledValue: null } }),
    ],
    [
      'spmPackages[0].variants',
      spmPackage({
        variants: [
          { name: 'core', when: { podfileProperty: 'p', equals: 'true' } },
          { name: 'lite', when: { podfileProperty: 'q', equals: 'true' } },
        ],
      }),
    ],
    ['spmPackages[0].variants', spmPackage({ variants: { core: {} } })],
    ['spmPackages[0].variants', spmPackage({ variants: null })],
    ['spmPackages[0].variants[0].name', spmPackage({ variants: [{ name: '', when: {} }] })],
    ...['..', '../core', 'core/nested', 'core..v2', 'c'.repeat(129)].map((name) => [
      'spmPackages[0].variants[0].name',
      spmPackage({ variants: [{ name, when: { podfileProperty: 'p', equals: 'true' } }] }),
    ]),
    [
      'spmPackages[0].variants[0].when',
      spmPackage({ variants: [{ name: 'core', when: { podfileProperty: 'p', equals: true } }] }),
    ],
    [
      'spmPackages[0].variants[0].when',
      spmPackage({ variants: [{ name: 'core', when: { podfileProperty: 'p', value: 'true' } }] }),
    ],
    [
      'spmPackages[0].variants[0].when',
      spmPackage({
        variants: [
          { name: 'core', when: { podfileProperty: 'p', equals: 'true', disabledValue: 'true' } },
        ],
      }),
    ],
    ['spmPackages[0].packageName', spmPackage({ packageName: 'SDWebImage' })],
    ['spmPackageProblems', { spmPackageProblems: 'spmPackages[0] has no url.' }],
    ['spmPackageProblems', { spmPackageProblems: [7] }],
  ])('refuses an entry whose %s is malformed, naming the pod and the field', (field, entry) => {
    const error = thrownBy(() => read({ ExpoImage: entry }));

    expect(error).not.toBeInstanceOf(TypeError);
    expect(error?.message).toMatch(/^\[expo-spm-plugin\] /);
    expect(error?.message).toContain(`entry for pod ExpoImage has an unusable ${field}:`);
  });

  it("keeps an SPM package's opt-in autolinkWhen condition", () => {
    const autolinkWhen = { podfileProperty: 'expo-image.enable-libdav1d', equals: 'true' };

    expect(
      read({ ExpoImage: spmPackage({ autolinkWhen }) }).get('ExpoImage').spmPackages[0].autolinkWhen
    ).toEqual(autolinkWhen);
  });

  // The document lists every module the install holds, so a problem in the spm.config.json of one
  // can fail only an app that links it.
  const spmPackagesErrorOf = (entry) =>
    read({ ExpoImage: entry }).get('ExpoImage').spmPackagesError;

  it('keeps the error of an entry whose gate and variant on one Podfile property disagree', () => {
    const property = 'expo-image.disable-libdav1d';
    const entry = {
      npmPackage: 'expo-image',
      spmPackages: [
        {
          url: 'https://github.com/SDWebImage/libavif-Xcode.git',
          productName: 'libavif',
          version: { exact: '1.0.0' },
          variants: [{ name: 'core', when: { podfileProperty: property, equals: 'false' } }],
        },
        {
          url: 'https://github.com/SDWebImage/libdav1d-Xcode.git',
          productName: 'libdav1d',
          version: { exact: '1.2.0' },
          autolinkWhen: { podfileProperty: property, disabledValue: 'true' },
        },
      ],
    };

    const error = spmPackagesErrorOf(entry);

    expect(isPluginError(error)).toBe(true);
    expect(error.message).toContain('pod ExpoImage');
    expect(error.message).toContain('spm.config.json of expo-image');
    expect(error.message).toContain(property);
    expect(error.message).toContain('"core"');
  });

  it('keeps the error of an entry that declares one Swift package twice', () => {
    const libdav1d = {
      url: 'https://github.com/SDWebImage/libdav1d-Xcode.git',
      productName: 'libdav1d',
      version: { exact: '1.2.0' },
    };
    const entry = {
      npmPackage: 'expo-image',
      spmPackages: [
        { ...libdav1d, autolinkWhen: { podfileProperty: 'p', disabledValue: 'true' } },
        libdav1d,
      ],
    };

    const error = spmPackagesErrorOf(entry);

    expect(isPluginError(error)).toBe(true);
    expect(error.message).toContain('pod ExpoImage');
    expect(error.message).toContain('spm.config.json of expo-image');
    expect(error.message).toContain(
      'spmPackages[0] and spmPackages[1] both declare the Swift package libdav1d-xcode'
    );
  });

  describe('an entry whose SPM packages the producer could not read', () => {
    const problems = [
      'spmPackages[1] ("libdav1d") declares 2 variants, and an SPM package can declare at most one variant.',
      'spmPackages[2] has no productName.',
    ];

    it('keeps an error that names the pod, its package and every problem', () => {
      const error = spmPackagesErrorOf({
        type: 'internal',
        npmPackage: 'expo-image',
        ...spmPackage({}),
        spmPackageProblems: problems,
      });

      expect(isPluginError(error)).toBe(true);
      expect(error.message).toContain('pod ExpoImage');
      expect(error.message).toContain('spm.config.json of expo-image');
      for (const problem of problems) expect(error.message).toContain(problem);
      expect(error.message).toContain('Report it to the maintainers of expo-image');
    });

    it('does not say the producer left out the packages of a duplicate it keeps', () => {
      const libdav1d = {
        url: 'https://github.com/SDWebImage/libdav1d-Xcode.git',
        productName: 'libdav1d',
        version: { exact: '1.2.0' },
      };
      const duplicate =
        'spmPackages[0] and spmPackages[1] both declare the Swift package libdav1d-xcode. The app links one build of each package, so it could follow only one of the two entries, which can differ in their gate, variant or version. Declare it in one entry.';

      const error = spmPackagesErrorOf({
        npmPackage: 'expo-image',
        spmPackages: [libdav1d, libdav1d],
        spmPackageProblems: [duplicate],
      });

      expect(error.message).toContain(duplicate);
      expect(error.message).not.toContain('leaves those packages out');
    });

    it('sends the report for a config that expo-modules-autolinking provides to Expo', () => {
      const error = read({
        RNWorklets: {
          type: 'external',
          npmPackage: 'react-native-worklets',
          spmPackageProblems: problems,
        },
      }).get('RNWorklets').spmPackagesError;

      expect(isPluginError(error)).toBe(true);
      expect(error.message).toContain(
        'the spm.config.json that expo-modules-autolinking provides for react-native-worklets'
      );
      expect(error.message).toContain('https://github.com/expo/expo/issues');
    });
  });

  it("keeps an SPM package's autolinkWhen condition and the name and condition of each variant", () => {
    const autolinkWhen = { podfileProperty: 'expo-image.disable-libdav1d', disabledValue: 'true' };
    const when = { podfileProperty: 'expo-image.sdwebimage-core', equals: 'true' };
    const entry = spmPackage({
      autolinkWhen,
      variants: [{ name: 'core', when, manifestPatches: [{ find: 'a', replace: 'b' }] }],
    });

    expect(read({ ExpoImage: entry }).get('ExpoImage').spmPackages).toEqual([
      {
        url: 'https://github.com/SDWebImage/SDWebImage.git',
        productName: 'SDWebImage',
        version: { exact: '5.21.6' },
        autolinkWhen,
        variants: [{ name: 'core', when }],
      },
    ]);
  });

  it('refuses an entry that is not an object', () => {
    expect(() => read({ ExpoImage: 'ExpoImage' })).toThrow(
      'entry for pod ExpoImage is not an object'
    );
  });

  it('refuses a document that is not an object keyed by pod name', () => {
    expect(() => read([])).toThrow('is not an object keyed by pod name');
  });

  it.each([
    ['a document that is not an object', []],
    ['an entry that is not an object', { ExpoImage: 'ExpoImage' }],
    ['an entry with an unusable field', { ExpoImage: { sourceOnly: 'yes' } }],
  ])('refuses %s with a plugin error', (_, document) => {
    expect(isPluginError(thrownBy(() => read(document)))).toBe(true);
  });

  it('says why the entry matters and what to do about it', () => {
    const { message } = thrownBy(() => read({ ExpoImage: spmPackage({ version: undefined }) }));

    expect(message).toContain('expected exactly one of exact, from, branch or revision');
    expect(message).toContain('expo-modules-autolinking prebuilt-metadata --json');
    expect(message).toContain('Reinstall your JavaScript dependencies');
  });
});
