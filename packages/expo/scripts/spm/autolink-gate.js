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
    if (condition.enabledValue != null) return value === condition.enabledValue;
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

module.exports = { autolinkConditionKey, autolinkConditionLabel, autolinkConditionMet };
