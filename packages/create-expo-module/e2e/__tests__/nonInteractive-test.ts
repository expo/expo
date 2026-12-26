import fs from 'fs';

import {
  createLocalTemplateAsync,
  createTestPath,
  ensureFolderExists,
  executePassing,
  expectFileExists,
  getTemporaryPath,
  getTestPath,
  projectRoot,
  readJson,
  runScriptPassing,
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

describe('non-interactive module creation', () => {
  it('creates a module with CLI options in CI mode', async () => {
    const projectName = 'ci-module';

    await executePassing([
      projectName,
      '--no-example',
      '--source',
      localTemplatePath,
      '--name',
      'TestModule',
      '--description',
      'A test module',
      '--package',
      'com.test.module',
      '--author-name',
      'Test Author',
      '--author-email',
      'test@example.com',
      '--author-url',
      'https://github.com/test',
      '--repo',
      'https://github.com/test/ci-module',
      '--package-manager',
      'pnpm',
    ]);

    // Check essential files exist
    expectFileExists(projectName, 'package.json');
    expectFileExists(projectName, 'src/index.ts');
    expectFileExists(projectName, 'android');
    expectFileExists(projectName, 'ios');

    // Verify package.json content
    const packageJson = readJson(projectName, 'package.json');
    expect(packageJson.name).toBe('ci-module');
    expect(packageJson.version).toBe('0.1.0');
    expect(packageJson.description).toBe('A test module');
    expect(packageJson.author).toBe('Test Author <test@example.com> (https://github.com/test)');
    expect(packageJson.repository).toBe('https://github.com/test/ci-module');

    // Verify Android package structure
    expectFileExists(projectName, 'android/src/main/java/com/test/module');

    // The module should be built (TypeScript compiled)
    expectFileExists(projectName, 'build');

    // The template's lint and test setup should work with its dependencies
    await runScriptPassing(projectName, 'lint');
    fs.mkdirSync(getTestPath(projectName, 'src/__tests__'));
    fs.writeFileSync(
      getTestPath(projectName, 'src/__tests__/smoke-test.ts'),
      [
        `import { Platform } from 'react-native';`,
        ``,
        `it('runs with the jest-expo preset', () => {`,
        `  expect(Platform.OS).toBe('ios');`,
        `});`,
        ``,
      ].join('\n')
    );
    const testResult = await runScriptPassing(projectName, 'test');
    expect(testResult.stderr).toMatch(/Tests:\s+1 passed/);
  });

  it('warns when target directory is not empty but continues', async () => {
    const projectName = 'non-empty-dir';

    // Create directory with existing file
    createTestPath(projectName);
    fs.writeFileSync(getTestPath(projectName, 'existing-file.txt'), 'existing content');

    const result = await executePassing([
      projectName,
      '--no-example',
      '--source',
      localTemplatePath,
      '--name',
      'NonEmpty',
      '--package',
      'com.test.nonempty',
    ]);

    // Should warn about non-empty directory
    expect(result.stdout).toMatch(/not empty/i);

    // Should still create the module
    expectFileExists(projectName, 'package.json');
  });
});
