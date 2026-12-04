'use strict';

const fs = require('fs');
const path = require('path');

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

/** A clone that writes the upstream manifest of `url` without git or the network. */
const fakeClone = (manifests = { [DAV1D_URL]: dav1dManifest }) =>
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
        expoImage(
          webp,
          { ...dav1d, manifestPatches: [] },
          { ...dav1d, version: { from: '1.2.0' } }
        ),
      ],
      outDir,
      { clone }
    );

    expect(result).toEqual({ packageDependencies: [], productDependencies: [], copies: [] });
    expect(clone).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(outDir, 'patched'))).toBe(false);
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
