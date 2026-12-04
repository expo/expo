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

const {
  SPM_AUTOLINK_WHEN_KEYS,
  SPM_PACKAGE_VARIANT_NAME_RULE,
  isSpmPackageVariantName,
  selectSpmPackages,
} = require('./autolink-gate');
const { pluginError, rerunSpmUpdate, sharedVariantPackageError } = require('./diagnostics');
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

function patchManifest(content, { packageName, name, pkg, variant }) {
  const patches =
    variant == null
      ? 'The "manifestPatches"'
      : `The "variants[].manifestPatches" of the "${variant.name}" variant`;
  for (const { find, replace } of pkg.manifestPatches) {
    if (!content.includes(find)) {
      throw pluginError({
        what: `Could not patch the Package.swift of ${name} ${pkg.version.exact}: it does not contain ${JSON.stringify(find)}.`,
        why: `${patches} in the spm.config.json of ${packageName} do not match that version of ${name}.`,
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
function ensurePatchedCopy(target, { packageName, name, pkg, variant }, clone) {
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
      patchManifest(fs.readFileSync(manifestPath, 'utf8'), { packageName, name, pkg, variant })
    );
    fs.writeFileSync(path.join(staging, STAMP_FILE), stamp);
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(staging, target);
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

/**
 * Throws unless the selected `variant` of `pkg` can become a patched copy. Linking the default
 * package in its place would link what the variant leaves out.
 */
function assertVariantCopyable(pkg, variant, packageName) {
  const variantLabel = `the ${JSON.stringify(variant.name)} variant of ${pkg.productName} from ${pkg.url}`;
  const what = `Could not make a patched copy of ${variantLabel}, which the Podfile property ${variant.when.podfileProperty} selects for ${packageName}.`;
  const how = `Report it to the maintainers of ${packageName}, with the version of ${packageName} your app uses.`;
  if (typeof pkg.version?.exact !== 'string') {
    throw pluginError({
      what,
      why: `A variant is a copy of the package at one tagged version, and the spm.config.json of ${packageName} pins ${pkg.productName} to ${JSON.stringify(pkg.version)}, not to an exact version.`,
      how,
    });
  }
  if (!variant.manifestPatches?.length) {
    throw pluginError({
      what,
      why: `The variant has no "variants[].manifestPatches" in the spm.config.json of ${packageName}, so its copy would not differ from the default package.`,
      how,
    });
  }
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== '';
const hasOnlyKeys = (object, keys) => Object.keys(object).every((key) => keys.includes(key));

const SPM_PACKAGE_VARIANT_WHEN_KEYS = ['podfileProperty', 'equals'];

/** Why the gate or the variants of `pkg` cannot be evaluated, or null when they can. */
function spmPackageConditionProblem({ autolinkWhen, variants }) {
  if (
    autolinkWhen != null &&
    (!isObject(autolinkWhen) ||
      !isNonEmptyString(autolinkWhen.podfileProperty) ||
      !hasOnlyKeys(autolinkWhen, SPM_AUTOLINK_WHEN_KEYS))
  ) {
    return `Its "autolinkWhen" is ${JSON.stringify(autolinkWhen)}, and an SPM package can be gated only on a "podfileProperty", as a non-empty string, with an optional "disabledValue".`;
  }
  if (variants === undefined) return null;
  if (!Array.isArray(variants)) {
    return `Its "variants" is ${JSON.stringify(variants)}, not a list. A package without variants leaves "variants" out.`;
  }
  for (const [index, variant] of variants.entries()) {
    const problem = spmPackageVariantProblem(variant, `variants[${index}]`);
    if (problem != null) return problem;
  }
  return null;
}

/** Why the variant at `field` could not be used, whether or not a Podfile property selects it. */
function spmPackageVariantProblem(variant, field) {
  if (!isSpmPackageVariantName(variant?.name)) {
    return `Its "${field}.name" is ${JSON.stringify(variant?.name)}, and a variant needs ${SPM_PACKAGE_VARIANT_NAME_RULE}: the name becomes the directory of its patched copy, which must stay inside the folder of patched copies.`;
  }
  const { when, manifestPatches } = variant;
  if (isObject(when) && 'value' in when) {
    return `Its "${field}.when" is ${JSON.stringify(when)}, and a variant is selected by "equals", not "value". Rename "value" to "equals".`;
  }
  if (
    !isObject(when) ||
    !isNonEmptyString(when.podfileProperty) ||
    typeof when.equals !== 'string' ||
    !hasOnlyKeys(when, SPM_PACKAGE_VARIANT_WHEN_KEYS)
  ) {
    return `Its "${field}.when" is ${JSON.stringify(when) ?? 'missing'}, and a variant is selected only by a "podfileProperty", as a non-empty string, and "equals", the value that selects it, as a string.`;
  }
  if (!Array.isArray(manifestPatches)) {
    return `Its "${field}.manifestPatches" is ${JSON.stringify(manifestPatches) ?? 'missing'}, not the list of patches that makes the variant.`;
  }
  return null;
}

/**
 * Throws unless the gate and every declared variant of each package in `spmPackages`, read from
 * the spm.config.json of `packageName` unchecked, can be evaluated under any Podfile properties.
 */
function assertSpmPackageConditions(spmPackages, packageName) {
  for (const pkg of spmPackages) {
    const problem = spmPackageConditionProblem(pkg);
    if (problem == null) continue;
    throw pluginError({
      what: `Could not tell how to link ${pkg.productName} from ${pkg.url}, which the spm.config.json of ${packageName} declares.`,
      why: problem,
      how: `Report it to the maintainers of ${packageName}, with the version of ${packageName} your app uses.`,
    });
  }
}

/**
 * Throws when a package that declares variants is linked by more than one module: one copy is
 * made per repository, so the variant one module selects would replace what another declares.
 */
function assertVariantPackagesUnshared(selectedModules) {
  const linkers = new Map();
  for (const { packageName, selections } of selectedModules) {
    for (const { pkg } of selections) {
      if (typeof pkg.url !== 'string') continue;
      const name = spmPackageIdentity(pkg).toLowerCase();
      const linker = linkers.get(name) ?? {
        productName: pkg.productName,
        packageNames: new Set(),
        declaresVariants: false,
      };
      linker.packageNames.add(packageName);
      linker.declaresVariants ||= pkg.variants?.length > 0;
      linkers.set(name, linker);
    }
  }
  for (const { productName, packageNames, declaresVariants } of linkers.values()) {
    if (declaresVariants && packageNames.size > 1) {
      throw sharedVariantPackageError(productName, [...packageNames]);
    }
  }
}

/**
 * Creates the patched copies under `<outDir>/patched/<repo name>`, or under
 * `<outDir>/patched/<repo name>-<variant>/<repo name>` for a variant the Podfile properties
 * select, and returns the package and product dependencies that link them. Only packages pinned
 * to an exact version with `manifestPatches` are copied, and none whose `autolinkWhen` is not
 * met; a package several modules declare is copied once, as the first declares it, unless it
 * declares variants, which fails. `warn` reports patches that are left out, and modules whose
 * declaration of a patched package the copy overrides. `copies` has `{ name, path, url,
 * packageName }` for each copy, with the URL it was cloned from and the module that declares it.
 *
 * @param modules `{ packageName, spmPackages }` per emitted module, from its spm.config.json.
 * @param clone `(url, version, destination)`, replaced in tests to avoid the network.
 * @param podfileProperties the app's Podfile.properties.json.
 */
function linkPatchedPackages(
  modules,
  outDir,
  { clone = gitClone, warn = console.warn, podfileProperties = {} } = {}
) {
  const selectedModules = modules.map(({ packageName, spmPackages }) => {
    assertSpmPackageConditions(spmPackages, packageName);
    return { packageName, selections: selectSpmPackages(spmPackages, podfileProperties) };
  });
  assertVariantPackagesUnshared(selectedModules);
  const packageDependencies = [];
  const productDependencies = [];
  const copies = [];
  // Keyed in lowercase because SwiftPM compares package identities without case.
  const linked = new Map();
  for (const { packageName, selections } of selectedModules) {
    for (const { pkg: declared, variant } of selections) {
      if (variant != null) assertVariantCopyable(declared, variant, packageName);
      const pkg =
        variant == null ? declared : { ...declared, manifestPatches: variant.manifestPatches };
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
      // A variant copy keeps the repository name as its folder: SwiftPM takes identity from it.
      const target =
        variant == null
          ? path.join(outDir, 'patched', name)
          : path.join(outDir, 'patched', `${name}-${variant.name}`, name);
      ensurePatchedCopy(target, { packageName, name, pkg, variant }, clone);
      packageDependencies.push({ name, path: target });
      productDependencies.push({ name: pkg.productName, package: name });
      copies.push({ name, path: target, url: pkg.url, packageName });
    }
  }
  for (const { packageName, selections } of selectedModules) {
    for (const { pkg, variant } of selections) {
      if (variant != null || pkg.manifestPatches?.length || typeof pkg.url !== 'string') continue;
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
