/**
 * The prebuilt-metadata document, read once. Every entry is checked and filled in
 * here, so nothing downstream reads a raw entry or guesses at an absent field.
 */

'use strict';

const {
  SPM_AUTOLINK_WHEN_KEYS,
  SPM_PACKAGE_VARIANT_NAME_RULE,
  isSpmPackageVariantName,
} = require('./autolink-gate');
const { prebuiltMetadata } = require('./cli');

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
 * less `type`, `npmPackage` and `podspecDir`, which nothing here reads.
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
const REMEDY =
  'The plugin links each Expo module from this document, so it stops rather than guess. ' +
  'The document is the output of `expo-modules-autolinking prebuilt-metadata --json`; an entry it cannot have written usually means expo and expo-modules-autolinking come from different installs. ' +
  'Reinstall your JavaScript dependencies and sync again. If the entry is still unusable, report it at https://github.com/expo/expo/issues with the output of that command.';

function unusable(podName, field, expected, value, fix = '') {
  return new Error(
    `[expo-spm-plugin] The prebuilt-metadata entry for pod ${podName} has an unusable ${field}: ` +
      `expected ${expected}, got ${describeValue(value)}. ${fix}${REMEDY}`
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
  if (variants == null) return null;
  if (!Array.isArray(variants)) throw unusable(podName, field, 'an array', variants);
  return variants.map((variant, index) => {
    const variantField = `${field}[${index}]`;
    if (!isObject(variant)) {
      throw unusable(podName, variantField, 'an object with name and when', variant);
    }
    if (!isSpmPackageVariantName(variant.name)) {
      throw unusable(podName, `${variantField}.name`, SPM_PACKAGE_VARIANT_NAME_RULE, variant.name);
    }
    const { when } = variant;
    if (isObject(when) && 'value' in when) {
      throw unusable(
        podName,
        `${variantField}.when`,
        '"equals", not "value", to select the variant',
        when,
        'An older expo-modules-autolinking wrote this entry; variants now use "equals". '
      );
    }
    if (
      !isObject(when) ||
      !isNonEmptyString(when.podfileProperty) ||
      typeof when.equals !== 'string'
    ) {
      throw unusable(
        podName,
        `${variantField}.when`,
        'a podfileProperty and equals, the value that selects the variant, as strings',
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
      'only podfileProperty and disabledValue, the one gate an SPM package can declare',
      read[unsupported]
    );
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

/** @returns {PrebuiltMetadataRecord} */
function readEntry(podName, entry) {
  if (!isObject(entry)) {
    throw new Error(
      `[expo-spm-plugin] The prebuilt-metadata entry for pod ${podName} is not an object: got ${describeValue(entry)}. ${REMEDY}`
    );
  }
  const field = (name, isValid, expected, fallback) =>
    optionalField(podName, entry, name, isValid, expected, fallback);
  return {
    podName,
    packageRoot: field('packageRoot', isNonEmptyString, 'a directory path', null),
    productName: field('productName', isNonEmptyString, 'a product name', podName),
    sourceOnly: field('sourceOnly', isBoolean, 'true or false', false),
    manifestOnly: field('manifestOnly', isBoolean, 'true or false', false),
    iosDeploymentTarget: field('iosDeploymentTarget', isNonEmptyString, 'a version string', null),
    spmPackages: readSpmPackages(podName, entry.spmPackages),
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
    throw new Error(
      `[expo-spm-plugin] The prebuilt-metadata document is not an object keyed by pod name: got ${describeValue(document)}. ${REMEDY}`
    );
  }
  return new Map(
    Object.entries(document).map(([podName, entry]) => [podName, readEntry(podName, entry)])
  );
}

module.exports = { readPrebuiltMetadata };
