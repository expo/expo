/**
 * Port of `companion_autolink_condition_met?`/`_label` (precompiled_modules.rb); its
 * pod_lookup_map is the prebuilt-metadata document here.
 */

'use strict';

const { spmPackageIdentity } = require('./manifests');

/**
 * First declared key decides (podName, npmPackage, podfileProperty); none → not met.
 * declaredPodNames = every DECLARED pod, not the ones emitted so far.
 */
function autolinkConditionMet(
  condition,
  { declaredPodNames, autolinkedPackages, podfileProperties } = {}
) {
  if (condition?.podName != null) return declaredPodNames?.has(condition.podName) === true;
  if (condition?.npmPackage != null) return autolinkedPackages?.has(condition.npmPackage) === true;
  if (condition?.podfileProperty != null) {
    // Unset and undeclared both read as nil in Ruby.
    // Keeping them apart would link a product that CocoaPods withholds.
    const value = podfileProperties?.[condition.podfileProperty] ?? null;
    if (condition.equals != null) return value === condition.equals;
    return value !== (condition.disabledValue ?? null);
  }
  return false;
}

/** What to call the condition in a diagnostic: the key that decides it. */
function autolinkConditionLabel(condition) {
  return condition?.podName ?? condition?.npmPackage ?? condition?.podfileProperty ?? null;
}

/** Which kind of condition it is: the name of the key that decides it. */
function autolinkConditionKey(condition) {
  return (
    ['podName', 'npmPackage', 'podfileProperty'].find((key) => condition?.[key] != null) ?? null
  );
}

/**
 * The spm.config.json `spmPackages` the app links under its Podfile properties, each with the
 * variant it builds as: its variant when the `when` property holds that value, or null for the
 * default. A package whose `autolinkWhen` is not met is left out.
 */
function selectSpmPackages(spmPackages, podfileProperties) {
  return spmPackages
    .filter(
      (pkg) =>
        pkg.autolinkWhen == null || autolinkConditionMet(pkg.autolinkWhen, { podfileProperties })
    )
    .map((pkg) => ({
      pkg,
      variant:
        pkg.variants?.find(({ when }) => autolinkConditionMet(when, { podfileProperties })) ?? null,
    }));
}

/**
 * Why the gates and variants on one Podfile property in `spmPackages`, the packages of one
 * spm.config.json product, disagree, or null when they agree. A variant on a property must be
 * selected exactly when each gate on that property leaves its package out: otherwise the app links
 * a build that needs the package a gate left out, or a package the variant was built without.
 * Gates on a property that no variant is on decide their own packages, whatever their values.
 */
function spmPackageSwitchProblem(spmPackages) {
  const switches = new Map();
  const switchOf = (property) => {
    if (!switches.has(property)) switches.set(property, { gates: [], variants: [] });
    return switches.get(property);
  };
  for (const pkg of spmPackages) {
    if (pkg.autolinkWhen != null) switchOf(pkg.autolinkWhen.podfileProperty).gates.push(pkg);
    for (const variant of pkg.variants ?? []) {
      switchOf(variant.when.podfileProperty).variants.push({ pkg, variant });
    }
  }
  for (const { gates, variants } of switches.values()) {
    const [selected] = variants;
    if (selected == null) continue;
    const otherVariant = variants.find(
      ({ variant }) => variant.when.equals !== selected.variant.when.equals
    );
    if (otherVariant != null) {
      return `Every variant on one Podfile property must be selected by the same value, but ${describeVariant(selected)}, and ${describeVariant(otherVariant)}.`;
    }
    for (const gated of gates) {
      if (gated.autolinkWhen.equals != null) {
        return `${describeGate(gated)}, and ${describeVariant(selected)}. A variant is selected by one value, so it cannot be selected for every value that leaves ${gated.productName} out. A variant beside an opt-in gate on the same property is not supported.`;
      }
      if (selected.variant.when.equals !== (gated.autolinkWhen.disabledValue ?? null)) {
        return `${describeGate(gated)}, but ${describeVariant(selected)}. A variant must be selected exactly when a gate on the same Podfile property leaves its package out.`;
      }
    }
    const ownVariant = variants.find(({ pkg }) => gates.includes(pkg));
    if (ownVariant != null) {
      return `${describeGate(ownVariant.pkg)}, and ${describeVariant(ownVariant)}. The variant is selected only when its own package is left out, so the app never links it. Put the variant on a package that the gate does not leave out, or remove it.`;
    }
  }
  return null;
}

/**
 * Why `spmPackages`, the packages of one spm.config.json product, declare one Swift package or one
 * package product in two entries, or null when they do not.
 */
function spmPackageDuplicateProblem(spmPackages) {
  for (let later = 1; later < spmPackages.length; later++) {
    for (let earlier = 0; earlier < later; earlier++) {
      const shared = sharedDeclaration(spmPackages[earlier], spmPackages[later]);
      if (shared != null) {
        return `spmPackages[${earlier}] and spmPackages[${later}] both declare ${shared}. The app links one build of each package, so it could follow only one of the two entries, which can differ in their gate, variant or version. Declare it in one entry.`;
      }
    }
  }
  return null;
}

/** What two `spmPackages` entries both declare, or null. SwiftPM compares identities without case. */
function sharedDeclaration(a, b) {
  const identityOf = (pkg) =>
    isNonEmptyString(pkg?.url) ? spmPackageIdentity(pkg).toLowerCase() : '';
  const identity = identityOf(a);
  if (identity !== '' && identity === identityOf(b)) return `the Swift package ${identity}`;
  if (isNonEmptyString(a?.productName) && a.productName === b?.productName) {
    return `the package product ${a.productName}`;
  }
  return null;
}

function describeGate({ productName, autolinkWhen: { podfileProperty, equals, disabledValue } }) {
  return equals != null
    ? `The gate of ${productName} links it only when the Podfile property ${podfileProperty} is ${JSON.stringify(equals)}`
    : `The gate of ${productName} leaves it out when the Podfile property ${podfileProperty} is ${disabledValue == null ? 'unset' : JSON.stringify(disabledValue)}`;
}

function describeVariant({ pkg, variant: { name, when } }) {
  return `the ${JSON.stringify(name)} variant of ${pkg.productName} is selected when the Podfile property ${when.podfileProperty} is ${JSON.stringify(when.equals)}`;
}

/**
 * The keys an SPM package's `autolinkWhen` may hold, with `disabledValue` or `equals` but not
 * both: no pod or npm package is evaluated for it.
 */
const SPM_AUTOLINK_WHEN_KEYS = ['podfileProperty', 'disabledValue', 'equals'];

/** The rule of tools/src/prebuilds/SPMIdentifier.ts, which names the prebuilt variant's directory. */
const SAFE_SPM_IDENTIFIER = /^[A-Za-z0-9_][A-Za-z0-9_.+-]{0,127}$/;

const SPM_PACKAGE_VARIANT_NAME_RULE =
  'a name of at most 128 letters, digits, "_", ".", "+" and "-", starting with a letter, digit or "_", without ".."';

/**
 * Whether `name` can name a variant: it becomes one directory name in the paths of the variant's
 * patched copy and XCFramework, so it must not hold a separator or `..`.
 */
function isSpmPackageVariantName(name) {
  return typeof name === 'string' && SAFE_SPM_IDENTIFIER.test(name) && !name.includes('..');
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
      !hasOnlyKeys(autolinkWhen, SPM_AUTOLINK_WHEN_KEYS) ||
      ('disabledValue' in autolinkWhen && 'equals' in autolinkWhen) ||
      ['disabledValue', 'equals'].some(
        (key) => key in autolinkWhen && typeof autolinkWhen[key] !== 'string'
      ))
  ) {
    return `Its "autolinkWhen" is ${JSON.stringify(autolinkWhen)}, and an SPM package can be gated only on a "podfileProperty", as a non-empty string, with an optional "disabledValue" or "equals" as a string, not both.`;
  }
  if (variants === undefined) return null;
  if (!Array.isArray(variants)) {
    return `Its "variants" is ${JSON.stringify(variants)}, not a list. A package without variants leaves "variants" out.`;
  }
  if (variants.length > 1) {
    return `Its "variants" lists ${variants.length} variants, and an SPM package can declare at most one variant. The app links one build of a package, so of two variants it would link the first one selected, while a gate on the Podfile property of the other could leave out a package that build still needs. Keep one variant.`;
  }
  return variants.length === 1 ? spmPackageVariantProblem(variants[0], 'variants[0]') : null;
}

/** Why the variant at `field` could not be used, whether or not a Podfile property selects it. */
function spmPackageVariantProblem(variant, field) {
  if (!isSpmPackageVariantName(variant?.name)) {
    return `Its "${field}.name" is ${JSON.stringify(variant?.name)}, and a variant needs ${SPM_PACKAGE_VARIANT_NAME_RULE}: the name becomes the directory of its patched copy, which must stay inside the folder of patched copies.`;
  }
  const { when, manifestPatches } = variant;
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

module.exports = {
  SPM_AUTOLINK_WHEN_KEYS,
  SPM_PACKAGE_VARIANT_NAME_RULE,
  SPM_PACKAGE_VARIANT_WHEN_KEYS,
  autolinkConditionKey,
  autolinkConditionLabel,
  autolinkConditionMet,
  isSpmPackageVariantName,
  selectSpmPackages,
  spmPackageConditionProblem,
  spmPackageDuplicateProblem,
  spmPackageSwitchProblem,
};
