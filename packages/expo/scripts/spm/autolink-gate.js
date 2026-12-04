/**
 * Port of `companion_autolink_condition_met?`/`_label` (precompiled_modules.rb); its
 * pod_lookup_map is the prebuilt-metadata document here.
 */

'use strict';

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
 * variant it builds as: the first whose `when` property holds that value, or null for the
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
        pkg.variants?.find(
          ({ when }) => podfileProperties?.[when.podfileProperty] === when.equals
        ) ?? null,
    }));
}

/** The keys an SPM package's `autolinkWhen` may hold: no pod or npm package is evaluated for it. */
const SPM_AUTOLINK_WHEN_KEYS = ['podfileProperty', 'disabledValue'];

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

module.exports = {
  SPM_AUTOLINK_WHEN_KEYS,
  SPM_PACKAGE_VARIANT_NAME_RULE,
  autolinkConditionKey,
  autolinkConditionLabel,
  autolinkConditionMet,
  isSpmPackageVariantName,
  selectSpmPackages,
};
