/**
 * The prebuilt-metadata document, read once. Every entry is checked and filled in
 * here, so nothing downstream reads a raw entry or guesses at an absent field.
 */

'use strict';

const {
  SPM_AUTOLINK_WHEN_KEYS,
  SPM_PACKAGE_VARIANT_NAME_RULE,
  SPM_PACKAGE_VARIANT_WHEN_KEYS,
  isSpmPackageVariantName,
  spmPackageDuplicateProblem,
  spmPackageSwitchProblem,
} = require('./autolink-gate');
const { prebuiltMetadata } = require('./cli');
const { pluginError } = require('./diagnostics');

/**
 * @typedef {{ exact: string } | { from: string } | { branch: string } | { revision: string }} PrebuiltSpmVersion
 * @typedef {{ npmPackage: string, productName: string }} PrebuiltExpoDependency
 * @typedef {{ podName?: string, npmPackage?: string, podfileProperty?: string, disabledValue?: unknown, equals?: unknown }} PrebuiltAutolinkWhen
 * @typedef {{ name: string, when: { podfileProperty: string, equals: string } }} PrebuiltSpmPackageVariant
 * @typedef {{ url: string, productName: string, version: PrebuiltSpmVersion, autolinkWhen?: PrebuiltAutolinkWhen, variants?: PrebuiltSpmPackageVariant[] }} PrebuiltSpmPackage
 */

/**
 * One pod's entry, with every field the plugin reads present. Mirrors
 * `PrebuiltMetadataEntry` in expo-modules-autolinking/src/prebuiltMetadata.ts,
 * less `type`, `npmPackage` and `podspecDir`, which nothing downstream reads, and with
 * `spmPackageProblems` read into `spmPackagesError`.
 *
 * @typedef {object} PrebuiltMetadataRecord
 * @property {string} podName
 * @property {string | null} packageRoot
 * @property {string} productName the pod name where the entry names no product.
 * @property {boolean} sourceOnly
 * @property {boolean} manifestOnly only the package's checked-in Package.swift exports the
 *   product: no pod of this name exists.
 * @property {string | null} iosDeploymentTarget
 * @property {PrebuiltSpmPackage[]} spmPackages
 * @property {Error | null} spmPackagesError what linking the pod must throw: its spm.config.json
 *   declares packages the plugin cannot link.
 * @property {PrebuiltExpoDependency[]} expoDependencies
 * @property {PrebuiltAutolinkWhen | null} autolinkWhen
 */

const SPM_VERSION_KINDS = ['exact', 'from', 'branch', 'revision'];
const AUTOLINK_WHEN_SUBJECTS = ['podName', 'npmPackage', 'podfileProperty'];

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== '';
const isBoolean = (value) => typeof value === 'boolean';

function describeValue(value) {
  if (value === undefined) return 'nothing';
  if (Array.isArray(value)) return 'an array';
  return JSON.stringify(value);
}

// The producer validates every field it writes, so an entry that fails here was
// written by an expo-modules-autolinking other than the one this plugin ships with.
function unusableDocumentError(what) {
  return pluginError({
    what,
    why:
      'The plugin links each Expo module from this document, so it stops rather than guess. ' +
      'The document is the output of `expo-modules-autolinking prebuilt-metadata --json`; an entry it cannot have written usually means expo and expo-modules-autolinking come from different installs.',
    how: 'Reinstall your JavaScript dependencies and sync again. If the entry is still unusable, report it at https://github.com/expo/expo/issues with the output of that command.',
  });
}

function unusable(podName, field, expected, value) {
  return unusableDocumentError(
    `The prebuilt-metadata entry for pod ${podName} has an unusable ${field}: ` +
      `expected ${expected}, got ${describeValue(value)}.`
  );
}

/** An entry field, or `fallback` where the entry omits it. */
function optionalField(podName, entry, field, isValid, expected, fallback) {
  const value = entry[field];
  if (value == null) return fallback;
  if (!isValid(value)) throw unusable(podName, field, expected, value);
  return value;
}

/** The one requirement a version declares, or null when it declares none or several. */
function readSpmVersion(version) {
  if (!isObject(version)) return null;
  const declared = SPM_VERSION_KINDS.filter((kind) => kind in version);
  if (declared.length !== 1 || typeof version[declared[0]] !== 'string') return null;
  return { [declared[0]]: version[declared[0]] };
}

function readSpmPackages(podName, spmPackages) {
  if (spmPackages == null) return [];
  if (!Array.isArray(spmPackages)) {
    throw unusable(podName, 'spmPackages', 'an array', spmPackages);
  }
  return spmPackages.map((pkg, index) => {
    const field = `spmPackages[${index}]`;
    if (!isObject(pkg)) {
      throw unusable(podName, field, 'an object with url, productName and version', pkg);
    }
    if (!isNonEmptyString(pkg.url)) {
      throw unusable(podName, `${field}.url`, 'a package URL', pkg.url);
    }
    if (!isNonEmptyString(pkg.productName)) {
      throw unusable(podName, `${field}.productName`, 'a product name', pkg.productName);
    }
    if ('packageName' in pkg) {
      throw unusable(
        podName,
        `${field}.packageName`,
        "no packageName, as SwiftPM derives a package's identity from its url",
        pkg.packageName
      );
    }
    const version = readSpmVersion(pkg.version);
    if (version == null) {
      throw unusable(
        podName,
        `${field}.version`,
        'exactly one of exact, from, branch or revision, as a string',
        pkg.version
      );
    }
    const autolinkWhen = readSpmAutolinkWhen(podName, pkg.autolinkWhen, `${field}.autolinkWhen`);
    const variants = readSpmPackageVariants(podName, pkg.variants, `${field}.variants`);
    return {
      url: pkg.url,
      productName: pkg.productName,
      version,
      ...(autolinkWhen != null && { autolinkWhen }),
      ...(variants != null && { variants }),
    };
  });
}

function readExpoDependencies(podName, expoDependencies) {
  if (expoDependencies == null) return [];
  if (!Array.isArray(expoDependencies)) {
    throw unusable(podName, 'expoDependencies', 'an array', expoDependencies);
  }
  return expoDependencies.map((dependency, index) => {
    const field = `expoDependencies[${index}]`;
    if (!isObject(dependency)) {
      throw unusable(podName, field, 'an object with npmPackage and productName', dependency);
    }
    if (!isNonEmptyString(dependency.npmPackage)) {
      throw unusable(podName, `${field}.npmPackage`, 'an npm package name', dependency.npmPackage);
    }
    if (!isNonEmptyString(dependency.productName)) {
      throw unusable(podName, `${field}.productName`, 'a product name', dependency.productName);
    }
    return { npmPackage: dependency.npmPackage, productName: dependency.productName };
  });
}

/** The name and condition of each variant; its manifest patches matter only to the producer. */
function readSpmPackageVariants(podName, variants, field) {
  if (variants === undefined) return null;
  if (!Array.isArray(variants)) throw unusable(podName, field, 'an array', variants);
  // The app links one build of a package, so a second variant could be selected while a gate on
  // its Podfile property leaves out a package the first one needs.
  if (variants.length > 1) {
    throw unusable(podName, field, 'at most one variant', variants);
  }
  return variants.map((variant, index) => {
    const variantField = `${field}[${index}]`;
    if (!isObject(variant)) {
      throw unusable(podName, variantField, 'an object with name and when', variant);
    }
    if (!isSpmPackageVariantName(variant.name)) {
      throw unusable(podName, `${variantField}.name`, SPM_PACKAGE_VARIANT_NAME_RULE, variant.name);
    }
    const { when } = variant;
    if (
      !isObject(when) ||
      !isNonEmptyString(when.podfileProperty) ||
      typeof when.equals !== 'string' ||
      !Object.keys(when).every((key) => SPM_PACKAGE_VARIANT_WHEN_KEYS.includes(key))
    ) {
      throw unusable(
        podName,
        `${variantField}.when`,
        'only a podfileProperty and equals, the value that selects the variant, as strings',
        when
      );
    }
    return {
      name: variant.name,
      when: { podfileProperty: when.podfileProperty, equals: when.equals },
    };
  });
}

function readAutolinkWhen(podName, condition, field = 'autolinkWhen') {
  if (condition == null) return null;
  if (!isObject(condition)) throw unusable(podName, field, 'an object', condition);
  for (const subject of AUTOLINK_WHEN_SUBJECTS) {
    const value = condition[subject];
    if (value !== undefined && typeof value !== 'string') {
      throw unusable(podName, `${field}.${subject}`, 'a string', value);
    }
  }
  return condition;
}

/** An SPM package is linked or left out by a Podfile property alone: no pod or npm package
 * condition is evaluated for it, so such a gate would never be met. */
function readSpmAutolinkWhen(podName, condition, field) {
  const read = readAutolinkWhen(podName, condition, field);
  const unsupported = Object.keys(read ?? {}).find((key) => !SPM_AUTOLINK_WHEN_KEYS.includes(key));
  if (unsupported != null) {
    throw unusable(
      podName,
      `${field}.${unsupported}`,
      'only podfileProperty, with disabledValue or equals: an SPM package can be gated on a Podfile property alone',
      read[unsupported]
    );
  }
  if (read != null && 'disabledValue' in read && 'equals' in read) {
    throw unusable(podName, field, 'a disabledValue or an equals, not both', read);
  }
  const nonString = ['disabledValue', 'equals'].find(
    (key) => read != null && key in read && typeof read[key] !== 'string'
  );
  if (nonString != null) {
    throw unusable(podName, `${field}.${nonString}`, 'a string', read[nonString]);
  }
  if (read != null && !isNonEmptyString(read.podfileProperty)) {
    throw unusable(
      podName,
      `${field}.podfileProperty`,
      'a Podfile property name',
      read.podfileProperty
    );
  }
  return read;
}

/**
 * The error to throw if the plugin links the pod, or null. It is not thrown here: the document
 * lists every module the install holds, and an app that does not link this one must still sync.
 * The producer lists the problems it found; its packages are checked as a whole only where it
 * found none.
 */
function spmPackagesError(podName, entry, packages) {
  const producerProblems = optionalField(
    podName,
    entry,
    'spmPackageProblems',
    (value) => Array.isArray(value) && value.every(isNonEmptyString),
    'a list of problems, as strings',
    []
  );
  const problems =
    producerProblems.length > 0
      ? producerProblems
      : [spmPackageDuplicateProblem(packages) ?? spmPackageSwitchProblem(packages)].filter(
          (problem) => problem != null
        );
  if (problems.length === 0) return null;
  const owner = isNonEmptyString(entry.npmPackage) ? entry.npmPackage : podName;
  const external = entry.type === 'external';
  return pluginError({
    what: `Could not link pod ${podName}: ${external ? `the spm.config.json that expo-modules-autolinking provides for ${owner}` : `the spm.config.json of ${owner}`} declares SPM packages that the plugin cannot link.`,
    why: problems.join(' '),
    how: external
      ? `Report it at https://github.com/expo/expo/issues, with the versions of expo-modules-autolinking and ${owner} your app uses.`
      : `Report it to the maintainers of ${owner}, with the version of ${owner} your app uses.`,
  });
}

/** @returns {PrebuiltMetadataRecord} */
function readEntry(podName, entry) {
  if (!isObject(entry)) {
    throw unusableDocumentError(
      `The prebuilt-metadata entry for pod ${podName} is not an object: got ${describeValue(entry)}.`
    );
  }
  const field = (name, isValid, expected, fallback) =>
    optionalField(podName, entry, name, isValid, expected, fallback);
  const spmPackages = readSpmPackages(podName, entry.spmPackages);
  return {
    podName,
    packageRoot: field('packageRoot', isNonEmptyString, 'a directory path', null),
    productName: field('productName', isNonEmptyString, 'a product name', podName),
    sourceOnly: field('sourceOnly', isBoolean, 'true or false', false),
    manifestOnly: field('manifestOnly', isBoolean, 'true or false', false),
    iosDeploymentTarget: field('iosDeploymentTarget', isNonEmptyString, 'a version string', null),
    spmPackages,
    spmPackagesError: spmPackagesError(podName, entry, spmPackages),
    expoDependencies: readExpoDependencies(podName, entry.expoDependencies),
    autolinkWhen: readAutolinkWhen(podName, entry.autolinkWhen),
  };
}

/**
 * The prebuilt-metadata document for the app at `appRoot`, by pod name.
 *
 * @returns {Map<string, PrebuiltMetadataRecord>}
 */
function readPrebuiltMetadata(appRoot) {
  const document = prebuiltMetadata(appRoot);
  if (!isObject(document)) {
    throw unusableDocumentError(
      `The prebuilt-metadata document is not an object keyed by pod name: got ${describeValue(document)}.`
    );
  }
  return new Map(
    Object.entries(document).map(([podName, entry]) => [podName, readEntry(podName, entry)])
  );
}

module.exports = { readPrebuiltMetadata };
