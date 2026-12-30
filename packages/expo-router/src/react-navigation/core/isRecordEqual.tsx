/**
 * Shallowly compare the own enumerable keys and values of two records.
 */
export function isRecordEqual(a: Record<string, unknown>, b: Record<string, unknown>) {
  if (a === b) {
    return true;
  }

  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);

  if (aKeys.length !== bKeys.length) {
    return false;
  }

  return aKeys.every((key) => Object.hasOwn(b, key) && Object.is(a[key], b[key]));
}
