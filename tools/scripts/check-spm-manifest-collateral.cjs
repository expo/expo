#!/usr/bin/env node

// Fails when the current tools/src generates a different manifest for an unchanged product from the
// baseline packages/ than from the current ones. Changes caused by tools/src itself are only reported.
// Run: node tools/scripts/check-spm-manifest-collateral.cjs --base "$(git merge-base origin/main HEAD)"
// Additional exclusions: --exclude <npm-package>/<product> (repeatable).
// Another checkout: --repo <dir> (default: the checkout holding this script).
// Artifacts contain metadata only; this gate compares manifests, not compiled binaries.
const { globSync } = require('node:fs');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isDeepStrictEqual, parseArgs } = require('node:util');
const ts = require('typescript');

const { values } = parseArgs({
  options: {
    repo: { type: 'string' },
    base: { type: 'string' },
    exclude: { type: 'string', multiple: true, default: [] },
    include: { type: 'string', multiple: true, default: [] },
    'removed-external': { type: 'string', multiple: true, default: [] },
    'only-comparable': { type: 'boolean', default: false },
    worker: { type: 'string' },
    tooling: { type: 'string' },
    packages: { type: 'string' },
    scratch: { type: 'string' },
  },
});
const repo = path.resolve(values.repo ?? path.join(__dirname, '../..'));

function write(file, content = '') {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function git(...args) {
  return execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], {
    cwd: repo,
    maxBuffer: 256 * 1024 * 1024,
  });
}

function ensureBaselineReachable(base = values.base) {
  try {
    execFileSync('git', ['-c', 'core.fsmonitor=false', 'cat-file', '-e', `${base}^{commit}`], {
      cwd: repo,
      stdio: 'ignore',
    });
  } catch {
    const error = new Error(
      `Unable to read SwiftPM manifest collateral baseline ${base}.\n` +
        'Why: the baseline commit is unavailable; shallow clones do not contain enough history.\n' +
        'How to fix: fetch the baseline history (CI: set actions/checkout fetch-depth: 0; locally: run git fetch --unshallow).'
    );
    // This expected setup failure is actionable on its own; other errors retain their stacks.
    error.stack = error.message;
    throw error;
  }
}

function configPaths(root = repo) {
  return globSync('packages/**/spm.config.json', {
    cwd: root,
    exclude: (entry) =>
      entry.split('/').some((part) => ['node_modules', '.build', 'build'].includes(part)),
  }).sort();
}

/** The npm package a third-party config is for, or undefined for a package's own config. */
function externalPackageName(relative) {
  const directory = relative.split('/external-configs/ios/')[1];
  return directory && path.dirname(directory);
}

/** Maps each `<npm-package>/<product>` id to its products[] entry. */
function inventory(configs, read, side) {
  const entries = new Map();
  const sources = new Map();
  for (const relative of configs) {
    const packageName =
      externalPackageName(relative) ??
      JSON.parse(read(path.join(path.dirname(relative), 'package.json'))).name;
    for (const product of JSON.parse(read(relative)).products) {
      const id = `${packageName}/${product.name}`;
      if (sources.has(id)) {
        throw new Error(
          `Unable to check SwiftPM manifest collateral: ${id} is declared twice in the ${side}, by ${sources.get(id)} and ${relative}.\n` +
            'Why: the gate identifies each product by <npm-package>/<product>, so one declaration would silently replace the other and go uncompared.\n' +
            'How to fix: give each product a unique name within its package, or remove the duplicate spm.config.json entry.'
        );
      }
      sources.set(id, relative);
      entries.set(id, product);
    }
  }
  return new Map([...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/**
 * Products present on both sides whose own products[] entry differs. Editing a product's config is
 * expected to change its manifest, so these are not compared; the products depending on them are.
 */
function changedProducts(before, after) {
  return [...before]
    .filter(([id, product]) => after.has(id) && !isDeepStrictEqual(product, after.get(id)))
    .map(([id]) => id)
    .sort();
}

function formatChangedProducts(changed) {
  if (changed.length === 0) return undefined;
  return `INFO: SwiftPM products with a changed spm.config.json entry (not compared; products depending on them still are): ${changed.join(', ')}`;
}

function classifyInventory(before, after, excluded = new Set()) {
  const beforeSet = new Set(before);
  const afterSet = new Set(after);
  const known = new Set([...before, ...after]);
  for (const id of excluded)
    assert.ok(known.has(id), `Exclusion does not name a real product: ${id}`);
  const removed = before.filter((id) => !excluded.has(id) && !afterSet.has(id));
  assert.equal(removed.length, 0, `Baseline SwiftPM products disappeared: ${removed.join(', ')}`);
  return {
    additions: after.filter((id) => !excluded.has(id) && !beforeSet.has(id)),
    comparable: before.filter((id) => !excluded.has(id) && afterSet.has(id)),
  };
}

/** Whether the generator's `resolvePackagePath` can find this third-party package. */
function isExternalPackageInstalled(packageName) {
  const appDir = path.join(repo, 'apps/bare-expo');
  const resolveFrom = (name, directory) =>
    require.resolve(`${name}/package.json`, { paths: [directory] });
  try {
    resolveFrom(packageName, appDir);
    return true;
  } catch {}
  try {
    resolveFrom(packageName, path.dirname(resolveFrom('react-native', appDir)));
    return true;
  } catch {
    return false;
  }
}

/**
 * Third-party packages whose baseline config is gone and that are no longer installed, for example
 * after a rename on npm. A config that disappears while its package is still installed is an error.
 */
function removedExternalPackages(baselinePaths, currentPaths) {
  const current = new Set(currentPaths);
  return baselinePaths
    .filter((relative) => !current.has(relative))
    .map(externalPackageName)
    .filter((name) => name && !isExternalPackageInstalled(name));
}

/**
 * Baseline products whose whole package is gone from the current tree. Deleting a package is
 * deliberate, so these are not compared; the products depending on them still are.
 */
function removedPackageProducts(baselinePaths, removedExternal, before, after) {
  const removedPackages = new Set(removedExternal);
  for (const relative of baselinePaths) {
    if (relative.includes('/external-configs/ios/')) continue;
    const packageJson = path.join(path.dirname(relative), 'package.json');
    if (fs.existsSync(path.join(repo, packageJson))) continue;
    removedPackages.add(JSON.parse(git('show', `${values.base}:${packageJson}`).toString()).name);
  }
  return [...before.keys()].filter(
    (id) => !after.has(id) && removedPackages.has(id.slice(0, id.lastIndexOf('/')))
  );
}

function formatRemovedPackageProducts(removed) {
  if (removed.length === 0) return undefined;
  return `INFO: SwiftPM products removed with their package (not compared): ${removed.join(', ')}`;
}

function formatInventoryAdditions(additions) {
  if (additions.length === 0) return undefined;
  return `INFO: Current-only SwiftPM products (not compared): ${additions.join(', ')}`;
}

function checkInventory() {
  const baselinePaths = git('ls-tree', '-r', '--name-only', values.base, '--', 'packages')
    .toString()
    .trim()
    .split('\n')
    .filter((file) => file.endsWith('/spm.config.json'));
  const before = inventory(
    baselinePaths,
    (file) => git('show', `${values.base}:${file}`).toString(),
    `baseline ${values.base}`
  );
  const currentPaths = configPaths();
  const after = inventory(
    currentPaths,
    (file) => fs.readFileSync(path.join(repo, file), 'utf8'),
    'current tree'
  );
  const optedIn = new Set();
  for (const relative of new Set([...baselinePaths, ...currentPaths])) {
    if (relative.includes('/external-configs/ios/')) continue;
    const packageRoot = path.join(repo, path.dirname(relative));
    if (fs.existsSync(path.join(packageRoot, 'Package.swift'))) {
      optedIn.add(JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')).name);
    }
  }
  console.log(
    `INFO: Skipped ${optedIn.size} opted-in SwiftPM packages (not compared): ${[...optedIn].sort().join(', ') || '(none)'}`
  );
  const ids = { before: [...before.keys()], after: [...after.keys()] };
  // Use the current tree's opt-ins for both snapshots, including removed/renamed products.
  const excluded = new Set([
    ...values.exclude,
    ...[...ids.before, ...ids.after].filter((id) => optedIn.has(id.slice(0, id.lastIndexOf('/')))),
  ]);
  const changed = changedProducts(before, after).filter((id) => !excluded.has(id));
  const changedMessage = formatChangedProducts(changed);
  if (changedMessage) console.log(changedMessage);
  const removedExternal = removedExternalPackages(baselinePaths, currentPaths);
  const removed = removedPackageProducts(baselinePaths, removedExternal, before, after);
  const removedMessage = formatRemovedPackageProducts(removed);
  if (removedMessage) console.log(removedMessage);
  const comparison = classifyInventory(
    ids.before,
    ids.after,
    new Set([...excluded, ...changed, ...removed])
  );
  const additionMessage = formatInventoryAdditions(comparison.additions);
  if (additionMessage) console.log(additionMessage);
  return { comparable: comparison.comparable, removedExternal };
}

function compile(source, destination) {
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const input = path.join(source, entry.name);
    const output = path.join(destination, entry.name);
    if (entry.isDirectory()) compile(input, output);
    else if (
      entry.name.endsWith('.ts') &&
      !entry.name.endsWith('.d.ts') &&
      !entry.name.endsWith('.test.ts')
    ) {
      write(
        output.replace(/\.ts$/, '.js'),
        ts.transpileModule(fs.readFileSync(input, 'utf8'), {
          compilerOptions: {
            target: ts.ScriptTarget.ES2023,
            module: ts.ModuleKind.CommonJS,
            esModuleInterop: true,
          },
          fileName: input,
        }).outputText
      );
    } else if (entry.name.endsWith('.json')) write(output, fs.readFileSync(input));
  }
}

async function generate() {
  const scratch = values.scratch;
  const fixtureRoot = path.join(scratch, values.packages, 'repo');
  process.env.EXPO_ROOT_DIR = fixtureRoot;
  const build = path.join(scratch, values.tooling, 'build');
  const { SPMPackage } = require(path.join(build, 'prebuilds/SPMPackage.js'));
  const { Frameworks } = require(path.join(build, 'prebuilds/Frameworks.js'));
  const { resolvePackagePath } = require(path.join(build, 'prebuilds/resolvePackage.js'));
  // A removed third-party package is not installed, so its baseline config cannot be resolved.
  const removedExternal = new Set(values['removed-external']);
  const configs = configPaths(fixtureRoot).filter(
    (relative) => !removedExternal.has(externalPackageName(relative))
  );
  assert.ok(configs.length > 0, 'Must discover real configs');
  const packages = configs.map((relative) => {
    const config = JSON.parse(fs.readFileSync(path.join(fixtureRoot, relative), 'utf8'));
    const externalName = externalPackageName(relative);
    const external = externalName !== undefined;
    const packageName =
      externalName ??
      JSON.parse(
        fs.readFileSync(path.join(fixtureRoot, path.dirname(relative), 'package.json'), 'utf8')
      ).name;
    const packagePath = external
      ? resolvePackagePath(packageName)
      : path.join(fixtureRoot, path.dirname(relative));
    return {
      path: packagePath,
      buildPath: path.join(fixtureRoot, 'packages/precompile/.build', packageName),
      packageName,
      packageVersion: JSON.parse(fs.readFileSync(path.join(packagePath, 'package.json'), 'utf8'))
        .version,
      getSwiftPMConfiguration: () => structuredClone(config),
      relative,
      config,
      external,
    };
  });
  const excluded = new Set(values.exclude);
  const included = new Set(values.include);
  const selected = [];
  for (const pkg of packages) {
    for (const product of pkg.config.products) {
      const id = `${pkg.packageName}/${product.name}`;
      if (excluded.has(id)) {
        continue;
      }
      if (values['only-comparable'] && !included.has(id)) {
        continue;
      }
      selected.push({ pkg, product, id });
    }
  }
  assert.ok(selected.length > 0, 'Must compare at least one product');

  for (const pkg of packages) {
    for (const product of pkg.config.products) {
      for (const flavor of ['Debug', 'Release']) {
        const framework = Frameworks.getFrameworkPath(pkg.buildPath, product.name, flavor);
        write(path.join(framework, 'ios-arm64', `${product.name}.framework/Headers/Fixture.h`));
      }
    }
  }
  const cachePath = path.join(scratch, 'artifact-cache');
  for (const flavor of ['debug', 'release']) {
    write(
      path.join(
        cachePath,
        'react/0.88.0',
        flavor,
        'ReactNativeHeaders.xcframework/ios-arm64/Headers/module.modulemap'
      ),
      'module ReactFixture {}'
    );
  }
  const snapshots = {};
  for (const { pkg, product, id } of selected) {
    for (const flavor of ['Debug', 'Release']) {
      const artifactPaths = {
        cachePath,
        reactNativeVersion: '0.88.0',
        hermesVersion: '1.0.0',
        react: path.join(cachePath, 'react/0.88.0', flavor.toLowerCase()),
        hermes: path.join(cachePath, 'hermes/1.0.0', flavor.toLowerCase()),
        reactNativeDependencies: path.join(
          cachePath,
          'react-native-dependencies/0.88.0',
          flavor.toLowerCase()
        ),
      };
      const output = path.join(pkg.buildPath, 'generated', product.name, 'Package.swift');
      assert.ok(!fs.existsSync(output), `${id}/${flavor} output must start absent`);
      await SPMPackage.writePackageSwiftAsync(
        pkg,
        structuredClone(product),
        flavor,
        output,
        path.dirname(output),
        artifactPaths
      );
      assert.ok(fs.existsSync(output), `${id}/${flavor} did not write Package.swift`);
      const content = fs.readFileSync(output, 'utf8');
      assert.ok(content.trim().length > 0, `${id}/${flavor} wrote an empty Package.swift`);
      assert.ok(
        !content.includes('<EXPO_ROOT_DIR>'),
        `${id}/${flavor} contains reserved normalization marker <EXPO_ROOT_DIR>`
      );
      snapshots[`${id}/${flavor}`] = content.split(fixtureRoot).join('<EXPO_ROOT_DIR>');
      fs.rmSync(output);
    }
  }
  write(path.join(scratch, `${values.worker}.json`), JSON.stringify(snapshots));
  console.log(
    `Generated ${Object.keys(snapshots).length} manifests for ${selected.length} products (${packages.length} configs; ${excluded.size} explicit exclusions).`
  );
}

function copyCurrentPackageInputs(destination) {
  const files = git(
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    '--',
    'packages'
  )
    .toString()
    .split('\0')
    .filter(Boolean);
  for (const relative of files) {
    const source = path.join(repo, relative);
    let stat;
    try {
      stat = fs.lstatSync(source);
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    const output = path.join(destination, relative);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    if (stat.isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(source), output);
    else if (stat.isFile()) fs.copyFileSync(source, output);
  }
}

function prepareFixture(scratch, label) {
  const fixtureRoot = path.join(scratch, label, 'repo');
  fs.mkdirSync(path.join(fixtureRoot, 'packages/precompile'), { recursive: true });
  for (const entry of fs.readdirSync(repo)) {
    if (entry !== 'packages' && entry !== '.git')
      fs.symlinkSync(path.join(repo, entry), path.join(fixtureRoot, entry));
  }
  if (label === 'before') {
    execFileSync('tar', ['-xf', '-', '-C', fixtureRoot], {
      input: git('archive', values.base, 'packages'),
    });
  } else {
    copyCurrentPackageInputs(fixtureRoot);
  }
  fs.mkdirSync(path.join(fixtureRoot, 'packages/precompile'), { recursive: true });
}

async function main() {
  if (!values.base) {
    const error = new Error(
      'Unable to check SwiftPM manifest collateral: --base is required.\n' +
        'Why: comparing manifests requires an explicit baseline commit.\n' +
        'How to fix: run node tools/scripts/check-spm-manifest-collateral.cjs --base "$(git merge-base origin/main HEAD)".'
    );
    error.stack = error.message;
    throw error;
  }
  if (values.worker) return generate();
  ensureBaselineReachable();
  const { comparable, removedExternal } = checkInventory();
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'spm-manifest-collateral-'));
  try {
    prepareFixture(scratch, 'before');
    prepareFixture(scratch, 'after');
    const toolingChanged =
      git('diff', '--name-only', values.base, '--', 'tools/src').length > 0 ||
      git('ls-files', '--others', '--exclude-standard', '--', 'tools/src').length > 0;
    const baselineSource = path.join(scratch, 'base-source');
    if (toolingChanged) {
      fs.mkdirSync(baselineSource);
      execFileSync('tar', ['-xf', '-', '-C', baselineSource], {
        input: git('archive', values.base, 'tools/src'),
      });
    }
    for (const [label, source] of [
      ...(toolingChanged ? [['before', path.join(baselineSource, 'tools/src')]] : []),
      ['after', path.join(repo, 'tools/src')],
    ]) {
      const destination = path.join(scratch, label);
      compile(source, path.join(destination, 'build'));
      fs.symlinkSync(path.join(repo, 'tools/node_modules'), path.join(destination, 'node_modules'));
    }

    function runWorker(label, tooling, packages) {
      const args = [
        __filename,
        '--worker',
        label,
        '--tooling',
        tooling,
        '--packages',
        packages,
        '--scratch',
        scratch,
        '--base',
        values.base,
        '--repo',
        repo,
      ];
      args.push('--only-comparable');
      for (const id of values.exclude) args.push('--exclude', id);
      for (const id of comparable) args.push('--include', id);
      for (const name of removedExternal) args.push('--removed-external', name);
      try {
        const output = execFileSync(process.execPath, args, {
          cwd: repo,
          encoding: 'utf8',
          stdio: ['pipe', 'pipe', 'pipe'],
          maxBuffer: 16 * 1024 * 1024,
        });
        return { status: 0, stdout: output, stderr: '' };
      } catch (error) {
        return { status: error.status, stdout: error.stdout ?? '', stderr: error.stderr ?? '' };
      }
    }

    function requireWorkerSuccess(label, result, why, how) {
      if (result.status !== 0) {
        process.stderr.write(result.stdout);
        process.stderr.write(result.stderr);
        const error = new Error(
          `Unable to check SwiftPM manifest collateral: the ${label} generator failed (exit ${result.status}).\nWhy: ${why}\nHow to fix: ${how}`
        );
        error.stack = error.message;
        throw error;
      }
      console.log(`${label}: ${result.stdout.trim().split('\n').at(-1)}`);
    }

    function compareSnapshots() {
      const before = JSON.parse(fs.readFileSync(path.join(scratch, 'before.json'), 'utf8'));
      const after = JSON.parse(fs.readFileSync(path.join(scratch, 'after.json'), 'utf8'));
      assert.deepEqual(Object.keys(after), Object.keys(before), 'Product/flavor coverage changed');
      const changed = Object.keys(before).filter((id) => before[id] !== after[id]);
      for (const id of changed) {
        const [a, b] = [before[id].split('\n'), after[id].split('\n')];
        const line = a.findIndex((text, index) => text !== b[index]);
        console.error(`DIFF: ${id}\n  line ${line + 1}\n  - ${a[line]}\n  + ${b[line]}`);
      }
      assert.equal(changed.length, 0, 'Collateral manifest changes');
      console.log(
        `PASS: ${Object.keys(before).length} byte-identical manifests across ${Object.keys(before).length / 2} products (Debug + Release), baseline ${values.base} packages, current tooling.`
      );
    }

    function reportToolingChanges() {
      const result = runWorker('report', 'before', 'after');
      if (result.status !== 0) {
        console.log(
          `INFO: Tooling report skipped: the baseline tooling failed on the current packages (exit ${result.status}): ${(result.stderr || result.stdout).trim().split('\n')[0]}`
        );
        return;
      }
      const before = JSON.parse(fs.readFileSync(path.join(scratch, 'report.json'), 'utf8'));
      const after = JSON.parse(fs.readFileSync(path.join(scratch, 'after.json'), 'utf8'));
      const changed = Object.keys(after).filter((id) => before[id] !== after[id]);
      for (const id of changed) console.log(`INFO: Tooling report: ${id} changed`);
      const summary = `the tools/src changes since ${values.base} alter ${changed.length} of ${Object.keys(after).length} compared manifests`;
      console.log(`INFO: Tooling report: ${summary}. The report never fails this check.`);
      if (process.env.GITHUB_STEP_SUMMARY && changed.length > 0) {
        fs.appendFileSync(
          process.env.GITHUB_STEP_SUMMARY,
          `\n### SwiftPM manifests changed by tooling\n\nInformational: ${summary}.\n\n${changed.map((id) => `- \`${id}\``).join('\n')}\n`
        );
      }
    }

    requireWorkerSuccess(
      'after',
      runWorker('after', 'after', 'after'),
      'the current tools/src failed on the current spm.config.json files.',
      'fix the error in the generator output above, then run this check again.'
    );
    if (toolingChanged) reportToolingChanges();
    let before = runWorker('before', 'after', 'before');
    let beforeLabel = 'before';
    if (before.status !== 0 && toolingChanged) {
      // Any tools/src edit sets toolingChanged, so only skip when the baseline's own generator
      // still handles the baseline packages; otherwise the baseline itself is broken.
      const baseline = runWorker('baseline', 'before', 'before');
      if (baseline.status === 0) {
        process.stderr.write(before.stdout);
        process.stderr.write(before.stderr);
        const skip = `SKIP: The package check did not run: the current tooling failed on the baseline ${values.base} packages (exit ${before.status}).`;
        console.log(
          `${skip}\n` +
            'Why: tools/src changed together with the spm.config.json format, so the baseline configs are no longer valid generator input.\n' +
            'How to fix: nothing, if that format change is intended. Otherwise, fix the generator error printed above.'
        );
        if (process.env.GITHUB_STEP_SUMMARY) {
          fs.appendFileSync(
            process.env.GITHUB_STEP_SUMMARY,
            `\n### SwiftPM manifest collateral check skipped\n\n${skip}\n\nGenerator error: ${(before.stderr || before.stdout).trim().split('\n')[0]}\n`
          );
        }
        return;
      }
      process.stderr.write(before.stdout);
      process.stderr.write(before.stderr);
      before = baseline;
      beforeLabel = 'baseline';
    }
    requireWorkerSuccess(
      beforeLabel,
      before,
      `the baseline ${values.base} packages fail with the baseline's own generator, so the baseline packages are most likely broken.`,
      'read the generator output above; if the baseline packages are broken, land their fix on the base branch first.'
    );
    compareSnapshots();
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

module.exports = {
  changedProducts,
  classifyInventory,
  ensureBaselineReachable,
  formatChangedProducts,
  formatInventoryAdditions,
};

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
