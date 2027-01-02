import fs from 'fs';
import path from 'path';

import {
  createFakeProject,
  createLocalTemplateAsync,
  ensureFolderExists,
  execute,
  executePassing,
  expectFileExists,
  getTemporaryPath,
  projectRoot,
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

describe('CLI flags', () => {
  it('shows help with --help flag', async () => {
    const result = await executePassing(['--help']);

    expect(result.stdout).toMatch(/create-expo-module/i);
    expect(result.stdout).toMatch(/--name/);
    expect(result.stdout).toMatch(/--description/);
    expect(result.stdout).toMatch(/--package/);
    expect(result.stdout).toMatch(/--author-name/);
    expect(result.stdout).toMatch(/--barrel/);
    expect(result.stdout).toMatch(/--platform/);
    expect(result.stdout).toMatch(/--package-manager/);
    expect(result.stdout).toMatch(/--license/);
    expect(result.stdout).toMatch(/--module-version/);
  });

  it('shows version with --version flag', async () => {
    const result = await executePassing(['--version']);

    // Should output a semver version
    expect(result.stdout).toMatch(/\d+\.\d+\.\d+/);
  });
});

describe('--barrel option', () => {
  let localProjectRoot: string;

  beforeAll(() => {
    localProjectRoot = getTemporaryPath();
    fs.mkdirSync(localProjectRoot, { recursive: true });
    // Minimal package.json so the CLI can locate the project root when walking upward
    fs.writeFileSync(
      path.join(localProjectRoot, 'package.json'),
      JSON.stringify({ name: 'test-app', version: '1.0.0' })
    );
  });

  afterAll(async () => {
    if (fs.existsSync(localProjectRoot)) {
      await fs.promises.rm(localProjectRoot, { recursive: true, force: true });
    }
  });

  it('does not generate index.ts barrel file by default', async () => {
    const slug = 'no-barrel-module';

    await executePassing([slug, '--local', '--source', localTemplatePath], {
      cwd: localProjectRoot,
    });

    const indexPath = path.join(localProjectRoot, 'modules', slug, 'index.ts');
    expect({ [indexPath]: fs.existsSync(indexPath) }).toEqual({ [indexPath]: false });
  });

  it('generates index.ts barrel file with correct re-exports when --barrel is set', async () => {
    const slug = 'barrel-module';

    await executePassing(
      [slug, '--local', '--barrel', '--features', 'View', '--source', localTemplatePath],
      { cwd: localProjectRoot }
    );

    const indexPath = path.join(localProjectRoot, 'modules', slug, 'index.ts');
    expect({ [indexPath]: fs.existsSync(indexPath) }).toEqual({ [indexPath]: true });

    const content = fs.readFileSync(indexPath, 'utf8');
    // Re-exports the native module as default
    expect(content).toMatch(/export \{ default \} from '\.\/src\//);
    // Re-exports the view with its name
    expect(content).toMatch(/export \{ default as \w+View \} from '\.\/src\//);
    // Re-exports all types
    expect(content).toMatch(/export \* from '\.\/src\//);
  });

  it('shows a single barrel-style import path in success output when --barrel is set', async () => {
    const slug = 'barrel-message-module';

    const result = await executePassing(
      [slug, '--local', '--barrel', '--source', localTemplatePath],
      { cwd: localProjectRoot }
    );

    // The success message should point to the module root (no /src/ sub-path)
    expect(result.stdout).toMatch(new RegExp(`from './modules/${slug}'`));
    expect(result.stdout).not.toMatch(new RegExp(`from './modules/${slug}/src/`));
  });

  it('shows direct src/ import paths in success output without --barrel', async () => {
    const slug = 'no-barrel-message-module';

    const result = await executePassing([slug, '--local', '--source', localTemplatePath], {
      cwd: localProjectRoot,
    });

    // The success message should include a direct src/ path
    expect(result.stdout).toMatch(new RegExp(`from './modules/${slug}/src/`));
  });
});

describe('CI mode detection', () => {
  let ciProjectRoot: string;

  beforeAll(() => {
    ciProjectRoot = createFakeProject();
  });

  afterAll(async () => {
    if (fs.existsSync(ciProjectRoot)) {
      await fs.promises.rm(ciProjectRoot, { recursive: true, force: true });
    }
  });

  it('completes non-interactively with CI=1', async () => {
    const result = await executePassing(
      ['detect-ci-one', '--local', '--source', localTemplatePath],
      {
        cwd: ciProjectRoot,
        env: { CI: '1' },
      }
    );
    expect(result.stdout).toMatch(/Successfully created/);
  });

  it('completes non-interactively with CI=true', async () => {
    const result = await executePassing(
      ['detect-ci-true', '--local', '--source', localTemplatePath],
      { cwd: ciProjectRoot, env: { CI: 'true' } }
    );
    expect(result.stdout).toMatch(/Successfully created/);
  });

  it('completes non-interactively with CI=TRUE (case-insensitive)', async () => {
    const result = await executePassing(
      ['detect-ci-true-upper', '--local', '--source', localTemplatePath],
      { cwd: ciProjectRoot, env: { CI: 'TRUE' } }
    );
    expect(result.stdout).toMatch(/Successfully created/);
  });

  it('completes non-interactively when EXPO_NONINTERACTIVE=1 and CI is not set', async () => {
    const result = await executePassing(
      ['detect-expo-noninteractive', '--local', '--source', localTemplatePath],
      { cwd: ciProjectRoot, env: { CI: '0', EXPO_NONINTERACTIVE: '1' } }
    );
    expect(result.stdout).toMatch(/Successfully created/);
  });

  it('completes non-interactively via non-TTY stdin when neither CI nor EXPO_NONINTERACTIVE is set', async () => {
    // CI=0 and EXPO_NONINTERACTIVE unset — spawned processes always have non-TTY stdin,
    // so isInteractive() falls through to the isTTY check and returns false
    const result = await executePassing(
      ['detect-non-tty', '--local', '--source', localTemplatePath],
      { cwd: ciProjectRoot, env: { CI: '0' } }
    );
    expect(result.stdout).toMatch(/Successfully created/);
  });
});

describe('add-platform-support', () => {
  const localTemplatePath = path.resolve(__dirname, '../../../expo-module-template');

  /**
   * Creates a local module inside a fake Expo project using --local.
   * Returns the absolute path to the created module directory.
   */
  async function createLocalModule(
    projectPath: string,
    slug: string,
    platforms: string[],
    features: string[] = []
  ): Promise<string> {
    const moduleName =
      slug.charAt(0).toUpperCase() +
      slug.slice(1).replace(/-./g, (m) => (m[1] ?? '').toUpperCase());
    const args = [
      '--local',
      slug,
      '--name',
      moduleName,
      '--package',
      `expo.modules.${slug.replace(/-/g, '')}`,
      '--platform',
      ...platforms,
      '--modules-api',
      'v1',
      '--source',
      localTemplatePath,
    ];
    if (features.length > 0) {
      args.push('--features', ...features);
    }
    await executePassing(args, { cwd: projectPath });
    return path.join(projectPath, 'modules', slug);
  }

  it('adds android support to an apple-only module with Function and AsyncFunction', async () => {
    const project = createFakeProject('aps-fn-project');
    const modulePath = await createLocalModule(
      project,
      'aps-fn',
      ['apple'],
      ['Function', 'AsyncFunction']
    );

    await executePassing([
      'add-platform-support',
      modulePath,
      '--platform',
      'android',
      '--source',
      localTemplatePath,
    ]);

    expect(fs.existsSync(path.join(modulePath, 'android'))).toBe(true);

    const config = JSON.parse(
      fs.readFileSync(path.join(modulePath, 'expo-module.config.json'), 'utf-8')
    );
    expect(config.platforms).toContain('android');
    expect(config.android).toBeDefined();

    // Find the Kotlin module file and check it has the expected snippets
    const pkgDir = path.join(
      modulePath,
      'android',
      'src',
      'main',
      'java',
      'expo',
      'modules',
      'apsfn'
    );
    const ktFiles = fs.readdirSync(pkgDir);
    const moduleKt = ktFiles.find((f) => f.endsWith('Module.kt'))!;
    const ktContent = fs.readFileSync(path.join(pkgDir, moduleKt), 'utf-8');
    expect(ktContent).toContain('Function(');
    expect(ktContent).toContain('AsyncFunction(');
  });

  it('adds apple support to an android-only module with View and ViewEvent', async () => {
    const project = createFakeProject('aps-view-project');
    const modulePath = await createLocalModule(
      project,
      'aps-view',
      ['android'],
      ['View', 'ViewEvent']
    );

    await executePassing([
      'add-platform-support',
      modulePath,
      '--platform',
      'apple',
      '--source',
      localTemplatePath,
    ]);

    expect(fs.existsSync(path.join(modulePath, 'ios'))).toBe(true);

    const config = JSON.parse(
      fs.readFileSync(path.join(modulePath, 'expo-module.config.json'), 'utf-8')
    );
    expect(config.platforms).toContain('apple');
    expect(config.apple).toBeDefined();

    const swiftContent = fs.readFileSync(
      path.join(modulePath, 'ios', 'ApsViewModule.swift'),
      'utf-8'
    );
    expect(swiftContent).toContain('View(');
  });

  it('adds android support to an apple-only module with SharedObject', async () => {
    const project = createFakeProject('aps-so-project');
    const modulePath = await createLocalModule(project, 'aps-so', ['apple'], ['SharedObject']);

    await executePassing([
      'add-platform-support',
      modulePath,
      '--platform',
      'android',
      '--source',
      localTemplatePath,
    ]);

    expect(fs.existsSync(path.join(modulePath, 'android'))).toBe(true);

    const config = JSON.parse(
      fs.readFileSync(path.join(modulePath, 'expo-module.config.json'), 'utf-8')
    );
    expect(config.platforms).toContain('android');

    const pkgDir = path.join(
      modulePath,
      'android',
      'src',
      'main',
      'java',
      'expo',
      'modules',
      'apsso'
    );
    const ktFiles = fs.readdirSync(pkgDir);
    const soKt = ktFiles.find((f) => f.includes('SharedObject'));
    expect(soKt).toBeDefined();
  });

  it('adds web support to an apple-only module and updates .web.ts from stub to implementation', async () => {
    const project = createFakeProject('aps-web-project');
    const modulePath = await createLocalModule(project, 'aps-web', ['apple'], ['Function']);

    await executePassing([
      'add-platform-support',
      modulePath,
      '--platform',
      'web',
      '--source',
      localTemplatePath,
    ]);

    const config = JSON.parse(
      fs.readFileSync(path.join(modulePath, 'expo-module.config.json'), 'utf-8')
    );
    expect(config.platforms).toContain('web');

    const webContent = fs.readFileSync(
      path.join(modulePath, 'src', 'ApsWebModule.web.ts'),
      'utf-8'
    );
    expect(webContent).not.toContain('not available on the web platform');
  });

  it('does not overwrite existing wrapper files when adding a native platform to a web-enabled module', async () => {
    const project = createFakeProject('aps-preserve-project');
    const modulePath = await createLocalModule(project, 'aps-preserve', ['apple', 'web'], ['View']);
    const wrapperPath = path.join(modulePath, 'src', 'ApsPreserveView.tsx');
    const webViewPath = path.join(modulePath, 'src', 'ApsPreserveView.web.tsx');
    const wrapperSentinel = '// custom wrapper change';
    const webViewSentinel = '// custom web view change';

    fs.writeFileSync(wrapperPath, `${wrapperSentinel}\n`);
    fs.writeFileSync(webViewPath, `${webViewSentinel}\n`);

    await executePassing([
      'add-platform-support',
      modulePath,
      '--platform',
      'android',
      '--source',
      localTemplatePath,
    ]);

    expect(fs.readFileSync(wrapperPath, 'utf-8')).toBe(`${wrapperSentinel}\n`);
    expect(fs.readFileSync(webViewPath, 'utf-8')).toBe(`${webViewSentinel}\n`);
  });

  it('uses the module source declaration as the public module name when no native implementation exists', async () => {
    const project = createFakeProject('aps-name-fallback-project');
    const modulePath = await createLocalModule(project, 'aps-name-fallback', ['web']);
    const moduleTsPath = path.join(modulePath, 'src', 'ApsNameFallbackModule.ts');

    fs.writeFileSync(
      moduleTsPath,
      `import { requireNativeModule } from 'expo';

type NativeModuleShape = {
  hello(): string;
};

export default requireNativeModule<NativeModuleShape>('ExpoImage');
`,
      'utf8'
    );

    await executePassing([
      'add-platform-support',
      modulePath,
      '--platform',
      'apple',
      '--source',
      localTemplatePath,
    ]);

    const swiftContent = fs.readFileSync(
      path.join(modulePath, 'ios', 'ApsNameFallbackModule.swift'),
      'utf-8'
    );
    expect(swiftContent).toContain('@ExpoModule("ExpoImage")');
  });

  it('aborts when the requested platform is already supported', async () => {
    const project = createFakeProject('aps-conflict-project');
    const modulePath = await createLocalModule(project, 'aps-conflict', ['apple', 'android']);

    let thrownError: any;
    try {
      await execute([
        'add-platform-support',
        modulePath,
        '--platform',
        'android',
        '--source',
        localTemplatePath,
      ]);
    } catch (e) {
      thrownError = e;
    }
    expect(thrownError?.status).not.toBe(0);
    // android should not be duplicated in config
    const config = JSON.parse(
      fs.readFileSync(path.join(modulePath, 'expo-module.config.json'), 'utf-8')
    );
    expect(config.platforms.filter((p: string) => p === 'android')).toHaveLength(1);
  });

  it('aborts all-or-nothing when one of the requested platforms already exists', async () => {
    const project = createFakeProject('aps-partial-project');
    const modulePath = await createLocalModule(project, 'aps-partial', ['apple']);

    let thrownError: any;
    try {
      await execute([
        'add-platform-support',
        modulePath,
        '--platform',
        'android',
        'apple',
        '--source',
        localTemplatePath,
      ]);
    } catch (e) {
      thrownError = e;
    }
    expect(thrownError?.status).not.toBe(0);
    // android must NOT have been added (all-or-nothing)
    expect(fs.existsSync(path.join(modulePath, 'android'))).toBe(false);
  });

  it('throws in non-interactive (CI) mode when --platform is not provided', async () => {
    const project = createFakeProject('aps-noninteractive-project');
    const modulePath = await createLocalModule(project, 'aps-ni', ['apple']);

    let thrownError: any;
    try {
      // execute() already sets CI=1, so non-interactive mode is active
      await execute(['add-platform-support', modulePath, '--source', localTemplatePath]);
    } catch (e) {
      thrownError = e;
    }
    expect(thrownError?.status).not.toBe(0);
  });

  it('uses --features flag to override auto-detected features', async () => {
    const project = createFakeProject('aps-features-flag-project');
    // Module has Function + AsyncFunction in native source
    const modulePath = await createLocalModule(
      project,
      'aps-ff',
      ['apple'],
      ['Function', 'AsyncFunction']
    );

    // But we override with just View when adding android
    await executePassing([
      'add-platform-support',
      modulePath,
      '--platform',
      'android',
      '--features',
      'View',
      '--source',
      localTemplatePath,
    ]);

    const pkgDir = path.join(
      modulePath,
      'android',
      'src',
      'main',
      'java',
      'expo',
      'modules',
      'apsff'
    );
    const ktFiles = fs.readdirSync(pkgDir);
    const moduleKt = ktFiles.find((f) => f.endsWith('Module.kt'))!;
    const ktContent = fs.readFileSync(path.join(pkgDir, moduleKt), 'utf-8');
    expect(ktContent).toContain('View(');
    expect(ktContent).not.toContain('AsyncFunction(');
  });
});

describe('standalone SharedObject imports', () => {
  it('installs and builds outside an Expo app', async () => {
    const projectName = 'shared-object-standalone';
    await executePassing([
      projectName,
      '--no-example',
      '--name',
      'DependencyProbe',
      '--package-manager',
      'npm',
      '--author-name',
      'Test',
      '--author-email',
      'test@example.com',
      '--author-url',
      'https://example.com',
      '--repo',
      'https://example.com/module',
      '--features',
      'SharedObject',
      '--source',
      localTemplatePath,
    ]);

    expectFileExists(projectName, 'build/DependencyProbeModuleSharedObject.d.ts');
  });
});
