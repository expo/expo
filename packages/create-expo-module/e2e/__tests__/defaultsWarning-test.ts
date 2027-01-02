import fs from 'fs';

import {
  createLocalTemplateAsync,
  ensureFolderExists,
  executePassing,
  getTemporaryPath,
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

describe('non-interactive defaults warning', () => {
  it('warns about defaulted fields when none are explicitly provided', async () => {
    const projectName = 'defaults-warning-module';

    const result = await executePassing([
      projectName,
      '--no-example',
      '--source',
      localTemplatePath,
    ]);

    // Warning should appear on stderr
    expect(result.stderr).toMatch(/The following fields were not explicitly provided/);
    // All non-explicitly-provided fields are listed — hardcoded defaults and auto-derived values
    expect(result.stderr).toMatch(/\bname\b/);
    expect(result.stderr).toMatch(/\bpackage\b/);
    expect(result.stderr).toMatch(/\bdescription\b/);
    expect(result.stderr).toMatch(/\blicense\b/);
    expect(result.stderr).toMatch(/\bversion\b/);
    expect(result.stderr).toMatch(/\bauthorName\b/);
    expect(result.stderr).toMatch(/\bauthorEmail\b/);
    expect(result.stderr).toMatch(/\bauthorUrl\b/);
    expect(result.stderr).toMatch(/\brepo\b/);
  });

  it('omits fields from the warning when they are explicitly provided', async () => {
    const projectName = 'partial-defaults-warning';

    const result = await executePassing([
      projectName,
      '--no-example',
      '--name',
      'PartialDefaults',
      '--description',
      'Provided description',
      '--package',
      'com.test.partial',
      '--author-name',
      'Test Author',
      '--author-email',
      'test@example.com',
      '--author-url',
      'https://github.com/test',
      '--repo',
      'https://github.com/test/partial',
      '--license',
      'Apache-2.0',
      '--module-version',
      '1.0.0',
      '--source',
      localTemplatePath,
    ]);

    // All fields were explicitly provided — no warning
    expect(result.stderr).not.toMatch(/The following fields were not explicitly provided/);
  });

  it('respects --license and --module-version in the generated package.json', async () => {
    const projectName = 'custom-license-version';

    await executePassing([
      projectName,
      '--no-example',
      '--name',
      'CustomLicenseVersion',
      '--package',
      'com.test.custom',
      '--license',
      'Apache-2.0',
      '--module-version',
      '2.0.0',
      '--source',
      localTemplatePath,
    ]);

    const packageJson = readJson(projectName, 'package.json');
    expect(packageJson.license).toBe('Apache-2.0');
    expect(packageJson.version).toBe('2.0.0');
  });
});
