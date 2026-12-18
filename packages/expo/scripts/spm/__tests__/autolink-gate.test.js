'use strict';

const {
  autolinkConditionKey,
  autolinkConditionLabel,
  autolinkConditionMet,
  selectSpmPackages,
  spmPackageDuplicateProblem,
  spmPackageSwitchProblem,
} = require('../autolink-gate');
const SELECTION_CASES = require('./fixtures/spm-package-selection.json');

/** expo-camera's barcode scanner, the only gated product shipping today. */
const BARCODE_SCANNER = {
  podfileProperty: 'expo.camera.barcode-scanner-enabled',
  disabledValue: 'false',
};

const met = (condition, options) => autolinkConditionMet(condition, options);

describe('a condition on a sibling pod', () => {
  const condition = { podName: 'ExpoCamera' };

  it('is met when the install declares that pod', () => {
    expect(met(condition, { declaredPodNames: new Set(['ExpoModulesCore', 'ExpoCamera']) })).toBe(
      true
    );
  });

  it('is not met when nothing declares it', () => {
    expect(met(condition, { declaredPodNames: new Set(['ExpoModulesCore']) })).toBe(false);
  });

  // Declared, not linked: a pod the install declares but cannot build still
  // decides the gate, exactly as CocoaPods' registry of declared products does.
  // Reading a set of already-linked pods instead would make the answer depend on
  // how far the emit loop had got.
  it('is not met when the caller passes no declared pods', () => {
    expect(met(condition)).toBe(false);
    expect(met(condition, {})).toBe(false);
  });
});

describe('a condition on an npm package', () => {
  const condition = { npmPackage: 'expo-camera' };

  it('is met when the app autolinks that package', () => {
    expect(met(condition, { autolinkedPackages: new Set(['expo', 'expo-camera']) })).toBe(true);
  });

  it('is not met when it does not', () => {
    expect(met(condition, { autolinkedPackages: new Set(['expo']) })).toBe(false);
    expect(met(condition)).toBe(false);
  });
});

describe('a condition on a Podfile property', () => {
  // Opt-out, not opt-in: the product links unless the app turned it off. Reading
  // this the other way round drops a module from every app that never set it.
  it('is met when the app declares no such property', () => {
    expect(met(BARCODE_SCANNER, { podfileProperties: { 'expo.jsEngine': 'hermes' } })).toBe(true);
    expect(met(BARCODE_SCANNER, { podfileProperties: {} })).toBe(true);
    expect(met(BARCODE_SCANNER)).toBe(true);
  });

  it('is not met when the property holds the disabled value', () => {
    expect(
      met(BARCODE_SCANNER, {
        podfileProperties: { 'expo.camera.barcode-scanner-enabled': 'false' },
      })
    ).toBe(false);
  });

  it('is met when the property holds any other value', () => {
    for (const value of ['true', 'FALSE', '', 'no']) {
      expect(
        met(BARCODE_SCANNER, {
          podfileProperties: { 'expo.camera.barcode-scanner-enabled': value },
        })
      ).toBe(true);
    }
  });

  // Nothing can equal the value the product never declared, so only a property
  // that is actually set can satisfy such a condition.
  it('declaring no disabled value is met only while the property is set', () => {
    const condition = { podfileProperty: 'expo.camera.barcode-scanner-enabled' };
    expect(met(condition, { podfileProperties: {} })).toBe(false);
    expect(
      met(condition, { podfileProperties: { 'expo.camera.barcode-scanner-enabled': 'false' } })
    ).toBe(true);
  });

  // Ruby reads an unset property and an absent value as the same nil, so a
  // product disabled by null is disabled by default there. Comparing undefined
  // against null instead would link it here and withhold it under CocoaPods.
  it('declaring null as its disabled value reads the same as declaring none', () => {
    const condition = {
      podfileProperty: 'expo.camera.barcode-scanner-enabled',
      disabledValue: null,
    };
    expect(met(condition, { podfileProperties: {} })).toBe(false);
    expect(met(condition)).toBe(false);
    expect(
      met(condition, { podfileProperties: { 'expo.camera.barcode-scanner-enabled': 'false' } })
    ).toBe(true);
  });

  it('declaring an enabled value is met only while the property holds that value', () => {
    const condition = {
      podfileProperty: 'expo.sqlite.withSQLiteVecExtension',
      equals: 'true',
    };
    const withValue = (value) => ({
      podfileProperties: { 'expo.sqlite.withSQLiteVecExtension': value },
    });
    expect(met(condition, withValue('true'))).toBe(true);
    expect(met(condition)).toBe(false);
    expect(met(condition, { podfileProperties: {} })).toBe(false);
    for (const value of ['false', 'TRUE', '', true]) {
      expect(met(condition, withValue(value))).toBe(false);
    }
  });

  it('is not met when the property itself is set to null and nothing is disabled', () => {
    expect(
      met(
        { podfileProperty: 'expo.camera.barcode-scanner-enabled' },
        { podfileProperties: { 'expo.camera.barcode-scanner-enabled': null } }
      )
    ).toBe(false);
  });
});

describe('a condition declaring several keys', () => {
  const condition = {
    podName: 'ExpoCamera',
    npmPackage: 'expo-camera',
    podfileProperty: 'expo.camera.barcode-scanner-enabled',
    disabledValue: 'false',
  };
  const options = {
    autolinkedPackages: new Set(['expo-camera']),
    podfileProperties: {},
  };

  it('is decided by its pod name alone', () => {
    expect(met(condition, { ...options, declaredPodNames: new Set(['ExpoCamera']) })).toBe(true);
    expect(met(condition, { ...options, declaredPodNames: new Set() })).toBe(false);
  });

  it('falls through to its npm package only when it names no pod', () => {
    const withoutPodName = { npmPackage: condition.npmPackage, ...BARCODE_SCANNER };
    expect(met(withoutPodName, { ...options, declaredPodNames: new Set() })).toBe(true);
    expect(met(withoutPodName, { ...options, autolinkedPackages: new Set() })).toBe(false);
  });

  it('reaches its Podfile property only when it names neither', () => {
    expect(met(BARCODE_SCANNER, { ...options, declaredPodNames: new Set() })).toBe(true);
  });
});

describe('a condition naming nothing to gate on', () => {
  it.each([[undefined], [null], [{}], [{ disabledValue: 'false' }], ['expo-camera'], [42]])(
    'is not met (%p)',
    (condition) => {
      expect(
        met(condition, {
          declaredPodNames: new Set(['ExpoCamera']),
          autolinkedPackages: new Set(['expo-camera']),
          podfileProperties: { 'expo.camera.barcode-scanner-enabled': 'true' },
        })
      ).toBe(false);
    }
  );
});

describe('the label of a condition', () => {
  it('is whichever key decides it', () => {
    expect(autolinkConditionLabel({ podName: 'ExpoCamera', npmPackage: 'expo-camera' })).toBe(
      'ExpoCamera'
    );
    expect(autolinkConditionLabel({ npmPackage: 'expo-camera', ...BARCODE_SCANNER })).toBe(
      'expo-camera'
    );
    expect(autolinkConditionLabel(BARCODE_SCANNER)).toBe('expo.camera.barcode-scanner-enabled');
  });

  it('is null when it names nothing', () => {
    expect(autolinkConditionLabel({})).toBeNull();
    expect(autolinkConditionLabel(undefined)).toBeNull();
  });
});

describe('the key that decides a condition', () => {
  it('is the first one it declares', () => {
    expect(autolinkConditionKey({ podName: 'ExpoCamera', ...BARCODE_SCANNER })).toBe('podName');
    expect(autolinkConditionKey({ npmPackage: 'expo-camera', ...BARCODE_SCANNER })).toBe(
      'npmPackage'
    );
    expect(autolinkConditionKey(BARCODE_SCANNER)).toBe('podfileProperty');
  });

  it('is null when it names nothing', () => {
    expect(autolinkConditionKey({ disabledValue: 'false' })).toBeNull();
    expect(autolinkConditionKey(undefined)).toBeNull();
  });
});

describe('selecting the SPM packages an app links', () => {
  it.each(SELECTION_CASES)('$name', ({ spmPackages, podfileProperties, expected }) => {
    expect(
      selectSpmPackages(spmPackages, podfileProperties).map(({ pkg, variant }) => ({
        productName: pkg.productName,
        variant: variant?.name ?? null,
      }))
    ).toEqual(expected);
  });
});

describe('whether the gates and variants on one Podfile property agree', () => {
  const P = 'expo-image.disable-libdav1d';
  const gated = (productName, autolinkWhen) => ({ productName, autolinkWhen });
  const withVariants = (productName, ...equalsValues) => ({
    productName,
    variants: equalsValues.map((equals, index) => ({
      name: `v${index}`,
      when: { podfileProperty: P, equals },
      manifestPatches: [],
    })),
  });
  const optOut = { podfileProperty: P, disabledValue: 'true' };

  it.each([
    [
      'a gate that leaves its package out for the value that selects the variant',
      [gated('libdav1d', optOut), withVariants('libavif', 'true')],
    ],
    ['a variant without a gate', [withVariants('libavif', 'true')]],
    [
      'an opt-in gate without a variant',
      [gated('libdav1d', { podfileProperty: P, equals: 'true' })],
    ],
    ['two gates with the same condition', [gated('A', optOut), gated('B', optOut)]],
    ['two variants with the same value', [withVariants('A', 'true'), withVariants('B', 'true')]],
    [
      'a gate and a variant on different properties',
      [
        gated('libdav1d', { podfileProperty: 'other', equals: 'true' }),
        withVariants('libavif', 'true'),
      ],
    ],
    ['packages without gates or variants', [{ productName: 'A' }]],
    // Without a variant on the property, each gate decides its own package alone.
    [
      'two gates that leave their packages out for different values',
      [gated('A', optOut), gated('B', { podfileProperty: P, disabledValue: 'yes' })],
    ],
    [
      'an opt-in and an opt-out gate on the same value',
      [gated('A', optOut), gated('B', { podfileProperty: P, equals: 'true' })],
    ],
    [
      'two opt-in gates on different values',
      [
        gated('A', { podfileProperty: P, equals: 'av1' }),
        gated('B', { podfileProperty: P, equals: 'h264' }),
      ],
    ],
  ])('accepts %s', (_, spmPackages) => {
    expect(spmPackageSwitchProblem(spmPackages)).toBeNull();
  });

  it.each([
    [
      'a variant selected by another value than the one that leaves out the gated package',
      [gated('libdav1d', optOut), withVariants('libavif', 'false')],
      ['libdav1d', 'libavif', '"v0"', `${P} is "true"`, 'is "false"'],
    ],
    [
      'a variant beside a gate that leaves its package out while the property is unset',
      [gated('libdav1d', { podfileProperty: P }), withVariants('libavif', 'true')],
      ['libdav1d', 'libavif', `${P} is unset`],
    ],
    [
      'a variant beside an opt-in gate',
      [gated('libdav1d', { podfileProperty: P, equals: 'true' }), withVariants('libavif', 'true')],
      ['libdav1d', 'libavif', 'not supported'],
    ],
    [
      'a variant beside a second gate that leaves its package out for another value',
      [
        gated('A', optOut),
        gated('B', { podfileProperty: P, disabledValue: 'yes' }),
        withVariants('libavif', 'true'),
      ],
      ['B', '"yes"', 'libavif', '"v0"'],
    ],
    [
      'variants of two packages selected by different values',
      [withVariants('A', 'true'), withVariants('B', 'false')],
      ['A', 'B', '"true"', '"false"'],
    ],
    [
      'a variant of the gated package selected by the value that leaves the package out',
      [{ ...gated('libdav1d', optOut), ...withVariants('libdav1d', 'true') }],
      ['libdav1d', '"v0"', `${P} is "true"`, 'never'],
    ],
  ])('refuses %s', (_, spmPackages, parts) => {
    const problem = spmPackageSwitchProblem(spmPackages);

    expect(problem).toEqual(expect.any(String));
    for (const part of parts) expect(problem).toContain(part);
    expect(problem).toContain(P);
  });
});

describe('whether a product declares one Swift package twice', () => {
  const DAV1D_URL = 'https://github.com/SDWebImage/libdav1d-Xcode.git';
  const dav1d = (fields) => ({
    url: DAV1D_URL,
    productName: 'libdav1d',
    version: { exact: '1.2.0' },
    ...fields,
  });
  const P = 'expo-image.disable-libdav1d';
  const core = { name: 'core', when: { podfileProperty: P, equals: 'true' }, manifestPatches: [] };

  it.each([
    [
      'a gated and an ungated entry',
      [dav1d({ autolinkWhen: { podfileProperty: P, disabledValue: 'true' } }), dav1d()],
      'the Swift package libdav1d-xcode',
    ],
    [
      'two entries that each declare one variant',
      [dav1d({ variants: [core] }), dav1d({ variants: [{ ...core, name: 'lite' }] })],
      'the Swift package libdav1d-xcode',
    ],
    [
      'two URLs that differ only in letter case, a trailing slash and a .git suffix',
      [dav1d(), dav1d({ url: 'https://github.com/sdwebimage/LIBDAV1D-xcode/' })],
      'the Swift package libdav1d-xcode',
    ],
    [
      'one product from two packages',
      [dav1d(), dav1d({ url: 'https://github.com/example/dav1d-fork.git' })],
      'the package product libdav1d',
    ],
  ])('refuses %s', (_, spmPackages, shared) => {
    const problem = spmPackageDuplicateProblem([
      { url: 'https://github.com/SDWebImage/SDWebImage.git', productName: 'SDWebImage' },
      ...spmPackages,
    ]);

    expect(problem).toContain(`spmPackages[1] and spmPackages[2] both declare ${shared}`);
  });

  it('accepts distinct packages, and an entry without a URL', () => {
    expect(
      spmPackageDuplicateProblem([dav1d(), { productName: 'libavif' }, { productName: 'libwebp' }])
    ).toBeNull();
  });
});
