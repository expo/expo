import fs from 'node:fs';
import path from 'node:path';

import { createFakeApp, createFakeProject, execute, executePassing, projectRoot } from './utils';

const templatePath = path.resolve(__dirname, '../../../expo-module-template');
// The CLI derives the Android package from the folder name of a module without Android code.
const KOTLIN_DIR = 'android/src/main/java/expo/modules/probe';

function createModuleArgs(args: string[]) {
  return ['probe', '--local', '--name', 'Probe', '--source', templatePath, ...args];
}

function addPlatformArgs(moduleDir: string, args: string[], source = templatePath) {
  return ['add-platform-support', moduleDir, '--source', source, ...args];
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
  it('uses the installed SDK of a standalone module when adding native code', async () => {
    const moduleDir = createFakeApp('standalone-sdk-58', 58);
    fs.writeFileSync(path.join(moduleDir, 'expo-module.config.json'), '{"platforms":["web"]}');
    const args = addPlatformArgs(moduleDir, ['--platform', 'android']);

    const missingTemplate = path.join(projectRoot, 'missing-template');
    await expect(
      execute(
        addPlatformArgs(
          moduleDir,
          ['--platform', 'android', '--modules-api', 'v2'],
          missingTemplate
        )
      )
    ).rejects.toMatchObject({
      status: 1,
      stderr: expect.stringContaining('Expo SDK 58'),
    });
    expect(fs.existsSync(path.join(moduleDir, 'android'))).toBe(false);

    await executePassing(args);
    expect(read(moduleDir, 'android', 'build.gradle')).not.toContain('v2 true');
    expect(JSON.parse(read(moduleDir, 'expo-module.config.json')).android.modules).toHaveLength(1);
  });

  it('checks the SDK before loading the template when matching an existing v2 module', async () => {
    const app = createFakeApp('match-v2-sdk-58', 58);
    const moduleDir = path.join(app, 'modules', 'probe');
    fs.mkdirSync(path.join(moduleDir, 'ios'), { recursive: true });
    fs.writeFileSync(path.join(moduleDir, 'expo-module.config.json'), '{"platforms":["apple"]}');
    fs.writeFileSync(
      path.join(moduleDir, 'ios', 'Probe.swift'),
      '@ExpoModule("Probe") class Probe: Module {}'
    );

    await expect(
      execute(addPlatformArgs(moduleDir, ['--platform', 'android'], path.join(app, 'missing')))
    ).rejects.toMatchObject({
      status: 1,
      stderr: expect.stringMatching(/Expo SDK 58.*to match the existing code.*--modules-api v1/s),
    });
  });

  it('adds Android with the features and views of the iOS module', async () => {
    const moduleDir = await createModule(createFakeProject('add-android-to-v2'), [
      '--platform',
      'apple',
      '--features',
      'AsyncFunction',
      'Event',
      'SharedObject',
      'View',
    ]);
    await executePassing(addPlatformArgs(moduleDir, ['--platform', 'android']));

    const kotlin = read(moduleDir, KOTLIN_DIR, 'ProbeModule.kt');
    expect(kotlin).toContain(
      '@ExpoModule("Probe", classes = [ProbeModuleSharedObject::class], views = [ProbeView::class])'
    );
    expect(kotlin).toContain('suspend fun setValueAsync');
    expect(kotlin).toContain('onChange(ChangeEventPayload(value))');
    expect(read(moduleDir, KOTLIN_DIR, 'ProbeView.kt')).toContain('@ExpoView');
    expect(read(moduleDir, KOTLIN_DIR, 'ProbeModuleSharedObject.kt')).toContain(
      '@ExpoSharedObject'
    );
    expect(read(moduleDir, 'android', 'build.gradle')).toContain('v2 true');
    expect(JSON.parse(read(moduleDir, 'expo-module.config.json'))).toEqual({
      platforms: ['apple', 'android'],
    });
  });

  it('adds Android with the Module DSL when the iOS views have events', async () => {
    const moduleDir = await createModule(createFakeProject('add-android-with-view-events'), [
      '--platform',
      'apple',
      '--features',
      'Function',
      'View',
      'ViewEvent',
    ]);
    const result = await executePassing(addPlatformArgs(moduleDir, ['--platform', 'android']));

    expect(result.stdout).toContain(
      "The native code for Android uses the Expo Modules API 1.0, because the Expo Modules API 2.0 doesn't support ViewEvent on Android yet."
    );
    expect(result.stdout).not.toContain('to match the existing code');
    const kotlin = read(moduleDir, KOTLIN_DIR, 'ProbeModule.kt');
    expect(kotlin).toContain('Function("hello")');
    expect(kotlin).toContain('Events("onTap")');
    expect(read(moduleDir, 'android', 'build.gradle')).not.toContain('v2 true');
    expect(JSON.parse(read(moduleDir, 'expo-module.config.json'))).toEqual({
      platforms: ['apple', 'android'],
      android: { modules: ['expo.modules.probe.ProbeModule'] },
    });
  });

  it('adds iOS to an Android module that expo-module.config.json does not list', async () => {
    const moduleDir = await createModule(createFakeProject('add-apple-to-v2'), [
      '--platform',
      'android',
      '--features',
      'Constant',
      'Function',
      'View',
    ]);
    await executePassing(addPlatformArgs(moduleDir, ['--platform', 'apple']));

    const swift = read(moduleDir, 'ios', 'ProbeModule.swift');
    expect(swift).toContain('@ExpoModule("Probe", views: [ProbeView.self])');
    expect(swift).toContain('let PI: Double = .pi');
    expect(swift).toContain('func hello() -> String');
    expect(read(moduleDir, 'ios', 'ProbeView.swift')).toContain('@ExpoView<ProbeViewProps>');
    expect(JSON.parse(read(moduleDir, 'expo-module.config.json'))).toEqual({
      platforms: ['android', 'apple'],
    });
  });

  it('fails to match an Expo Modules API 2.0 module with a template that does not include it', async () => {
    const olderTemplate = path.join(projectRoot, 'older-template');
    await fs.promises.cp(templatePath, olderTemplate, {
      recursive: true,
      filter: (source) => !source.startsWith(path.join(templatePath, 'snippets', 'v2')),
    });
    const moduleDir = await createModule(createFakeProject('add-to-v2-older-template'), [
      '--platform',
      'apple',
    ]);
    await expect(
      execute(addPlatformArgs(moduleDir, ['--platform', 'android'], olderTemplate))
    ).rejects.toMatchObject({
      status: 1,
      stderr: expect.stringMatching(/to match the existing code of the module.*--modules-api v1/s),
    });
  });

  it('says which version the new code uses to match the existing code', async () => {
    const moduleDir = await createModule(createFakeProject('add-apple-to-view-events'), [
      '--platform',
      'android',
      '--features',
      'View',
      'ViewEvent',
    ]);
    const result = await executePassing(addPlatformArgs(moduleDir, ['--platform', 'apple']));

    expect(result.stdout).toContain(
      'The new native code uses the Expo Modules API 1.0 to match the existing code. Pass --modules-api v2 to change it.'
    );
    expect(read(moduleDir, 'ios', 'ProbeModule.swift')).toContain('ModuleDefinition');
  });

  it('adds Expo Modules API 2.0 code to an Expo Modules API 1.0 module with v2', async () => {
    const moduleDir = await createModule(createFakeProject('add-v2-to-v1'), [
      '--platform',
      'apple',
      '--features',
      'Function',
      '--modules-api',
      'v1',
    ]);
    await executePassing(
      addPlatformArgs(moduleDir, ['--platform', 'android', '--modules-api', 'v2'])
    );

    expect(read(moduleDir, KOTLIN_DIR, 'ProbeModule.kt')).toContain('@ExpoModule("Probe")');
    expect(read(moduleDir, 'ios', 'ProbeModule.swift')).toContain('ModuleDefinition');
    expect(JSON.parse(read(moduleDir, 'expo-module.config.json'))).toEqual({
      platforms: ['apple', 'android'],
      apple: { modules: ['ProbeModule'] },
    });
  });
});
