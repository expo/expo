'use strict';

const fs = require('fs');
const path = require('path');

const { isPluginError } = require('../diagnostics');
const { linkPatchedPackages, patchManifest } = require('../patched-packages');
const { makeGitRepo, makeTempDir, removeTempDirs, thrownBy } = require('./helpers');

afterAll(removeTempDirs);

const DAV1D_URL = 'https://github.com/SDWebImage/libdav1d-Xcode.git';
const dav1dManifest = 'exclude: ["dav1d/src/arm", "dav1d/tools"]\n';
const dav1d = {
  url: DAV1D_URL,
  productName: 'libdav1d',
  version: { exact: '1.2.0' },
  manifestPatches: [{ find: '"dav1d/src/arm", ', replace: '"dav1d/src/arm/32", ' }],
};
const webp = {
  url: 'https://github.com/SDWebImage/libwebp-Xcode.git',
  productName: 'libwebp',
  version: { exact: '1.6.0' },
};

const DISABLE_LIBDAV1D = 'expo-image.disable-libdav1d';
const AVIF_URL = 'https://github.com/SDWebImage/libavif-Xcode.git';
const avifManifest = 'dependencies: ["libaom"]\n';
const avif = {
  url: AVIF_URL,
  productName: 'libavif',
  version: { exact: '1.0.0' },
  manifestPatches: [{ find: '"libaom"', replace: '"libdav1d"' }],
  variants: [
    {
      name: 'core',
      when: { podfileProperty: DISABLE_LIBDAV1D, equals: 'true' },
      manifestPatches: [{ find: '"libaom"', replace: '' }],
    },
  ],
};
const gatedDav1d = {
  ...dav1d,
  autolinkWhen: { podfileProperty: DISABLE_LIBDAV1D, disabledValue: 'true' },
};
const libdav1dDisabled = { [DISABLE_LIBDAV1D]: 'true' };

/** A clone that writes the upstream manifest of `url` without git or the network. */
const fakeClone = (manifests = { [DAV1D_URL]: dav1dManifest, [AVIF_URL]: avifManifest }) =>
  jest.fn((url, version, destination) => {
    fs.mkdirSync(destination, { recursive: true });
    fs.writeFileSync(path.join(destination, 'Package.swift'), manifests[url]);
  });

const expoImage = (...spmPackages) => ({ packageName: 'expo-image', spmPackages });

describe('linkPatchedPackages', () => {
  it('links a patched copy of each package that spm.config.json patches', () => {
    const outDir = makeTempDir('expo-spm-patched-');
    const clone = fakeClone();
    const copy = path.join(outDir, 'patched', 'libdav1d-Xcode');

    const result = linkPatchedPackages([expoImage(dav1d, webp)], outDir, { clone });

    expect(result).toEqual({
      packageDependencies: [{ name: 'libdav1d-Xcode', path: copy }],
      productDependencies: [{ name: 'libdav1d', package: 'libdav1d-Xcode' }],
      copies: [{ name: 'libdav1d-Xcode', path: copy, url: DAV1D_URL, packageName: 'expo-image' }],
    });
    expect(clone).toHaveBeenCalledTimes(1);
    expect(clone).toHaveBeenCalledWith(DAV1D_URL, '1.2.0', expect.any(String));
    expect(fs.readFileSync(path.join(copy, 'Package.swift'), 'utf8')).toBe(
      'exclude: ["dav1d/src/arm/32", "dav1d/tools"]\n'
    );
    expect(fs.readdirSync(path.join(outDir, 'patched'))).toEqual(['libdav1d-Xcode']);
  });

  it('leaves remote a package without patches or without an exact version', () => {
    const outDir = makeTempDir('expo-spm-patched-');
    const clone = fakeClone();

    const result = linkPatchedPackages(
      [
        expoImage(webp, { ...dav1d, manifestPatches: [] }),
        { packageName: 'expo-other', spmPackages: [{ ...dav1d, version: { from: '1.2.0' } }] },
      ],
      outDir,
      { clone }
    );

    expect(result).toEqual({ packageDependencies: [], productDependencies: [], copies: [] });
    expect(clone).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(outDir, 'patched'))).toBe(false);
  });

  it('leaves remote a package declared without a URL', () => {
    const outDir = makeTempDir('expo-spm-patched-');
    const clone = fakeClone();

    const result = linkPatchedPackages([expoImage({ productName: 'libwebp' })], outDir, { clone });

    expect(result).toEqual({ packageDependencies: [], productDependencies: [], copies: [] });
    expect(clone).not.toHaveBeenCalled();
  });

  it('links one copy of a package that two modules patch', () => {
    const outDir = makeTempDir('expo-spm-patched-');
    const clone = fakeClone();

    const result = linkPatchedPackages(
      [expoImage(dav1d), { packageName: 'expo-other', spmPackages: [dav1d] }],
      outDir,
      { clone }
    );

    expect(clone).toHaveBeenCalledTimes(1);
    expect(result.packageDependencies).toHaveLength(1);
    expect(result.productDependencies).toEqual([{ name: 'libdav1d', package: 'libdav1d-Xcode' }]);
  });

  it('fails when the upstream manifest lacks the text a patch replaces', () => {
    const outDir = makeTempDir('expo-spm-patched-');
    const clone = fakeClone({ [DAV1D_URL]: 'exclude: ["dav1d/tools"]\n' });

    const error = thrownBy(() => linkPatchedPackages([expoImage(dav1d)], outDir, { clone }));

    expect(error?.message).toContain('libdav1d-Xcode 1.2.0');
    expect(error.message).toContain(JSON.stringify('"dav1d/src/arm", '));
    expect(error.message).toContain('expo-image');
    expect(fs.readdirSync(path.join(outDir, 'patched'))).toEqual([]);
  });

  it('fails when the package cannot be cloned', () => {
    const outDir = makeTempDir('expo-spm-patched-');
    const cause = new Error('fatal: Remote branch 1.2.0 not found in upstream origin');
    const clone = jest.fn(() => {
      throw cause;
    });

    const error = thrownBy(() => linkPatchedPackages([expoImage(dav1d)], outDir, { clone }));

    expect(error?.message).toContain(DAV1D_URL);
    expect(error.message).toContain('1.2.0');
    expect(error.message).toContain(cause.message);
    expect(error.cause).toBe(cause);
    expect(fs.readdirSync(path.join(outDir, 'patched'))).toEqual([]);
  });

  it('reuses a copy made from the same version and patches', () => {
    const outDir = makeTempDir('expo-spm-patched-');
    const clone = fakeClone();

    const first = linkPatchedPackages([expoImage(dav1d)], outDir, { clone });
    const second = linkPatchedPackages([expoImage(dav1d)], outDir, { clone });

    expect(clone).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });

  it('re-creates a copy whose patches changed', () => {
    const outDir = makeTempDir('expo-spm-patched-');
    const clone = fakeClone();
    const repatched = {
      ...dav1d,
      manifestPatches: [{ find: '"dav1d/src/arm", ', replace: '"dav1d/src/arm/64", ' }],
    };

    linkPatchedPackages([expoImage(dav1d)], outDir, { clone });
    const { packageDependencies } = linkPatchedPackages([expoImage(repatched)], outDir, { clone });

    expect(clone).toHaveBeenCalledTimes(2);
    expect(fs.readFileSync(path.join(packageDependencies[0].path, 'Package.swift'), 'utf8')).toBe(
      'exclude: ["dav1d/src/arm/64", "dav1d/tools"]\n'
    );
  });

  it('clones the tagged version with git', () => {
    const outDir = makeTempDir('expo-spm-patched-');
    const url = makeGitRepo(makeTempDir('expo-spm-remote-'), 'libdav1d-Xcode', '1.2.0', {
      'Package.swift': dav1dManifest,
    });

    const { packageDependencies } = linkPatchedPackages([expoImage({ ...dav1d, url })], outDir);

    expect(packageDependencies).toEqual([
      { name: 'libdav1d-Xcode', path: path.join(outDir, 'patched', 'libdav1d-Xcode') },
    ]);
    expect(fs.readFileSync(path.join(packageDependencies[0].path, 'Package.swift'), 'utf8')).toBe(
      'exclude: ["dav1d/src/arm/32", "dav1d/tools"]\n'
    );
  });

  it('passes a URL that starts with a dash to git as a repository, not an option', () => {
    const outDir = makeTempDir('expo-spm-patched-');
    const parent = makeTempDir('expo-spm-remote-');
    makeGitRepo(path.join(parent, '-remote'), 'libdav1d-Xcode', '1.2.0', {
      'Package.swift': dav1dManifest,
    });
    const cwd = process.cwd();
    process.chdir(parent);
    try {
      const { packageDependencies } = linkPatchedPackages(
        [expoImage({ ...dav1d, url: '-remote/libdav1d-Xcode.git' })],
        outDir
      );
      expect(packageDependencies).toEqual([
        { name: 'libdav1d-Xcode', path: path.join(outDir, 'patched', 'libdav1d-Xcode') },
      ]);
    } finally {
      process.chdir(cwd);
    }
  });

  it.each(['https://example.com/libdav1d-Xcode/..', 'https://example.com/libdav1d-Xcode/.git'])(
    'fails before it touches the output folder when %s gives no usable folder name',
    (url) => {
      const outDir = makeTempDir('expo-spm-patched-');
      const keep = path.join(outDir, 'patched', 'keep');
      fs.mkdirSync(keep, { recursive: true });
      const clone = fakeClone();

      const error = thrownBy(() =>
        linkPatchedPackages([expoImage({ ...dav1d, url })], outDir, { clone })
      );

      expect(error.message).toContain(url);
      expect(clone).not.toHaveBeenCalled();
      expect(fs.existsSync(keep)).toBe(true);
    }
  );

  it('warns when it leaves out patches because the version is not exact', () => {
    const warn = jest.fn();

    linkPatchedPackages(
      [expoImage({ ...dav1d, version: { from: '1.2.0' } })],
      makeTempDir('expo-spm-patched-'),
      { clone: fakeClone(), warn }
    );

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/expo-image.*libdav1d-Xcode.*exact/s);
  });

  it('warns when two modules patch the same package differently', () => {
    const warn = jest.fn();
    const other = { ...dav1d, version: { exact: '1.3.0' } };

    linkPatchedPackages(
      [expoImage(dav1d), { packageName: 'expo-other', spmPackages: [other] }],
      makeTempDir('expo-spm-patched-'),
      { clone: fakeClone(), warn }
    );

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/libdav1d-Xcode/);
    expect(warn.mock.calls[0][0]).toMatch(/expo-image/);
    expect(warn.mock.calls[0][0]).toMatch(/expo-other/);
  });

  it('warns when two modules patch the same package from different URLs', () => {
    const warn = jest.fn();
    const fork = { ...dav1d, url: 'https://github.com/example/libdav1d-Xcode.git' };

    linkPatchedPackages(
      [expoImage(dav1d), { packageName: 'expo-other', spmPackages: [fork] }],
      makeTempDir('expo-spm-patched-'),
      { clone: fakeClone(), warn }
    );

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain(DAV1D_URL);
    expect(warn.mock.calls[0][0]).toContain(fork.url);
  });

  it.each([
    ['another version', { ...dav1d, manifestPatches: undefined, version: { exact: '1.3.0' } }],
    ['a range', { ...dav1d, manifestPatches: undefined, version: { from: '1.0.0' } }],
  ])('warns when a module that does not patch the package asks for %s', (_, unpatched) => {
    const warn = jest.fn();

    linkPatchedPackages(
      [{ packageName: 'expo-other', spmPackages: [unpatched] }, expoImage(dav1d)],
      makeTempDir('expo-spm-patched-'),
      { clone: fakeClone(), warn }
    );

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/expo-other.*libdav1d-Xcode.*expo-image/s);
  });

  it('does not warn when a module that does not patch the package asks for the same version', () => {
    const warn = jest.fn();

    linkPatchedPackages(
      [
        expoImage(dav1d),
        { packageName: 'expo-other', spmPackages: [{ ...dav1d, manifestPatches: undefined }] },
      ],
      makeTempDir('expo-spm-patched-'),
      { clone: fakeClone(), warn }
    );

    expect(warn).not.toHaveBeenCalled();
  });

  it('does not warn when two modules patch the same package the same way', () => {
    const warn = jest.fn();

    linkPatchedPackages(
      [expoImage(dav1d), { packageName: 'expo-other', spmPackages: [dav1d] }],
      makeTempDir('expo-spm-patched-'),
      { clone: fakeClone(), warn }
    );

    expect(warn).not.toHaveBeenCalled();
  });
});

// tools/src/prebuilds/SPMBuild.test.ts runs the same cases against the prebuild copy of this rule.
describe('patchManifest', () => {
  const fixtures = path.join(__dirname, 'fixtures', 'manifest-patches');
  const input = fs.readFileSync(path.join(fixtures, 'input.Package.swift'), 'utf8');
  const cases = JSON.parse(fs.readFileSync(path.join(fixtures, 'cases.json'), 'utf8'));

  it.each(cases)('$name', ({ manifestPatches, expected, error }) => {
    const patch = () =>
      patchManifest(input, {
        packageName: 'expo-image',
        name: 'libdav1d-Xcode',
        pkg: { ...dav1d, manifestPatches },
      });
    if (error) {
      expect(patch).toThrow(/does not contain/);
    } else {
      expect(patch()).toBe(fs.readFileSync(path.join(fixtures, expected), 'utf8'));
    }
  });
});

describe('linkPatchedPackages with Podfile properties', () => {
  // The copy keeps the repository name as its last path component: SwiftPM derives a path
  // package's identity from it, and only a matching identity replaces the remote package.
  const coreCopy = (outDir) => path.join(outDir, 'patched', 'libavif-Xcode-core', 'libavif-Xcode');
  const defaultCopy = (outDir) => path.join(outDir, 'patched', 'libavif-Xcode');

  it('skips a package whose autolinkWhen condition is not met', () => {
    const outDir = makeTempDir('expo-spm-patched-');
    const clone = fakeClone();

    const result = linkPatchedPackages([expoImage(gatedDav1d, webp)], outDir, {
      clone,
      podfileProperties: libdav1dDisabled,
    });

    expect(result).toEqual({ packageDependencies: [], productDependencies: [], copies: [] });
    expect(clone).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(outDir, 'patched'))).toBe(false);
  });

  it('links the copy of the variant the properties select, patched with its own patches', () => {
    const outDir = makeTempDir('expo-spm-patched-');
    const clone = fakeClone();

    const result = linkPatchedPackages([expoImage(avif, gatedDav1d)], outDir, {
      clone,
      podfileProperties: libdav1dDisabled,
    });

    expect(result).toEqual({
      packageDependencies: [{ name: 'libavif-Xcode', path: coreCopy(outDir) }],
      productDependencies: [{ name: 'libavif', package: 'libavif-Xcode' }],
      copies: [
        { name: 'libavif-Xcode', path: coreCopy(outDir), url: AVIF_URL, packageName: 'expo-image' },
      ],
    });
    expect(clone).toHaveBeenCalledTimes(1);
    expect(clone).toHaveBeenCalledWith(AVIF_URL, '1.0.0', expect.any(String));
    expect(fs.readFileSync(path.join(coreCopy(outDir), 'Package.swift'), 'utf8')).toBe(
      'dependencies: []\n'
    );
    expect(fs.readdirSync(path.join(outDir, 'patched'))).toEqual(['libavif-Xcode-core']);
  });

  it.each([
    ['unset', {}],
    ['"false"', { [DISABLE_LIBDAV1D]: 'false' }],
  ])('links the default copies again once the property is %s', (_, podfileProperties) => {
    const outDir = makeTempDir('expo-spm-patched-');
    const clone = fakeClone();
    const link = (properties) =>
      linkPatchedPackages([expoImage(avif, gatedDav1d)], outDir, {
        clone,
        podfileProperties: properties,
      });

    expect(link(libdav1dDisabled).packageDependencies).toEqual([
      { name: 'libavif-Xcode', path: coreCopy(outDir) },
    ]);
    expect(link(podfileProperties)).toEqual({
      packageDependencies: [
        { name: 'libavif-Xcode', path: defaultCopy(outDir) },
        { name: 'libdav1d-Xcode', path: path.join(outDir, 'patched', 'libdav1d-Xcode') },
      ],
      productDependencies: [
        { name: 'libavif', package: 'libavif-Xcode' },
        { name: 'libdav1d', package: 'libdav1d-Xcode' },
      ],
      copies: [
        {
          name: 'libavif-Xcode',
          path: defaultCopy(outDir),
          url: AVIF_URL,
          packageName: 'expo-image',
        },
        {
          name: 'libdav1d-Xcode',
          path: path.join(outDir, 'patched', 'libdav1d-Xcode'),
          url: DAV1D_URL,
          packageName: 'expo-image',
        },
      ],
    });
    expect(fs.readFileSync(path.join(defaultCopy(outDir), 'Package.swift'), 'utf8')).toBe(
      'dependencies: ["libdav1d"]\n'
    );
  });
});

describe('linkPatchedPackages with a selected variant it cannot make', () => {
  const withCoreVariant = (overrides) => ({
    ...avif,
    variants: [{ ...avif.variants[0], ...overrides }],
  });
  const link = (pkg, outDir, clone = fakeClone()) =>
    thrownBy(() =>
      linkPatchedPackages([expoImage(pkg)], outDir, { clone, podfileProperties: libdav1dDisabled })
    );

  it.each([['/../../escaped'], ['..'], ['core/nested'], [''], ['core..v2']])(
    'refuses the variant name %j before it makes any path from it',
    (name) => {
      const outDir = makeTempDir('expo-spm-patched-');
      const clone = fakeClone();

      const error = link(withCoreVariant({ name }), outDir, clone);

      expect(isPluginError(error)).toBe(true);
      expect(error.message).toContain(JSON.stringify(name));
      expect(error.message).toContain('expo-image');
      expect(clone).not.toHaveBeenCalled();
      expect(fs.readdirSync(outDir)).toEqual([]);
    }
  );

  it("names the variant's manifestPatches when one does not match", () => {
    const outDir = makeTempDir('expo-spm-patched-');

    const error = link(
      withCoreVariant({ manifestPatches: [{ find: '"libdav1d"', replace: '' }] }),
      outDir
    );

    expect(isPluginError(error)).toBe(true);
    expect(error.message).toContain('"variants[].manifestPatches"');
    expect(error.message).toContain('"core"');
  });

  it.each([
    ['its package has no exact version', { ...avif, version: { from: '1.0.0' } }],
    ['it has no manifest patches', withCoreVariant({ manifestPatches: [] })],
  ])('fails when %s', (_, pkg) => {
    const outDir = makeTempDir('expo-spm-patched-');
    const clone = fakeClone();

    const error = link(pkg, outDir, clone);

    expect(isPluginError(error)).toBe(true);
    expect(error.message).toContain('"core"');
    expect(error.message).toContain('libavif-Xcode');
    expect(error.message).toContain(DISABLE_LIBDAV1D);
    expect(clone).not.toHaveBeenCalled();
  });
});

describe('linkPatchedPackages with an opt-in gate', () => {
  const optInDav1d = {
    ...dav1d,
    autolinkWhen: { podfileProperty: 'expo-image.enable-libdav1d', equals: 'true' },
  };

  it.each([
    ['unset', {}, []],
    ['"true"', { 'expo-image.enable-libdav1d': 'true' }, ['libdav1d-Xcode']],
    ['"false"', { 'expo-image.enable-libdav1d': 'false' }, []],
  ])(
    'links the package only when the property equals the value: %s',
    (_, podfileProperties, names) => {
      const { packageDependencies } = linkPatchedPackages(
        [expoImage(optInDav1d)],
        makeTempDir('expo-spm-patched-'),
        { clone: fakeClone(), podfileProperties }
      );

      expect(packageDependencies.map(({ name }) => name)).toEqual(names);
    }
  );
});

describe('linkPatchedPackages with a gate and a variant that disagree', () => {
  it('fails before it clones, naming the module and the Podfile property', () => {
    const clone = fakeClone();
    const selectedByFalse = {
      ...avif,
      variants: [
        { ...avif.variants[0], when: { podfileProperty: DISABLE_LIBDAV1D, equals: 'false' } },
      ],
    };

    const error = thrownBy(() =>
      linkPatchedPackages(
        [expoImage(selectedByFalse, gatedDav1d)],
        makeTempDir('expo-spm-patched-'),
        {
          clone,
          podfileProperties: {},
        }
      )
    );

    expect(isPluginError(error)).toBe(true);
    expect(error.message).toContain('expo-image');
    expect(error.message).toContain(DISABLE_LIBDAV1D);
    expect(clone).not.toHaveBeenCalled();
  });
});

describe('linkPatchedPackages with a gate or variant it cannot evaluate', () => {
  const withVariant = (variant) => ({ ...avif, variants: [{ ...avif.variants[0], ...variant }] });
  const withGate = (autolinkWhen) => ({ ...dav1d, autolinkWhen });

  it.each([
    ['a variant without a when', withVariant({ when: undefined }), 'variants[0]'],
    [
      'a variant whose equals is not a string',
      withVariant({ when: { podfileProperty: DISABLE_LIBDAV1D, equals: true } }),
      'variants[0]',
    ],
    [
      'a variant whose Podfile property is empty',
      withVariant({ when: { podfileProperty: '', equals: 'true' } }),
      'variants[0]',
    ],
    [
      'a variant whose when has a key beside its Podfile property and value',
      withVariant({ when: { ...avif.variants[0].when, disabledValue: 'true' } }),
      'disabledValue',
    ],
    ['a gate on an empty Podfile property', withGate({ podfileProperty: '' }), 'autolinkWhen'],
    [
      'a gate whose equals is null',
      withGate({ podfileProperty: DISABLE_LIBDAV1D, equals: null }),
      'autolinkWhen',
    ],
    [
      'a gate whose disabledValue is null',
      withGate({ podfileProperty: DISABLE_LIBDAV1D, disabledValue: null }),
      'autolinkWhen',
    ],
    [
      'a gate whose disabledValue is not a string',
      withGate({ podfileProperty: DISABLE_LIBDAV1D, disabledValue: true }),
      'autolinkWhen',
    ],
    [
      'a gate with both a disabledValue and an equals',
      withGate({ podfileProperty: DISABLE_LIBDAV1D, disabledValue: 'true', equals: 'true' }),
      'not both',
    ],
    ['variants that are not a list', { ...avif, variants: { core: avif.variants[0] } }, 'variants'],
    [
      'two variants on different Podfile properties',
      {
        ...avif,
        variants: [
          avif.variants[0],
          {
            ...avif.variants[0],
            name: 'other',
            when: { podfileProperty: 'other.property', equals: 'true' },
          },
        ],
      },
      'at most one variant',
    ],
    ['a gate on a pod', withGate({ podName: 'ExpoCamera' }), 'podName'],
    [
      'a gate with a key beside its Podfile property',
      withGate({ ...gatedDav1d.autolinkWhen, npmPackage: 'expo-camera' }),
      'npmPackage',
    ],
  ])('fails on %s, even with no Podfile property set', (_, pkg, field) => {
    const outDir = makeTempDir('expo-spm-patched-');
    const clone = fakeClone();

    const error = thrownBy(() =>
      linkPatchedPackages([expoImage(pkg)], outDir, { clone, podfileProperties: {} })
    );

    expect(isPluginError(error)).toBe(true);
    expect(error.message).toContain(field);
    expect(error.message).toContain(pkg.productName);
    expect(error.message).toContain('expo-image');
    expect(clone).not.toHaveBeenCalled();
  });
});

describe('linkPatchedPackages with one package that a module declares twice', () => {
  it.each([
    ['a gated and an ungated entry', [gatedDav1d, dav1d]],
    [
      'two entries that each declare one variant',
      [avif, { ...avif, variants: [{ ...avif.variants[0], name: 'lite' }] }],
    ],
  ])('fails before it clones on %s', (_, spmPackages) => {
    for (const podfileProperties of [{}, libdav1dDisabled]) {
      const clone = fakeClone();

      const error = thrownBy(() =>
        linkPatchedPackages([expoImage(...spmPackages)], makeTempDir('expo-spm-patched-'), {
          clone,
          podfileProperties,
        })
      );

      expect(isPluginError(error)).toBe(true);
      expect(error.message).toContain('expo-image');
      expect(error.message).toContain('spmPackages[0] and spmPackages[1] both declare');
      expect(clone).not.toHaveBeenCalled();
    }
  });
});

describe('linkPatchedPackages with a declared variant it cannot use', () => {
  const core = avif.variants[0];
  const withVariants = (...variants) => ({ ...avif, variants });

  it.each([
    ['a variant named "../escaped"', withVariants({ ...core, name: '../escaped' }), '"../escaped"'],
    [
      'a variant whose manifestPatches is not a list',
      withVariants({ ...core, manifestPatches: core.manifestPatches[0] }),
      'variants[0].manifestPatches',
    ],
    [
      'a variant without manifestPatches',
      withVariants({ ...core, manifestPatches: undefined }),
      'variants[0].manifestPatches',
    ],
    ['variants that are null', { ...avif, variants: null }, '"variants"'],
  ])('fails on %s, whether or not the Podfile property is set', (_, pkg, detail) => {
    for (const podfileProperties of [{}, libdav1dDisabled]) {
      const outDir = makeTempDir('expo-spm-patched-');
      const clone = fakeClone();

      const error = thrownBy(() =>
        linkPatchedPackages([expoImage(pkg)], outDir, { clone, podfileProperties })
      );

      expect(isPluginError(error)).toBe(true);
      expect(error.message).toContain(detail);
      expect(error.message).toContain('libavif');
      expect(error.message).toContain('expo-image');
      expect(clone).not.toHaveBeenCalled();
      expect(fs.readdirSync(outDir)).toEqual([]);
    }
  });
});

describe('linkPatchedPackages with a package with variants that several modules link', () => {
  const plainAvif = { ...avif, variants: undefined };
  const expoOther = (...spmPackages) => ({ packageName: 'expo-other', spmPackages });

  it.each([
    ['only the first module declares variants', avif, plainAvif],
    ['only the second module declares variants', plainAvif, avif],
    ['both modules declare variants', avif, avif],
    [
      'the second module spells the URL in other letter case',
      avif,
      { ...plainAvif, url: plainAvif.url.replace('libavif', 'LibAVIF') },
    ],
  ])('fails before it makes any copy when %s', (_, first, second) => {
    for (const podfileProperties of [{}, libdav1dDisabled]) {
      const outDir = makeTempDir('expo-spm-patched-');
      const clone = fakeClone();

      const error = thrownBy(() =>
        linkPatchedPackages([expoImage(first, dav1d), expoOther(second)], outDir, {
          clone,
          podfileProperties,
        })
      );

      expect(isPluginError(error)).toBe(true);
      expect(error.message).toContain('libavif');
      expect(error.message).toContain('expo-image');
      expect(error.message).toContain('expo-other');
      expect(error.message).toContain('not supported yet');
      expect(clone).not.toHaveBeenCalled();
    }
  });
});
