import fs from 'fs';

import type { ExtraDependencies } from '../../types';

export const APPLE_PROPERTIES_FILE = 'Podfile.properties.json';
export const APPLE_EXTRA_BUILD_DEPS_KEY = 'apple.extraPods';

export type PodfileProperties = Record<string, unknown>;

interface ReadOptions {
  /** Throw a `PodfilePropertiesError` for an unusable file or value instead of treating it as unset. */
  strict?: boolean;
}

/** The Podfile properties file exists but its contents cannot be used. */
export class PodfilePropertiesError extends Error {
  override readonly name = 'PodfilePropertiesError';

  constructor(
    readonly propertiesPath: string,
    readonly reason: string,
    { isExtraPodsError = false, ...options }: ErrorOptions & { isExtraPodsError?: boolean } = {}
  ) {
    super(
      `${propertiesPath} could not be read as Podfile properties (${reason}). ` +
        (isExtraPodsError
          ? `Its "${APPLE_EXTRA_BUILD_DEPS_KEY}" value was probably edited by hand or written by another tool. ` +
            'Fix `ios.extraPods` in the expo-build-properties config and re-run `npx expo prebuild`.'
          : 'The file was probably edited by hand or written by another tool. ' +
            'Restore the file to one JSON object of properties. If the project uses prebuild, `npx expo prebuild` writes it again.'),
      options
    );
  }
}

/**
 * Reads `Podfile.properties.json`. A missing path or file reads as no properties. An unreadable
 * file, invalid JSON or anything other than an object also reads as no properties, unless
 * `strict` is set, in which case it throws a `PodfilePropertiesError`.
 */
export function readPodfileProperties(
  propertiesPath: string | null | undefined,
  { strict = false }: ReadOptions = {}
): PodfileProperties {
  if (!propertiesPath) {
    return {};
  }
  let properties: unknown;
  try {
    properties = JSON.parse(fs.readFileSync(propertiesPath, 'utf8'));
  } catch (error) {
    if (!strict || (error as NodeJS.ErrnoException).code === 'ENOENT') {
      return {};
    }
    throw new PodfilePropertiesError(propertiesPath, (error as Error).message, { cause: error });
  }
  if (!isPlainObject(properties)) {
    if (!strict) {
      return {};
    }
    throw new PodfilePropertiesError(
      propertiesPath,
      `it holds ${describeType(properties)}, not an object`
    );
  }
  return properties;
}

/**
 * Reads the extra pods that `expo-build-properties` writes to `apple.extraPods` as a JSON string.
 * Returns null when the key is unset. Without `strict`, invalid JSON returns null and any other
 * parsed value is returned as is. With `strict`, both throw a `PodfilePropertiesError` for
 * `propertiesPath`.
 */
export function readExtraPods(
  properties: PodfileProperties,
  {
    strict = false,
    propertiesPath = APPLE_PROPERTIES_FILE,
  }: ReadOptions & { propertiesPath?: string } = {}
): ExtraDependencies | null {
  const value = properties[APPLE_EXTRA_BUILD_DEPS_KEY];
  if (!value) {
    return null;
  }
  const invalid = (reason: string, options?: ErrorOptions) =>
    new PodfilePropertiesError(
      propertiesPath,
      `the "${APPLE_EXTRA_BUILD_DEPS_KEY}" key ${reason}`,
      { ...options, isExtraPodsError: true }
    );
  if (strict && typeof value !== 'string') {
    throw invalid(`holds ${describeType(value)}, not a JSON string`);
  }
  let extraPods: unknown;
  try {
    extraPods = JSON.parse(String(value));
  } catch (error) {
    if (!strict) {
      return null;
    }
    throw invalid(`is not valid JSON: ${(error as Error).message}`, { cause: error });
  }
  if (strict && !Array.isArray(extraPods)) {
    throw invalid(`holds ${describeType(extraPods)}, not an array`);
  }
  // Unchecked without `strict`: CocoaPods fails loudly on a value that is not an array, where
  // null would drop it silently.
  return extraPods as ExtraDependencies;
}

function isPlainObject(value: unknown): value is PodfileProperties {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

/** Type only: `JSON.stringify` can overflow the stack on a deeply nested payload. */
function describeType(payload: unknown): string {
  if (payload === null) {
    return 'null';
  }
  if (typeof payload === 'object') {
    return Array.isArray(payload) ? 'an array' : 'an object';
  }
  return `a ${typeof payload}`;
}
