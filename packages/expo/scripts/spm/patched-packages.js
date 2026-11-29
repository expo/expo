'use strict';

/**
 * Local copies of the SwiftPM packages whose upstream Package.swift an Expo module's
 * spm.config.json patches (`manifestPatches`). The app's root manifest depends on each copy by
 * path; a path package with the same identity as a remote one replaces it, so the module's own
 * Package.swift keeps its remote URL. The copies are made during the sync because Xcode resolves
 * packages before any build phase runs.
 */

const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const { pluginError, rerunSpmUpdate } = require('./diagnostics');

const STAMP_FILE = '.expo-patched';

/** The package's identity, as SwiftPM derives it: the last URL path component, without `.git`. */
function repoName(url) {
  return url
    .replace(/\/+$/, '')
    .split(/[/:]/)
    .pop()
    .replace(/\.git$/, '');
}

function gitClone(url, version, destination) {
  execFileSync(
    'git',
    [
      'clone',
      '--depth',
      '1',
      '--branch',
      version,
      '--recurse-submodules',
      '--shallow-submodules',
      url,
      destination,
    ],
    // A credential prompt would hang the sync; failing gives the developer an error to act on.
    { stdio: 'pipe', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }
  );
}

function patchManifest(content, { packageName, name, pkg }) {
  for (const { find, replace } of pkg.manifestPatches) {
    if (!content.includes(find)) {
      throw pluginError({
        what: `Could not patch the Package.swift of ${name} ${pkg.version.exact}: it does not contain ${JSON.stringify(find)}.`,
        why: `The "manifestPatches" in the spm.config.json of ${packageName} do not match that version of ${name}.`,
        how: `Report it to the maintainers of ${packageName}, with the version of ${packageName} your app uses.`,
      });
    }
    content = content.replace(find, replace);
  }
  return content;
}

/**
 * Makes the patched copy at `target`, or keeps the one there when it was made from the same
 * URL, version and patches. A failed attempt leaves nothing at `target`.
 */
function ensurePatchedCopy(target, { packageName, name, pkg }, clone) {
  const stamp = crypto
    .createHash('sha256')
    .update(JSON.stringify([pkg.url, pkg.version.exact, pkg.manifestPatches]))
    .digest('hex');
  const stampPath = path.join(target, STAMP_FILE);
  if (fs.existsSync(stampPath) && fs.readFileSync(stampPath, 'utf8') === stamp) return;

  fs.mkdirSync(path.dirname(target), { recursive: true });
  const staging = fs.mkdtempSync(`${target}.tmp-`);
  try {
    try {
      clone(pkg.url, pkg.version.exact, staging);
    } catch (error) {
      const detail = error.stderr?.toString().trim() || error.message;
      throw pluginError(
        {
          what: `Could not clone ${name} ${pkg.version.exact} from ${pkg.url}, which ${packageName} builds with a patched Package.swift: ${detail}`,
          why: 'git may be missing, the network may be down, or the version tag may not exist.',
          how: `Check that \`git clone --branch ${pkg.version.exact} ${pkg.url}\` works on this machine. ${rerunSpmUpdate()}`,
        },
        { cause: error }
      );
    }
    const manifestPath = path.join(staging, 'Package.swift');
    fs.writeFileSync(
      manifestPath,
      patchManifest(fs.readFileSync(manifestPath, 'utf8'), { packageName, name, pkg })
    );
    fs.writeFileSync(path.join(staging, STAMP_FILE), stamp);
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(staging, target);
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

/**
 * Creates the patched copies under `<outDir>/patched/<repo name>` and returns the package and
 * product dependencies that link them. Only packages pinned to an exact version with
 * `manifestPatches` are copied; a package several modules declare is copied once, as the first
 * declares it.
 *
 * @param modules `{ packageName, spmPackages }` per emitted module, from its spm.config.json.
 * @param clone `(url, version, destination)`, replaced in tests to avoid the network.
 */
function linkPatchedPackages(modules, outDir, { clone = gitClone } = {}) {
  const packageDependencies = [];
  const productDependencies = [];
  const linked = new Set();
  for (const { packageName, spmPackages } of modules) {
    for (const pkg of spmPackages) {
      if (!pkg.manifestPatches?.length || typeof pkg.version?.exact !== 'string') continue;
      const name = repoName(pkg.url);
      if (linked.has(name)) continue;
      linked.add(name);
      const target = path.join(outDir, 'patched', name);
      ensurePatchedCopy(target, { packageName, name, pkg }, clone);
      packageDependencies.push({ name, path: target });
      productDependencies.push({ name: pkg.productName, package: name });
    }
  }
  return { packageDependencies, productDependencies };
}

module.exports = { linkPatchedPackages };
