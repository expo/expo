import fs from 'node:fs';
import os from 'node:os';
import path from 'path';

import requireContext from '../testing-library/require-context-ponyfill';

it('does not fail on non-existent directories', () => {
  expect(() => requireContext('./non-existent-directory')).not.toThrow();
  expect(requireContext('./non-existent-directory').keys()).toHaveLength(0);
});

it('can scan a directory', () => {
  expect(requireContext(__dirname).keys()).toContain('./require-context-ponyfill.test.node.ts');
});

it('can scan a sub-directory', () => {
  expect(requireContext(path.join(__dirname, '..')).keys()).toContain(
    './__tests__/require-context-ponyfill.test.node.ts'
  );
});

(canCreateSymlinks() ? describe : describe.skip)('symlinks', () => {
  let appDir: string;

  beforeEach(() => {
    appDir = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-router-context-'));
  });

  afterEach(() => {
    fs.rmSync(appDir, { recursive: true, force: true });
  });

  it('scans a directory under both its real and linked route paths', () => {
    const real = path.join(appDir, 'real');
    fs.mkdirSync(real);
    fs.writeFileSync(path.join(real, 'details.tsx'), '');
    fs.symlinkSync(real, path.join(appDir, 'linked'), 'junction');

    expect(requireContext(appDir).keys().sort()).toEqual([
      './linked/details.tsx',
      './real/details.tsx',
    ]);
  });

  it('does not recurse into a symlink to an ancestor', () => {
    const real = path.join(appDir, 'real');
    fs.mkdirSync(real);
    fs.writeFileSync(path.join(real, 'details.tsx'), '');
    fs.symlinkSync(appDir, path.join(real, 'ancestor'), 'junction');

    expect(requireContext(appDir).keys()).toEqual(['./real/details.tsx']);
  });

  it('includes a symlinked file', () => {
    const real = path.join(appDir, 'real');
    fs.mkdirSync(real);
    fs.writeFileSync(path.join(real, 'details.tsx'), '');
    fs.symlinkSync(path.join(real, 'details.tsx'), path.join(appDir, 'linked.tsx'), 'file');

    expect(requireContext(appDir).keys().sort()).toEqual([
      './linked.tsx',
      './real/details.tsx',
    ]);
  });

  it('skips a dangling symlink', () => {
    fs.writeFileSync(path.join(appDir, 'index.tsx'), '');
    fs.symlinkSync(path.join(appDir, 'missing.tsx'), path.join(appDir, 'broken.tsx'), 'file');

    expect(requireContext(appDir).keys()).toEqual(['./index.tsx']);
  });

  it('does not scan a symlinked node_modules directory', () => {
    const packages = path.join(appDir, 'packages');
    fs.mkdirSync(path.join(packages, 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(packages, 'pkg', 'index.tsx'), '');
    fs.symlinkSync(packages, path.join(appDir, 'node_modules'), 'junction');

    expect(requireContext(appDir).keys()).toEqual(['./packages/pkg/index.tsx']);
  });

  it('does not scan linked directories when scanSubDirectories is false', () => {
    const real = path.join(appDir, 'real');
    fs.mkdirSync(real);
    fs.writeFileSync(path.join(real, 'details.tsx'), '');
    fs.writeFileSync(path.join(appDir, 'index.tsx'), '');
    fs.symlinkSync(real, path.join(appDir, 'linked'), 'junction');
    fs.symlinkSync(path.join(real, 'details.tsx'), path.join(appDir, 'linked.tsx'), 'file');

    expect(requireContext(appDir, false).keys().sort()).toEqual(['./index.tsx', './linked.tsx']);
  });
});

it('will match a directory', () => {
  const context = requireContext(__dirname, true, /\.ios\.ts$/);
  // Make sure there are files
  expect(context.keys().length).toBeGreaterThan(0);
  // But not this file
  expect(context.keys()).not.toContain('./require-context-ponyfill.test.node.ts');
});

function canCreateSymlinks() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-router-symlink-'));
  try {
    fs.writeFileSync(path.join(dir, 'target.tsx'), '');
    fs.symlinkSync(path.join(dir, 'target.tsx'), path.join(dir, 'linked.tsx'), 'file');
    return true;
  } catch {
    return false;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
