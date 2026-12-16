import fs from 'node:fs';
import path from 'node:path';

import { createFakeApp, createFakeProject, execute, executePassing, projectRoot } from './utils';

const templatePath = path.resolve(__dirname, '../../../expo-module-template');

function createModuleArgs(args: string[]) {
  return ['probe', '--local', '--name', 'Probe', '--source', templatePath, ...args];
}

/** Creates the `probe` local module in the app and returns its directory. */
async function createModule(app: string, args: string[] = []) {
  await executePassing(createModuleArgs(args), { cwd: app });
  return path.join(app, 'modules', 'probe');
}

function read(moduleDir: string, ...file: string[]) {
  return fs.readFileSync(path.join(moduleDir, ...file), 'utf8');
}

afterAll(async () => {
  await fs.promises.rm(projectRoot, { recursive: true, force: true });
});

describe('--modules-api', () => {
  it('creates an Expo Modules API 2.0 module by default', async () => {
    const moduleDir = await createModule(createFakeApp('modules-api-default', 59), [
      '--features',
      'Function',
      'View',
    ]);

    expect(read(moduleDir, 'ios', 'ProbeModule.swift')).toContain(
      '@ExpoModule("Probe", views: [ProbeView.self])'
    );
    expect(read(moduleDir, 'android', 'build.gradle')).toContain('v2 true');
  });

  it('uses the Module DSL on the platforms that the Expo Modules API 2.0 does not support the features on', async () => {
    const app = createFakeApp('modules-api-full-example', 59);
    const result = await executePassing(createModuleArgs(['--full-example']), { cwd: app });
    const moduleDir = path.join(app, 'modules', 'probe');

    expect(result.stdout).toContain(
      "The native code for Android uses the Expo Modules API 1.0, because the Expo Modules API 2.0 doesn't support ViewEvent on Android yet."
    );
    expect(read(moduleDir, 'ios', 'ProbeModule.swift')).toContain('@ExpoModule(');
    expect(read(moduleDir, 'android', 'build.gradle')).not.toContain('v2 true');
  });

  it('creates an Expo Modules API 1.0 module with v1', async () => {
    const moduleDir = await createModule(createFakeApp('modules-api-v1', 59), [
      '--modules-api',
      'v1',
    ]);

    expect(read(moduleDir, 'ios', 'ProbeModule.swift')).toContain('ModuleDefinition');
    expect(read(moduleDir, 'android', 'build.gradle')).not.toContain('v2 true');
  });

  it('fails before it asks for the module when v2 is requested in an SDK older than 59', async () => {
    const app = createFakeApp('modules-api-v2-sdk-58', 58);
    await expect(
      execute(createModuleArgs(['--modules-api', 'v2']), { cwd: app })
    ).rejects.toMatchObject({
      status: 1,
      stdout: expect.not.stringContaining('The local module will be created'),
      stderr: expect.stringContaining('--modules-api v1'),
    });
    expect(fs.existsSync(path.join(app, 'modules', 'probe'))).toBe(false);
  });

  it('ignores the Expo Modules API version for a module without native code', async () => {
    const app = createFakeApp('modules-api-web-sdk-57', 57);
    const result = await executePassing(createModuleArgs(['--platform', 'web']), { cwd: app });
    expect(result.stdout).not.toContain('Expo Modules API 1.0');

    await fs.promises.rm(path.join(app, 'modules', 'probe'), { recursive: true });
    await executePassing(createModuleArgs(['--platform', 'web', '--modules-api', 'v2']), {
      cwd: app,
    });
  });
});

describe('add-platform-support with the Expo Modules API 2.0', () => {
  it('fails for an Expo Modules API 2.0 module', async () => {
    const moduleDir = await createModule(createFakeProject('add-android-to-v2'), [
      '--platform',
      'apple',
    ]);
    await expect(
      execute([
        'add-platform-support',
        moduleDir,
        '--source',
        templatePath,
        '--platform',
        'android',
      ])
    ).rejects.toMatchObject({
      status: 1,
      stderr: expect.stringContaining('--modules-api v1'),
    });
  });
});
