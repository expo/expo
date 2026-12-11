import spawnAsync from '@expo/spawn-async';
import { vol } from 'memfs';
import path from 'path';

import { mockSpawnPromise, STUB_SPAWN_CHILD } from '../../__tests__/spawn-utils';
import { NpmPackageManager } from '../NpmPackageManager';

jest.mock('@expo/spawn-async');
// Jest doesn't mock `node:fs` when mocking `fs`
jest.mock('fs', () => require('memfs').fs);
jest.mock('node:fs', () => require('memfs').fs);

beforeAll(() => {
  // Disable logging to clean up test output
  jest.spyOn(console, 'log').mockImplementation();
});

describe('NpmPackageManager', () => {
  const projectRoot = '/project/with-npm';

  it('name is set to npm', () => {
    const npm = new NpmPackageManager({ cwd: projectRoot });
    expect(npm.name).toBe('npm');
  });

  describe('getDefaultEnvironment', () => {
    it('runs npm with ADBLOCK=1 and DISABLE_OPENCOLLECTIVE=1', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.installAsync();

      expect(spawnAsync).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({
          env: expect.objectContaining({ ADBLOCK: '1', DISABLE_OPENCOLLECTIVE: '1' }),
        })
      );
    });

    it('runs with overwritten default environment', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot, env: { ADBLOCK: '0' } });
      await npm.installAsync();

      expect(spawnAsync).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({
          env: { ADBLOCK: '0', DISABLE_OPENCOLLECTIVE: '1' },
        })
      );
    });
  });

  describe('runBinAsync', () => {
    it('executes npx with the expected command and options', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.runBinAsync(['eslint', '.']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npx',
        expect.arrayContaining(['eslint', '.']),
        expect.objectContaining({ cwd: projectRoot })
      );
    });
  });

  describe('runAsync', () => {
    it('logs executed command', async () => {
      const log = jest.fn();
      const npm = new NpmPackageManager({ cwd: projectRoot, log });
      await npm.runAsync(['install', '--some-flag']);
      expect(log).toHaveBeenCalledWith('> npm install --some-flag');
    });

    it('inherits stdio output without silent', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.runAsync(['install']);

      expect(spawnAsync).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ stdio: 'inherit' })
      );
    });

    it('does not inherit stdio with silent', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot, silent: true });
      await npm.runAsync(['install']);

      expect(spawnAsync).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ stdio: undefined })
      );
    });

    it('returns spawn promise with child', () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      expect(npm.runAsync(['install'])).toHaveProperty(
        'child',
        expect.objectContaining(STUB_SPAWN_CHILD)
      );
    });

    it('adds a single package with custom parameters', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.runAsync(['install', '--save-peer', '@babel/core']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install', '--save-peer', '@babel/core'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('adds multiple packages with custom parameters', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.runAsync(['install', '--save-peer', '@babel/core', '@babel/runtime']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install', '--save-peer', '@babel/core', '@babel/runtime'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });
  });

  describe('versionAsync', () => {
    it('returns version from npm', async () => {
      jest
        .mocked(spawnAsync)
        .mockImplementation(() => mockSpawnPromise(Promise.resolve({ stdout: '7.0.0\n' })));

      const npm = new NpmPackageManager({ cwd: projectRoot });

      expect(await npm.versionAsync()).toBe('7.0.0');
      expect(spawnAsync).toHaveBeenCalledWith('npm', ['--version'], expect.anything());
    });
  });

  describe('getConfigAsync', () => {
    it('returns a configuration key from npm', async () => {
      jest
        .mocked(spawnAsync)
        .mockImplementation(() =>
          mockSpawnPromise(Promise.resolve({ stdout: 'https://custom.registry.org/\n' }))
        );

      const npm = new NpmPackageManager({ cwd: projectRoot });

      expect(await npm.getConfigAsync('registry')).toBe('https://custom.registry.org/');
      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['config', 'get', 'registry'],
        expect.anything()
      );
    });
  });

  describe('installAsync', () => {
    it('runs normal installation', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.installAsync();

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('runs installation with flags', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.installAsync(['--ignore-scripts']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install', '--ignore-scripts'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });
  });

  describe('uninstallAsync', () => {
    afterEach(() => vol.reset());

    it('removes node_modules folder relative to cwd', async () => {
      vol.fromJSON(
        {
          'package.json': '{}',
          'node_modules/expo/package.json': '{}',
        },
        projectRoot
      );

      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.uninstallAsync();

      expect(vol.existsSync(path.join(projectRoot, 'node_modules'))).toBe(false);
    });

    it('skips removing non-existing node_modules folder', async () => {
      vol.fromJSON({ 'package.json': '{}' }, projectRoot);

      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.uninstallAsync();

      expect(vol.existsSync(path.join(projectRoot, 'node_modules'))).toBe(false);
    });

    it('fails when no cwd is provided', async () => {
      const npm = new NpmPackageManager({ cwd: undefined });
      await expect(npm.uninstallAsync()).rejects.toThrow('cwd is required');
    });
  });

  describe('addAsync', () => {
    it('installs project without packages', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addAsync();

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('returns pending spawn promise with child', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      const pending = npm.addAsync(['expo']);

      expect(pending).toHaveProperty('child', expect.any(Promise));
      await expect(pending.child).resolves.toMatchObject(STUB_SPAWN_CHILD);
    });

    it('adds a single unversioned package to dependencies', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addAsync(['expo']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install', '--save', 'expo'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('adds a multiple unversioned package to dependencies', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addAsync(['expo', 'react-native']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install', '--save', 'expo', 'react-native'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('installs multiple versioned dependencies by updating package.json', async () => {
      vol.fromJSON({ 'package.json': '{}' }, projectRoot);

      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addAsync(['expo@^46', 'react-native@0.69.3']);

      const packageFile = JSON.parse(
        vol.readFileSync(path.join(projectRoot, 'package.json')).toString()
      );

      expect(packageFile).toHaveProperty(
        'dependencies',
        expect.objectContaining({ expo: '^46', 'react-native': '0.69.3' })
      );
      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('installs mixed dependencies with flags by updating package.json', async () => {
      vol.fromJSON({ 'package.json': '{}' }, projectRoot);

      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addAsync(['expo@^46', 'react-native@0.69.3', 'jest', '--ignore-scripts']);

      const packageFile = JSON.parse(
        vol.readFileSync(path.join(projectRoot, 'package.json')).toString()
      );

      expect(packageFile).toHaveProperty(
        'dependencies',
        expect.objectContaining({ expo: '^46', 'react-native': '0.69.3' })
      );
      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install', '--save', '--ignore-scripts', 'jest'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it.each(['-D', '--save-dev'])(
      'installs versioned dependencies to devDependencies with %s',
      async (flag) => {
        vol.fromJSON({ 'package.json': '{}' }, projectRoot);

        const npm = new NpmPackageManager({ cwd: projectRoot });
        await npm.addAsync([flag, 'typescript@~5.9.2']);

        const packageFile = JSON.parse(
          vol.readFileSync(path.join(projectRoot, 'package.json')).toString()
        );

        expect(packageFile).not.toHaveProperty('dependencies');
        expect(packageFile).toHaveProperty('devDependencies', { typescript: '~5.9.2' });
      }
    );

    it.each(['-D', '--save-dev'])(
      'moves an existing versioned dependency to devDependencies with %s',
      async (flag) => {
        vol.fromJSON(
          {
            'package.json': JSON.stringify({
              dependencies: { 'expo-constants': '~18.0.0', react: '19.1.0' },
            }),
          },
          projectRoot
        );

        const npm = new NpmPackageManager({ cwd: projectRoot });
        await npm.addAsync([flag, 'expo-constants@~18.0.9']);

        const packageFile = JSON.parse(
          vol.readFileSync(path.join(projectRoot, 'package.json')).toString()
        );

        expect(packageFile).toHaveProperty('dependencies', { react: '19.1.0' });
        expect(packageFile).toHaveProperty('devDependencies', { 'expo-constants': '~18.0.9' });
      }
    );

    it('keeps an existing versioned devDependency in devDependencies without a flag', async () => {
      vol.fromJSON(
        {
          'package.json': JSON.stringify({
            devDependencies: { 'expo-constants': '~18.0.0', typescript: '~5.9.2' },
          }),
        },
        projectRoot
      );

      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addAsync(['expo-constants@~18.0.9']);

      const packageFile = JSON.parse(
        vol.readFileSync(path.join(projectRoot, 'package.json')).toString()
      );

      expect(packageFile).toEqual({
        devDependencies: { 'expo-constants': '~18.0.9', typescript: '~5.9.2' },
      });
    });

    it('removes dependencies when a move with -D empties it', async () => {
      vol.fromJSON(
        { 'package.json': JSON.stringify({ dependencies: { typescript: '~5.8.0' } }) },
        projectRoot
      );

      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addAsync(['-D', 'typescript@~5.9.2']);

      const packageFile = JSON.parse(
        vol.readFileSync(path.join(projectRoot, 'package.json')).toString()
      );

      expect(packageFile).toEqual({ devDependencies: { typescript: '~5.9.2' } });
    });

    it('installs dist-tag versions with --save', async () => {
      vol.fromJSON({ 'package.json': '{}' }, projectRoot);

      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addAsync(['react-native@0.69.3', 'expo@next']);

      const packageFile = JSON.parse(
        vol.readFileSync(path.join(projectRoot, 'package.json')).toString()
      );

      expect(packageFile).toHaveProperty(
        'dependencies',
        expect.objectContaining({ 'react-native': '0.69.3' })
      );
      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install', '--save', 'expo@next'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('sorts dependencies alphabetically when updating package.json', async () => {
      vol.fromJSON({ 'package.json': '{}' }, projectRoot);

      const npm = new NpmPackageManager({ cwd: projectRoot });
      // non-alphabetical order
      await npm.addAsync(['zebra@^1.0.0', 'Alpha@^2.0.0', 'beta@^3.0.0', 'Gamma@^4.0.0']);

      const packageFile = JSON.parse(
        vol.readFileSync(path.join(projectRoot, 'package.json')).toString()
      );

      const dependencyKeys = Object.keys(packageFile.dependencies);
      expect(dependencyKeys).toEqual(['Alpha', 'beta', 'Gamma', 'zebra']);
    });
  });

  describe('addDevAsync', () => {
    it('installs project without packages', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addDevAsync();

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('returns pending spawn promise with child', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      const pending = npm.addDevAsync(['expo']);

      expect(pending).toHaveProperty('child', expect.any(Promise));
      await expect(pending.child).resolves.toMatchObject(STUB_SPAWN_CHILD);
    });

    it('adds a single unversioned package to dependencies', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addDevAsync(['expo']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install', '--save-dev', 'expo'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('adds a multiple unversioned package to dependencies', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addDevAsync(['expo', 'react-native']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install', '--save-dev', 'expo', 'react-native'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('installs multiple versioned dependencies by updating package.json', async () => {
      vol.fromJSON({ 'package.json': '{}' }, projectRoot);

      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addDevAsync(['expo@^46', 'react-native@0.69.3']);

      const packageFile = JSON.parse(
        vol.readFileSync(path.join(projectRoot, 'package.json')).toString()
      );

      expect(packageFile).toHaveProperty(
        'devDependencies',
        expect.objectContaining({ expo: '^46', 'react-native': '0.69.3' })
      );
      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('installs mixed dependencies with flags by updating package.json', async () => {
      vol.fromJSON({ 'package.json': '{}' }, projectRoot);

      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addDevAsync(['expo@^46', 'react-native@0.69.3', 'jest', '--ignore-scripts']);

      const packageFile = JSON.parse(
        vol.readFileSync(path.join(projectRoot, 'package.json')).toString()
      );

      expect(packageFile).toHaveProperty(
        'devDependencies',
        expect.objectContaining({ expo: '^46', 'react-native': '0.69.3' })
      );
      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install', '--save-dev', '--ignore-scripts', 'jest'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('installs dist-tag versions with --save', async () => {
      vol.fromJSON({ 'package.json': '{}' }, projectRoot);

      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addDevAsync(['react-native@0.69.3', 'expo@next']);

      const packageFile = JSON.parse(
        vol.readFileSync(path.join(projectRoot, 'package.json')).toString()
      );

      expect(packageFile).toHaveProperty(
        'devDependencies',
        expect.objectContaining({ 'react-native': '0.69.3' })
      );
      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install', '--save-dev', 'expo@next'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });
  });

  describe('addGlobalAsync', () => {
    it('installs project without packages', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addGlobalAsync();

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('adds a single package globally', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addGlobalAsync(['expo-cli@^5']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install', '--global', 'expo-cli@^5'],
        expect.anything()
      );
    });

    it('adds multiple packages globally', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.addGlobalAsync(['expo-cli@^5', 'eas-cli']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['install', '--global', 'expo-cli@^5', 'eas-cli'],
        expect.anything()
      );
    });
  });

  describe('removeAsync', () => {
    it('removes a single package', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.removeAsync(['metro']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['uninstall', 'metro'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('removes multiple packages', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.removeAsync(['metro', 'jest-haste-map']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['uninstall', 'metro', 'jest-haste-map'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });
  });

  describe('removeDevAsync', () => {
    it('removes a single package', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.removeDevAsync(['metro']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['uninstall', '--save-dev', 'metro'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('removes multiple packages', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.removeDevAsync(['metro', 'jest-haste-map']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['uninstall', '--save-dev', 'metro', 'jest-haste-map'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });
  });

  describe('removeGlobalAsync', () => {
    it('removes a single package', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.removeGlobalAsync(['expo-cli']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['uninstall', '--global', 'expo-cli'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });

    it('removes multiple packages', async () => {
      const npm = new NpmPackageManager({ cwd: projectRoot });
      await npm.removeGlobalAsync(['expo-cli', 'eas-cli']);

      expect(spawnAsync).toHaveBeenCalledWith(
        'npm',
        ['uninstall', '--global', 'expo-cli', 'eas-cli'],
        expect.objectContaining({ cwd: projectRoot })
      );
    });
  });

  describe('workspaceRoot', () => {
    const workspaceRoot = '/monorepo';
    const projectRoot = '/monorepo/packages/test';

    it('returns null for non-monorepo project', () => {
      vol.fromJSON(
        {
          'package.json': JSON.stringify({ name: 'project' }),
        },
        projectRoot
      );

      const npm = new NpmPackageManager({ cwd: projectRoot });
      expect(npm.workspaceRoot()).toBeNull();
    });

    it('returns new instance for monorepo project', () => {
      vol.fromJSON(
        {
          'packages/test/package.json': JSON.stringify({ name: 'project' }),
          'package.json': JSON.stringify({
            name: 'monorepo',
            workspaces: ['packages/*'],
          }),
        },
        workspaceRoot
      );

      const npm = new NpmPackageManager({ cwd: projectRoot });
      const root = npm.workspaceRoot();
      expect(root).toBeInstanceOf(NpmPackageManager);
      expect(root).not.toBe(npm);
    });
  });
});
