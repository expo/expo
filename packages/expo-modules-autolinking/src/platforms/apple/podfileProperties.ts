import fs from 'fs';

import type { ExtraDependencies } from '../../types';

export const APPLE_PROPERTIES_FILE = 'Podfile.properties.json';
export const APPLE_EXTRA_BUILD_DEPS_KEY = 'apple.extraPods';

export type PodfileProperties = Record<string, unknown>;

interface ReadOptions {
  /** Throw a `PodfilePropertiesError` for an unusable file or value instead of treating it as unset. */
  strict?: boolean;
}

interface ReadPropertyOptions extends ReadOptions {
  /** The file the properties came from, named in errors. */
  propertiesPath?: string;
  /** The expo-build-properties option that writes the property, named in errors as the fix. */
  configKey?: string;
}

interface PodfilePropertiesErrorOptions extends ErrorOptions {
  /** The property whose value cannot be used. Without it, the error is about the whole file. */
  key?: string;
  /** The expo-build-properties option that writes `key`. */
  configKey?: string;
}

/** The Podfile properties file exists but its contents cannot be used. */
export class PodfilePropertiesError extends Error {
  override readonly name = 'PodfilePropertiesError';

  constructor(
    readonly propertiesPath: string,
    readonly reason: string,
    { key, configKey, ...options }: PodfilePropertiesErrorOptions = {}
  ) {
    super(
      `${propertiesPath} could not be read as Podfile properties (${reason}). ` +
        (key ? keyAdvice(key, configKey) : fileAdvice),
      options
    );
  }
}

const fileAdvice =
  'The file was probably edited by hand or written by another tool. ' +
  'Restore the file to one JSON object of properties. If the project uses prebuild, `npx expo prebuild` writes it again.';

function keyAdvice(key: string, configKey: string | undefined): string {
  return (
    `Its "${key}" value was probably edited by hand or written by another tool. ` +
    (configKey
      ? `Fix \`${configKey}\` in the expo-build-properties config and re-run \`npx expo prebuild\`.`
      : `Fix the "${key}" value in the file. If the project uses prebuild, re-run \`npx expo prebuild\` instead.`)
  );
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
 * Reads a property that holds an array as a JSON string. Returns null when the key is unset.
 * Without `strict`, invalid JSON returns null and any other parsed value is returned as is. With
 * `strict`, a value that is not a JSON string of an array throws a `PodfilePropertiesError` for
 * `propertiesPath`.
 */
export function readJsonArrayProperty(
  properties: PodfileProperties,
  key: string,
  options: ReadPropertyOptions & { strict: true }
): unknown[] | null;
export function readJsonArrayProperty(
  properties: PodfileProperties,
  key: string,
  options?: ReadPropertyOptions
): unknown;
export function readJsonArrayProperty(
  properties: PodfileProperties,
  key: string,
  { strict = false, propertiesPath = APPLE_PROPERTIES_FILE, configKey }: ReadPropertyOptions = {}
): unknown {
  const value = properties[key];
  if (!value) {
    return null;
  }
  const invalid = (reason: string, options?: ErrorOptions) =>
    new PodfilePropertiesError(propertiesPath, `the "${key}" key ${reason}`, {
      ...options,
      key,
      configKey,
    });
  if (strict && typeof value !== 'string') {
    throw invalid(`holds ${describeType(value)}, not a JSON string`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(value));
  } catch (error) {
    if (!strict) {
      return null;
    }
    throw invalid(`is not valid JSON: ${(error as Error).message}`, { cause: error });
  }
  if (strict && !Array.isArray(parsed)) {
    throw invalid(`holds ${describeType(parsed)}, not an array`);
  }
  // Unchecked without `strict`: CocoaPods fails loudly on a value that is not an array, where
  // null would drop it silently.
  return parsed;
}

/** Reads the extra pods that `expo-build-properties` writes to `apple.extraPods`. */
export function readExtraPods(
  properties: PodfileProperties,
  {
    strict = false,
    propertiesPath = APPLE_PROPERTIES_FILE,
  }: Omit<ReadPropertyOptions, 'configKey'> = {}
): ExtraDependencies | null {
  return readJsonArrayProperty(properties, APPLE_EXTRA_BUILD_DEPS_KEY, {
    strict,
    propertiesPath,
    configKey: 'ios.extraPods',
  }) as ExtraDependencies | null;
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
