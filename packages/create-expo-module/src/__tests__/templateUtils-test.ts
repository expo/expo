import ejs from 'ejs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  buildAugmentedData,
  copyPnpmWorkspaceFiles,
  copyTemplateFiles,
  getGeneratedWebStubSentinel,
  getTemplateDistTag,
  getTemplateVersion,
  normalizeNpmPackResult,
  updateWebStub,
} from '../templateUtils';
import type { SubstitutionData } from '../types';

const MODULES_API_V1 = { apple: 'v1', android: 'v1' } as const;

const mockData: SubstitutionData = {
  project: {
    slug: 'my-module',
    name: 'MyModule',
    version: '0.1.0',
    description: 'Test',
    package: 'expo.modules.mymodule',
    moduleName: 'MyModuleModule',
    viewName: 'MyModuleView',
    swiftUIViewName: 'MyModuleSwiftUIView',
    swiftUIModifierName: 'MyModuleSwiftUIModifier',
    composeViewName: 'MyModuleComposeView',
    composeModifierName: 'MyModuleComposeModifier',
    sharedObjectName: 'MyModuleModuleSharedObject',
    platforms: ['apple', 'web'],
    features: [],
  },
  author: 'Test',
  license: 'MIT',
  repo: 'https://github.com/test/test',
  type: 'standalone',
};

async function writeMinimalWebTemplate(templateDir: string) {
  await fs.promises.mkdir(path.join(templateDir, 'src'), { recursive: true });
  await fs.promises.mkdir(path.join(templateDir, 'snippets'), { recursive: true });
  await fs.promises.writeFile(
    path.join(templateDir, 'src', '{%- project.moduleName %}.web.ts'),
    'export default class <%- project.moduleName %> {}\n'
  );
}

describe(normalizeNpmPackResult, () => {
  const packageInfo = { name: 'create-expo-module-template', filename: 'template.tgz' };

  it('supports the npm 11 and earlier array format', () => {
    expect(normalizeNpmPackResult([packageInfo])).toEqual([packageInfo]);
  });

  it('supports the npm 12 package-keyed object format', () => {
    expect(normalizeNpmPackResult({ 'create-expo-module-template': packageInfo })).toEqual([
      packageInfo,
    ]);
  });

  it('rejects non-container values', () => {
    expect(normalizeNpmPackResult(null)).toBeNull();
    expect(normalizeNpmPackResult('template.tgz')).toBeNull();
  });
});

describe('getTemplateDistTag', () => {
  it('maps an SDK-aligned version to its `sdk-<major>` tag', () => {
    expect(getTemplateDistTag('56.0.3')).toBe('sdk-56');
    expect(getTemplateDistTag('57.0.0')).toBe('sdk-57');
    expect(getTemplateDistTag('60.1.2')).toBe('sdk-60');
  });

  it('falls back to `latest` for versions from the old, non-SDK-aligned scheme', () => {
    expect(getTemplateDistTag('2.1.7')).toBe('latest');
    expect(getTemplateDistTag('1.0.15')).toBe('latest');
    expect(getTemplateDistTag('0.5.0')).toBe('latest');
  });

  it('falls back to `latest` for missing or unparsable versions', () => {
    expect(getTemplateDistTag(undefined)).toBe('latest');
    expect(getTemplateDistTag('')).toBe('latest');
    expect(getTemplateDistTag('not-a-version')).toBe('latest');
  });
});

describe(getTemplateVersion, () => {
  const cliTag = getTemplateDistTag(require('../../package.json').version);

  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['a local module in a supported SDK', true, 56, 'sdk-56'],
    ['a local module in an unsupported SDK', true, 55, cliTag],
    ['a local module in an unknown SDK', true, null, 'latest'],
    ['a standalone module', false, null, cliTag],
  ])('selects the template for %s', (_label, isLocal, sdkVersion, expected) => {
    expect(getTemplateVersion(isLocal, sdkVersion)).toBe(expected);
  });
});

describe('updateWebStub', () => {
  let tmpDir: string;
  let templateDir: string;
  let targetDir: string;

  beforeEach(async () => {
    tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'template-utils-'));
    templateDir = path.join(tmpDir, 'template');
    targetDir = path.join(tmpDir, 'target');
    await writeMinimalWebTemplate(templateDir);
    await fs.promises.mkdir(path.join(targetDir, 'src'), { recursive: true });
  });

  afterEach(async () => {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  });

  const renderData = () =>
    buildAugmentedData(path.join(templateDir, 'snippets'), mockData, MODULES_API_V1);

  it('refuses to overwrite a custom web implementation', async () => {
    const webFile = path.join(targetDir, 'src', 'MyModuleModule.web.ts');
    await fs.promises.writeFile(webFile, 'export default class CustomWebModule {}\n');

    await expect(updateWebStub(templateDir, targetDir, await renderData())).rejects.toThrow(
      'does not look like the generated web stub'
    );
  });

  it('overwrites the generated web stub', async () => {
    const webFile = path.join(targetDir, 'src', 'MyModuleModule.web.ts');
    await fs.promises.writeFile(
      webFile,
      `// ${getGeneratedWebStubSentinel(mockData.project.moduleName)}.\n`
    );

    await updateWebStub(templateDir, targetDir, await renderData());

    await expect(fs.promises.readFile(webFile, 'utf8')).resolves.toBe(
      'export default class MyModuleModule {}\n'
    );
  });
});

const SNIPPETS_DIR = path.resolve(__dirname, '../../../expo-module-template/snippets');

describe(copyTemplateFiles, () => {
  let projectDir: string;

  beforeEach(() => {
    projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-module-ignore-'));
  });

  afterEach(() => {
    fs.rmSync(projectDir, { recursive: true, force: true });
  });

  it('ignores local module build output without ignoring native source files', async () => {
    execFileSync('git', ['init', '--quiet'], { cwd: projectDir });
    fs.writeFileSync(path.join(projectDir, '.gitignore'), '/android\n/ios\n');
    const templateDir = path.join(projectDir, 'template');
    fs.mkdirSync(templateDir);
    fs.copyFileSync(
      path.join(SNIPPETS_DIR, '..', '$.gitignore'),
      path.join(templateDir, '$.gitignore')
    );
    const data = await buildAugmentedData(SNIPPETS_DIR, {
      project: { ...mockData.project, platforms: ['android'] },
      type: 'local',
    });
    await copyTemplateFiles(templateDir, path.join(projectDir, 'modules/my-module'), data, {
      platforms: ['android'],
      moduleType: 'local',
    });

    const ignoredFiles = [
      'modules/my-module/android/build/generated/Example.class',
      'modules/my-module/android/.gradle/buildOutputCleanup/cache.properties',
    ];
    const sourceFile = 'modules/my-module/android/src/main/java/Example.kt';
    for (const file of [...ignoredFiles, sourceFile]) {
      const filePath = path.join(projectDir, file);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, '');
    }
    const ignored = execFileSync('git', ['-c', 'core.excludesFile=', 'check-ignore', '--stdin'], {
      cwd: projectDir,
      input: [...ignoredFiles, sourceFile].join('\n') + '\n',
      encoding: 'utf8',
    });
    expect(ignored.trim().split('\n')).toEqual(ignoredFiles);
  });
});

async function renderTemplateFile(relativePath: string, data: object): Promise<string> {
  const template = await fs.promises.readFile(path.join(SNIPPETS_DIR, '..', relativePath), 'utf8');
  return ejs.render(template, data);
}

describe('podspec module metadata', () => {
  it.each(['standalone', 'remote'])(
    'uses package metadata for the %s module type',
    async (type) => {
      const data = await buildAugmentedData(SNIPPETS_DIR, mockData, MODULES_API_V1);
      const podspec = await renderTemplateFile('ios/{%- project.name %}.podspec', {
        ...data,
        type,
      });
      expect(podspec).toContain("require 'json'");
      expect(podspec).toContain("s.version        = package['version']");
      expect(podspec).toContain("s.source         = { git: 'https://github.com/test/test' }");
    }
  );

  it('renders local metadata without a repository or package.json', async () => {
    const data = await buildAugmentedData(SNIPPETS_DIR, mockData, MODULES_API_V1);
    const podspec = await renderTemplateFile('ios/{%- project.name %}.podspec', {
      ...data,
      type: 'local',
    });
    expect(podspec).not.toContain("require 'json'");
    expect(podspec).toContain("s.source         = { git: '' }");
  });
});

// The Expo SwiftPM plugin builds the module from source, and declares @expo/ui for it only
// when this config lists it.
describe('spm.config.json', () => {
  it.each([
    [[], undefined],
    [['SwiftUIView'], ['@expo/ui/ExpoUI']],
  ] as const)('renders the source-only product for features %j', async (features, expoUI) => {
    const data = await buildAugmentedData(
      SNIPPETS_DIR,
      { ...mockData, project: { ...mockData.project, features: [...features] } },
      MODULES_API_V1
    );
    const config = JSON.parse(await renderTemplateFile('$spm.config.json', data));
    expect(config).toEqual({
      products: [
        {
          name: 'MyModule',
          podName: 'MyModule',
          sourceOnly: true,
          platforms: ['iOS("16.4")'],
          ...(expoUI != null ? { externalDependencies: expoUI } : {}),
          targets: [{ type: 'swift', name: 'MyModule', path: 'ios' }],
        },
      ],
    });
  });

  it.each([
    ['is written with the podspec when adding Apple support to a module', ['apple'], true, true],
    [
      'is not written, like the podspec, when creating a module for Android only',
      ['android'],
      false,
      false,
    ],
  ] as const)('%s', async (_, platforms, platformsOnly, written) => {
    const data = await buildAugmentedData(
      SNIPPETS_DIR,
      {
        ...mockData,
        project: { ...mockData.project, platforms: [...platforms], features: ['SwiftUIView'] },
      },
      MODULES_API_V1
    );
    const files = new Map<string, string>();

    await copyTemplateFiles(
      path.dirname(SNIPPETS_DIR),
      '/module',
      data,
      { platforms: [...platforms], platformsOnly, moduleType: 'standalone' },
      async (filePath, contents) => {
        files.set(path.relative('/module', filePath), contents);
      }
    );

    expect(files.has(path.join('ios', 'MyModule.podspec'))).toBe(written);
    expect(files.has('spm.config.json')).toBe(written);
    if (written) {
      expect(JSON.parse(files.get('spm.config.json')!).products[0].externalDependencies).toEqual([
        '@expo/ui/ExpoUI',
      ]);
    }
  });

  it('keeps the spm.config.json of a module that already has one, when adding Apple support', async () => {
    const moduleRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'spm-config-'));
    fs.writeFileSync(path.join(moduleRoot, 'spm.config.json'), '{ "products": [] }\n');
    const data = await buildAugmentedData(
      SNIPPETS_DIR,
      { ...mockData, project: { ...mockData.project, platforms: ['apple'] } },
      MODULES_API_V1
    );
    const files = new Map<string, string>();

    try {
      await copyTemplateFiles(
        path.dirname(SNIPPETS_DIR),
        moduleRoot,
        data,
        { platforms: ['apple'], platformsOnly: true, moduleType: 'standalone' },
        async (filePath, contents) => {
          files.set(path.relative(moduleRoot, filePath), contents);
        }
      );
    } finally {
      await fs.promises.rm(moduleRoot, { recursive: true, force: true });
    }

    expect(files.has(path.join('ios', 'MyModule.podspec'))).toBe(true);
    expect(files.has('spm.config.json')).toBe(false);
  });
});

describe('Android module metadata', () => {
  it.each([
    ['standalone', '1.2.3'],
    ['remote', '1.2.3'],
    ['local', '0.1.0'],
  ])('uses the correct version for the %s module type', async (type, version) => {
    const data = await buildAugmentedData(
      SNIPPETS_DIR,
      { ...mockData, project: { ...mockData.project, version: '1.2.3' } },
      MODULES_API_V1
    );
    const gradle = await renderTemplateFile('android/build.gradle', { ...data, type });
    expect(gradle).toContain(`version = '${version}'`);
    expect(gradle).toContain(`versionName "${version}"`);
  });
});

describe(copyPnpmWorkspaceFiles, () => {
  let root: string;
  let templatePath: string;
  let targetPath: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'create-expo-module-template-'));
    templatePath = path.join(root, 'template');
    targetPath = path.join(root, 'my-module');
    fs.mkdirSync(templatePath);
    fs.mkdirSync(path.join(targetPath, 'example'), { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('skips the files that the template does not have', async () => {
    await copyPnpmWorkspaceFiles(templatePath, targetPath);
    expect(fs.readdirSync(targetPath)).toEqual(['example']);
  });

  it('copies missing files and keeps existing ones, so that a rerun keeps the pnpm settings', async () => {
    fs.mkdirSync(path.join(templatePath, 'snippets/pnpm'), { recursive: true });
    fs.writeFileSync(
      path.join(templatePath, 'snippets/pnpm/pnpm-workspace.yaml'),
      'allowBuilds: {}\n'
    );
    fs.writeFileSync(
      path.join(templatePath, 'snippets/pnpm/example-pnpm-workspace.yaml'),
      '# example\n'
    );
    fs.writeFileSync(
      path.join(targetPath, 'pnpm-workspace.yaml'),
      'allowBuilds:\n  esbuild: true\n'
    );
    await copyPnpmWorkspaceFiles(templatePath, targetPath);
    expect(fs.readFileSync(path.join(targetPath, 'pnpm-workspace.yaml'), 'utf8')).toBe(
      'allowBuilds:\n  esbuild: true\n'
    );
    expect(fs.readFileSync(path.join(targetPath, 'example/pnpm-workspace.yaml'), 'utf8')).toBe(
      '# example\n'
    );
  });
});
