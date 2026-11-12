import AppMetrics from './app-metrics';
import type { ObserveAttributes, ObserveReportErrorOptions } from './types';

/**
 * The `reportError` payload shape sent to the native AppMetrics module. The native record types
 * `type`/`stacktrace` as optional strings and `message` as a required string, so a non-string value
 * would fail the record decode and drop the report. Every field is normalized to a string here.
 */
type NormalizedReportedError = {
  type?: string;
  message: string;
  stacktrace?: string;
};

/** Returns `value` when it's a string, otherwise `undefined`, so non-string fields never reach native. */
function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function canBridgeAttribute(value: unknown): boolean {
  const type = typeof value;
  if (type !== 'bigint' && type !== 'symbol' && type !== 'function') {
    return true;
  }
  if (__DEV__) {
    console.warn(`[expo-observe] \`reportError\` dropped an attribute value of type ${type}.`);
  }
  return false;
}

function copyAttributeValue(value: unknown, ancestors: WeakSet<object>): unknown {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  if (ancestors.has(value)) {
    throw new TypeError('Circular error attributes');
  }
  ancestors.add(value);
  const copy = Array.isArray(value)
    ? value.filter(canBridgeAttribute).map((item) => copyAttributeValue(item, ancestors))
    : Object.fromEntries(
        Object.entries(value)
          .filter(([, item]) => canBridgeAttribute(item))
          .map(([key, item]) => [key, copyAttributeValue(item, ancestors)])
      );
  ancestors.delete(value);
  return copy;
}

function errorAttributes(
  options: ObserveReportErrorOptions | undefined
): ObserveAttributes | undefined {
  try {
    const attributes = options?.attributes;
    if (typeof attributes !== 'object' || attributes === null || Array.isArray(attributes)) {
      return undefined;
    }
    // The copy preserves the attribute map shape while stripping values the Android bridge can reject.
    return copyAttributeValue(attributes, new WeakSet()) as ObserveAttributes;
  } catch {
    if (__DEV__) {
      console.warn(
        '[expo-observe] `reportError` could not copy the attributes. Pass an attribute map with readable values and no circular references.'
      );
    }
    return undefined;
  }
}

/**
 * Normalizes an arbitrary caught value into the fields the native `reportError` expects, the way the
 * global `ErrorUtils` handler does.
 */
function normalizeReportedError(error: unknown): NormalizedReportedError {
  // Only a real `Error` contributes name/message/stack, and each only when it's actually a string;
  // an `Error` with non-string fields would otherwise reach the native string fields (e.g. a mutated
  // `message`) and fail the record decode.
  if (error instanceof Error) {
    return {
      type: stringOrUndefined(error.name),
      message: stringOrUndefined(error.message) ?? String(error),
      stacktrace: stringOrUndefined(error.stack),
    };
  }
  // Any non-Error throw (a string, a plain object, a number) becomes its stringification, no stack.
  return { message: String(error) };
}

/**
 * Reports a caught value as a non-fatal error through the AppMetrics module, shared by the native
 * and web `Observe.reportError` implementations and by integrations. `source` is `reportedByUser`
 * for an error the app reports, and `integration` for an error an integration reports for a library.
 * `code` is a stable code for the kind of error, recorded as the `expo.error.code` attribute.
 *
 * Never throws: it's called from a `catch` block, so a failure here (a pathological thrown value, or
 * a native call that rejects the payload) must not turn a handled error into an unhandled one.
 */
export function reportCaughtError(
  error: unknown,
  source: 'reportedByUser' | 'integration' = 'reportedByUser',
  options?: ObserveReportErrorOptions,
  code?: string
): void {
  try {
    const attributes = errorAttributes(options);
    AppMetrics.reportError({
      source,
      ...normalizeReportedError(error),
      ...(code !== undefined ? { code } : {}),
      isFatal: false,
      ...(attributes && { attributes }),
    });
  } catch (reportingError) {
    if (__DEV__) {
      console.warn('[expo-observe] `reportError` failed to record the error:', reportingError);
    }
  }
}
