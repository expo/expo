import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { getChangedFilesAsync } from './AffectedPackages';

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

async function createTempGitRepo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'expotools-affected-'));
  git(dir, 'init', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@expo.dev');
  git(dir, 'config', 'user.name', 'Test');
  git(dir, 'config', 'commit.gpgsign', 'false');
  await fs.mkdir(path.join(dir, 'apps/bare-expo/ios'), { recursive: true });
  await fs.mkdir(path.join(dir, 'packages/expo-ui/ios'), { recursive: true });
  await fs.writeFile(path.join(dir, 'apps/bare-expo/ios/Podfile.lock'), 'initial\n');
  await fs.writeFile(path.join(dir, 'packages/expo-ui/ios/View.swift'), 'v1\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-m', 'init');
  return dir;
}

describe('getChangedFilesAsync', () => {
  it('excludes uncommitted working-tree changes when includeUncommitted is false', async () => {
    const dir = await createTempGitRepo();
    try {
      git(dir, 'checkout', '-b', 'feature');
      await fs.writeFile(path.join(dir, 'packages/expo-ui/ios/View.swift'), 'v2\n');
      git(dir, 'add', '.');
      git(dir, 'commit', '-m', 'edit expo-ui');

      // Simulate `pod install` dirtying Podfile.lock in the working tree.
      await fs.writeFile(path.join(dir, 'apps/bare-expo/ios/Podfile.lock'), 'dirty\n');

      const ciResult = await getChangedFilesAsync({
        cwd: dir,
        scmBase: 'main',
        includeUncommitted: false,
      });
      assert.deepEqual(ciResult.changedFiles, ['packages/expo-ui/ios/View.swift']);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('ignores ignoredUncommittedPaths only when uncommitted, preserving committed changes', async () => {
    const dir = await createTempGitRepo();
    try {
      git(dir, 'checkout', '-b', 'feature');
      await fs.writeFile(path.join(dir, 'apps/bare-expo/ios/Podfile.lock'), 'dirty\n');
      await fs.writeFile(path.join(dir, 'packages/expo-ui/ios/View.swift'), 'uncommitted\n');

      const uncommittedIgnored = await getChangedFilesAsync({
        cwd: dir,
        scmBase: 'main',
        includeUncommitted: true,
        ignoredUncommittedPaths: ['apps/bare-expo/ios/Podfile.lock'],
      });
      assert.deepEqual(uncommittedIgnored.changedFiles, ['packages/expo-ui/ios/View.swift']);

      git(dir, 'add', 'apps/bare-expo/ios/Podfile.lock');
      git(dir, 'commit', '-m', 'commit Podfile.lock');

      const committedKept = await getChangedFilesAsync({
        cwd: dir,
        scmBase: 'main',
        includeUncommitted: true,
        ignoredUncommittedPaths: ['apps/bare-expo/ios/Podfile.lock'],
      });
      assert.equal(committedKept.changedFiles.includes('apps/bare-expo/ios/Podfile.lock'), true);
      assert.equal(committedKept.changedFiles.includes('packages/expo-ui/ios/View.swift'), true);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
