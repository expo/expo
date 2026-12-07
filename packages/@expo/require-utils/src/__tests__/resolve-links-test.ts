import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { linkNodeModulesAsync } from '../../../cli/e2e/utils/path';
import { resolveFrom } from '../resolve';

// Real links; the shared jest.setup.ts mocks fs and os.
jest.unmock('fs');
jest.unmock('fs/promises');
jest.unmock('node:fs/promises');
jest.unmock('node:fs');
jest.unmock('os');
jest.unmock('node:os');

const tempDir = process.env.EXPO_E2E_TEMP_DIR
  ? path.resolve(process.env.EXPO_E2E_TEMP_DIR)
  : os.tmpdir();

let root: string;

beforeEach(() => {
  fs.mkdirSync(tempDir, { recursive: true });
  root = fs.realpathSync(fs.mkdtempSync(path.join(tempDir, 'resolve-links-')));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

it('resolves a package file through a linked node_modules folder and a linked package', () => {
  const pkg = path.join(root, 'packages/pkg');
  fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ name: 'pkg', main: 'index' }));
  fs.writeFileSync(path.join(pkg, 'index.js'), '');
  fs.writeFileSync(path.join(pkg, 'app.plugin.js'), '');

  const donorModules = path.join(root, 'donor/node_modules');
  fs.mkdirSync(donorModules, { recursive: true });
  fs.symlinkSync(pkg, path.join(donorModules, 'pkg'), 'junction');

  const project = path.join(root, 'project');
  fs.mkdirSync(project);
  fs.symlinkSync(donorModules, path.join(project, 'node_modules'), 'junction');

  expect(resolveFrom(project, 'pkg/app.plugin', { extensions: ['.js'] })).toBe(
    path.join(project, 'node_modules/pkg/app.plugin.js')
  );
});

// TEMPORARY DIAGNOSTIC: the layout of the CLI e2e tests that fail on Windows. Remove with the fix.
it('resolves the expo-router config plugin like the CLI e2e fixture', async () => {
  const repoRoot = path.join(__dirname, '../../../../..');
  const donorModules = path.join(repoRoot, 'apps/router-e2e/node_modules');
  const project = path.join(root, 'project');
  fs.cpSync(path.join(repoRoot, 'packages/@expo/cli/e2e/fixtures/with-server-artifacts'), project, {
    recursive: true,
  });
  await linkNodeModulesAsync(donorModules, project);

  const describePath = (target: string) => {
    const steps: string[] = [];
    const { root: fsRoot } = path.parse(target);
    let current = fsRoot;
    for (const segment of target.slice(fsRoot.length).split(path.sep)) {
      current = path.join(current, segment);
      try {
        const stat = fs.lstatSync(current);
        const type = stat.isSymbolicLink()
          ? `link -> ${fs.readlinkSync(current)}`
          : stat.isDirectory()
            ? 'dir'
            : stat.isFile()
              ? 'file'
              : 'other';
        if (type !== 'dir') steps.push(`${current}: ${type}`);
      } catch (error: any) {
        steps.push(`${current}: ${error.code}`);
        break;
      }
    }
    return steps;
  };
  const attempt = (fn: () => unknown) => {
    try {
      return fn();
    } catch (error: any) {
      return `${error.code}: ${error.message}`;
    }
  };

  const viaProject = path.join(project, 'node_modules/expo-router/app.plugin.js');
  const viaDonor = path.join(donorModules, 'expo-router/app.plugin.js');
  const extensions = ['.js', '.cjs', '.mjs', '.ts', '.cts', '.mts'];
  const report = {
    project,
    donorModules,
    viaProject: describePath(viaProject),
    viaDonor: describePath(viaDonor),
    existsDirViaProject: fs.existsSync(path.dirname(viaProject)),
    realpathViaProject: attempt(() => fs.realpathSync(viaProject)),
    realpathNativeViaProject: attempt(() => fs.realpathSync.native(viaProject)),
    readViaProject: attempt(() => fs.readFileSync(viaProject).length),
    readViaDonor: attempt(() => fs.readFileSync(viaDonor).length),
    resolvePluginFromProject: resolveFrom(project, 'expo-router/app.plugin', { extensions }),
    resolvePluginFromDonor: resolveFrom(path.dirname(donorModules), 'expo-router/app.plugin', {
      extensions,
    }),
    resolveMainFromProject: resolveFrom(project, 'expo-router', { extensions: [] }),
  };
  process.stdout.write(`DIAGNOSTIC ${JSON.stringify(report, null, 2)}\n`);

  expect(report.resolvePluginFromProject).toBe(viaProject);
});
