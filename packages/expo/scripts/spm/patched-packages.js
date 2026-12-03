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
const { spmPackageIdentity } = require('./manifests');

const STAMP_FILE = '.expo-patched';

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
      '--',
      url,
      destination,
    ],
    // A credential prompt would hang the sync; failing gives the developer an error to act on.
    { stdio: 'pipe', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }
  );
}

function patchStamp(pkg) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([pkg.url, pkg.version.exact, pkg.manifestPatches]))
    .digest('hex');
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
  const stamp = patchStamp(pkg);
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
 * declares it. `warn` reports patches that are left out, and modules whose declaration of a
 * patched package the copy overrides. `copies` has `{ name, path, url, packageName }` for each
 * copy, with the URL it was cloned from and the module that declares it.
 *
 * @param modules `{ packageName, spmPackages }` per emitted module, from its spm.config.json.
 * @param clone `(url, version, destination)`, replaced in tests to avoid the network.
 */
function linkPatchedPackages(modules, outDir, { clone = gitClone, warn = console.warn } = {}) {
  const packageDependencies = [];
  const productDependencies = [];
  const copies = [];
  // Keyed in lowercase because SwiftPM compares package identities without case.
  const linked = new Map();
  for (const { packageName, spmPackages } of modules) {
    for (const pkg of spmPackages) {
      if (!pkg.manifestPatches?.length) continue;
      const name = spmPackageIdentity(pkg);
      if (typeof pkg.version?.exact !== 'string') {
        warn(
          `warning: Expo module "${packageName}" patches the Package.swift of ${name}, but does not pin it to an "exact" version, so the Swift Package Manager plugin leaves the patches out and the build can fail. Report it to the maintainers of ${packageName}.`
        );
        continue;
      }
      // The name becomes a folder that ensurePatchedCopy replaces: `..` would remove the output
      // folder, and an empty name would remove `patched/`.
      if (!/^[A-Za-z0-9._-]+$/.test(name) || name === '.' || name === '..') {
        throw pluginError({
          what: `Could not make a patched copy of ${pkg.url}: its package name "${name}" is not a usable folder name.`,
          why: `The "spmPackages" entry in the spm.config.json of ${packageName} has a URL that does not end in a repository name.`,
          how: `Report it to the maintainers of ${packageName}.`,
        });
      }
      const first = linked.get(name.toLowerCase());
      if (first != null) {
        if (patchStamp(first.pkg) !== patchStamp(pkg)) {
          warn(
            `warning: Expo modules "${first.packageName}" and "${packageName}" patch ${name} differently: ${declaration(first)} and ${declaration({ packageName, pkg })}. An app links one copy of a package, so the Swift Package Manager plugin links the copy from "${first.packageName}" for both. Use versions of the two modules that declare the same package, or report it to their maintainers.`
          );
        }
        continue;
      }
      linked.set(name.toLowerCase(), { packageName, pkg });
      const target = path.join(outDir, 'patched', name);
      ensurePatchedCopy(target, { packageName, name, pkg }, clone);
      packageDependencies.push({ name, path: target });
      productDependencies.push({ name: pkg.productName, package: name });
      copies.push({ name, path: target, url: pkg.url, packageName });
    }
  }
  for (const { packageName, spmPackages } of modules) {
    for (const pkg of spmPackages) {
      if (pkg.manifestPatches?.length) continue;
      const patched = linked.get(spmPackageIdentity(pkg).toLowerCase());
      if (patched == null || pkg.version?.exact === patched.pkg.version.exact) continue;
      warn(
        `warning: Expo module "${packageName}" asks for ${declaration({ packageName, pkg })}, but "${patched.packageName}" patches that package, so the Swift Package Manager plugin links the patched ${patched.pkg.version.exact} for both. If "${packageName}" fails to build, use a version of it that declares ${patched.pkg.version.exact}, or report it to its maintainers.`
      );
    }
  }
  return { packageDependencies, productDependencies, copies };
}

function declaration({ packageName, pkg }) {
  const version = pkg.version ? JSON.stringify(pkg.version) : 'no version';
  return `${pkg.url} ${version} in "${packageName}"`;
}

module.exports = { linkPatchedPackages, patchManifest };
