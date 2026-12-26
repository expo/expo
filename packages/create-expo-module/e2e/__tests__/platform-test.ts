import fs from 'fs';

import {
  createFakeProject,
  createLocalTemplateAsync,
  ensureFolderExists,
  executePassing,
  expectFileExists,
  expectFileNotExists,
  getTemporaryPath,
  getTestPath,
  projectRoot,
  readJson,
} from './utils';

const localTemplateRoot = getTemporaryPath();
let localTemplatePath: string;

beforeAll(async () => {
  ensureFolderExists(projectRoot);
  localTemplatePath = await createLocalTemplateAsync(localTemplateRoot);
});

afterAll(async () => {
  // Clean up the entire test directory
  if (fs.existsSync(projectRoot)) {
    await fs.promises.rm(projectRoot, { recursive: true, force: true });
  }
  await fs.promises.rm(localTemplateRoot, { recursive: true, force: true });
});

describe('--platform option', () => {
  it('creates a module with --platform apple (single platform)', async () => {
    const projectName = 'platform-apple-only';

    await executePassing([
      projectName,
      '--no-example',
      '--name',
      'PlatformTest',
      '--package',
      'com.test.platform',
      '--platform',
      'apple',
      '--source',
      localTemplatePath,
    ]);

    expectFileExists(projectName, 'expo-module.config.json');
    const moduleConfig = readJson(projectName, 'expo-module.config.json');
    expect(moduleConfig.platforms).toEqual(['apple']);
    expect(moduleConfig.apple).toBeUndefined();
    expect(moduleConfig.android).toBeUndefined();

    // Platform directories should reflect the selected platforms
    expectFileExists(projectName, 'ios');
    expectFileNotExists(projectName, 'android');

    // Web module stub should exist (View is opt-in, so no View web file expected)
    expectFileExists(projectName, 'src/PlatformTestModule.web.ts');
    expect(
      fs.readFileSync(getTestPath(projectName, 'src/PlatformTestModule.web.ts'), 'utf8')
    ).toContain('not available on the web platform');
  });

  it('creates a module with --platform apple android (multiple platforms)', async () => {
    const projectName = 'platform-multi';

    await executePassing([
      projectName,
      '--no-example',
      '--name',
      'MultiPlatform',
      '--package',
      'com.test.multi',
      '--platform',
      'apple',
      'android',
      '--source',
      localTemplatePath,
    ]);

    const moduleConfig = readJson(projectName, 'expo-module.config.json');
    expect(moduleConfig.platforms).toEqual(['apple', 'android']);
    expect(moduleConfig.apple).toBeUndefined();
    expect(moduleConfig.android).toBeUndefined();

    // Both platform directories should be present
    expectFileExists(projectName, 'ios');
    expectFileExists(projectName, 'android');

    // Web module stub should exist (View is opt-in, so no View web file expected)
    expectFileExists(projectName, 'src/MultiPlatformModule.web.ts');
    expect(
      fs.readFileSync(getTestPath(projectName, 'src/MultiPlatformModule.web.ts'), 'utf8')
    ).toContain('not available on the web platform');
  });

  it('defaults to all platforms when --platform is not provided', async () => {
    const projectName = 'platform-default';

    await executePassing([
      projectName,
      '--no-example',
      '--name',
      'DefaultPlatform',
      '--package',
      'com.test.default',
      '--source',
      localTemplatePath,
    ]);

    const moduleConfig = readJson(projectName, 'expo-module.config.json');
    expect(moduleConfig.platforms).toEqual(['apple', 'android', 'web']);
    expect(moduleConfig.apple).toBeUndefined();
    expect(moduleConfig.android).toBeUndefined();

    // Both platform directories should be present
    expectFileExists(projectName, 'ios');
    expectFileExists(projectName, 'android');

    // Web module file should exist with the full implementation (View is opt-in, so no View web file expected)
    expectFileExists(projectName, 'src/DefaultPlatformModule.web.ts');
    expect(
      fs.readFileSync(getTestPath(projectName, 'src/DefaultPlatformModule.web.ts'), 'utf8')
    ).not.toContain('not available on the web platform');
  });

  it('creates a web-only module with no apple/android sections', async () => {
    const projectName = 'platform-web-only';

    await executePassing([
      projectName,
      '--no-example',
      '--name',
      'WebOnly',
      '--package',
      'com.test.webonly',
      '--platform',
      'web',
      '--source',
      localTemplatePath,
    ]);

    const moduleConfig = readJson(projectName, 'expo-module.config.json');
    expect(moduleConfig.platforms).toEqual(['web']);
    expect(moduleConfig.apple).toBeUndefined();
    expect(moduleConfig.android).toBeUndefined();

    // Neither platform directory should be present
    expectFileNotExists(projectName, 'ios');
    expectFileNotExists(projectName, 'android');

    // Web module file should exist with the full implementation (View is opt-in, so no View web file expected)
    expectFileExists(projectName, 'src/WebOnlyModule.web.ts');
    expect(
      fs.readFileSync(getTestPath(projectName, 'src/WebOnlyModule.web.ts'), 'utf8')
    ).not.toContain('not available on the web platform');
  });

  it('creates an android-only module', async () => {
    const projectName = 'platform-android-only';

    await executePassing([
      projectName,
      '--no-example',
      '--name',
      'AndroidOnly',
      '--package',
      'com.test.androidonly',
      '--platform',
      'android',
      '--source',
      localTemplatePath,
    ]);

    const moduleConfig = readJson(projectName, 'expo-module.config.json');
    expect(moduleConfig.platforms).toEqual(['android']);
    expect(moduleConfig.android).toBeUndefined();
    expect(moduleConfig.apple).toBeUndefined();

    // android/ should exist, ios/ should not
    expectFileExists(projectName, 'android');
    expectFileNotExists(projectName, 'ios');

    // Web module stub should exist (View is opt-in, so no View web file expected)
    expectFileExists(projectName, 'src/AndroidOnlyModule.web.ts');
    expect(
      fs.readFileSync(getTestPath(projectName, 'src/AndroidOnlyModule.web.ts'), 'utf8')
    ).toContain('not available on the web platform');
  });

  it('warns and defaults to all platforms when only invalid values are given', async () => {
    const fakeProject = createFakeProject('local-invalid-only');

    // "ios" is not a valid platform value (the correct value is "apple")
    const result = await executePassing(
      ['my-module', '--local', '--platform', 'ios', '--source', localTemplatePath],
      { cwd: fakeProject }
    );

    // Should warn about the unknown platform and the fallback
    expect(result.stderr).toMatch(/ios/);
    expect(result.stderr).toMatch(/Defaulting to all platforms/i);

    // Should have fallen back to all platforms
    const moduleConfig = readJson(
      'local-invalid-only/modules/my-module',
      'expo-module.config.json'
    );
    expect(moduleConfig.platforms).toEqual(['apple', 'android', 'web']);
    expect(moduleConfig.apple).toBeUndefined();
    expect(moduleConfig.android).toBeUndefined();
  });

  it('warns about and ignores invalid values when mixed with valid ones', async () => {
    const fakeProject = createFakeProject('local-mixed-invalid');

    // "ios" is invalid; "apple" is the correct value — only apple should be used
    const result = await executePassing(
      ['my-module', '--local', '--platform', 'apple', 'ios', '--source', localTemplatePath],
      { cwd: fakeProject }
    );

    // Should warn about the unknown platform "ios"
    expect(result.stderr).toMatch(/ios/);

    // Should have used only the valid platform
    const moduleConfig = readJson(
      'local-mixed-invalid/modules/my-module',
      'expo-module.config.json'
    );
    expect(moduleConfig.platforms).toEqual(['apple']);
    expect(moduleConfig.apple).toBeUndefined();
    expect(moduleConfig.android).toBeUndefined();
  });

  it('creates a local module with --platform respecting the selected platforms', async () => {
    const fakeProject = createFakeProject('local-platform-project');

    await executePassing(
      [
        'my-module',
        '--local',
        '--platform',
        'android',
        '--source',
        localTemplatePath,
        '--package-manager',
        'pnpm',
      ],
      { cwd: fakeProject }
    );

    const moduleConfig = readJson(
      'local-platform-project/modules/my-module',
      'expo-module.config.json'
    );
    expect(moduleConfig.platforms).toEqual(['android']);
    expect(moduleConfig.android).toBeUndefined();
    expect(moduleConfig.apple).toBeUndefined();

    // android/ should exist, ios/ should not
    expectFileExists('local-platform-project/modules/my-module', 'android');
    expectFileNotExists('local-platform-project/modules/my-module', 'ios');

    // Local modules never get their own pnpm-workspace.yaml
    expectFileNotExists('local-platform-project/modules/my-module', 'pnpm-workspace.yaml');

    // Web stub should be present
    expect(
      fs.readFileSync(
        getTestPath('local-platform-project/modules/my-module', 'src/MyModule.web.ts'),
        'utf8'
      )
    ).toContain('not available on the web platform');
  });
});
