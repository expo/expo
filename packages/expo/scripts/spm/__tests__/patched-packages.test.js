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

    expect(result).toEqual({ packageDependencies: [], productDependencies: [] });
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
