export type LanguageStatus = 'supported' | 'not-supported';

export type ModulesV2Feature = {
  /** The ID of the feature, for example `events`. */
  id: string;
  /** The feature name as it appears in the support table. */
  name: string;
  /** The status of the feature in Swift. */
  swift: LanguageStatus;
  /** The status of the feature in Kotlin. */
  kotlin: LanguageStatus;
  /** An optional note that appears in parentheses after the feature name. */
  note?: string;
};

// The statuses describe `expo-modules-macros` 0.48.0 for Swift and
// `io.github.expo:expo-modules-v2-react` 0.3.2 for Kotlin.
export const modulesV2Features: ModulesV2Feature[] = [
  { id: 'modules', name: 'Modules', swift: 'supported', kotlin: 'supported' },
  { id: 'functions', name: 'Synchronous functions', swift: 'supported', kotlin: 'supported' },
  {
    id: 'async-functions',
    name: 'Asynchronous functions',
    swift: 'supported',
    kotlin: 'supported',
  },
  { id: 'properties', name: 'Properties', swift: 'supported', kotlin: 'supported' },
  { id: 'constants', name: 'Constants', swift: 'supported', kotlin: 'supported' },
  { id: 'symbol-keys', name: 'Symbol keys', swift: 'supported', kotlin: 'not-supported' },
  {
    id: 'concurrent-functions',
    name: 'Functions that run off the JavaScript thread',
    swift: 'supported',
    kotlin: 'supported',
  },
  {
    id: 'async-variants',
    name: 'Asynchronous variants of synchronous functions',
    swift: 'supported',
    kotlin: 'not-supported',
  },
  { id: 'events', name: 'Events', swift: 'supported', kotlin: 'supported' },
  {
    id: 'inline-and-blocking-events',
    name: 'Inline and blocking events',
    swift: 'supported',
    kotlin: 'not-supported',
  },
  {
    id: 'app-lifecycle-hooks',
    name: 'App lifecycle hooks',
    swift: 'supported',
    kotlin: 'not-supported',
  },
  { id: 'shared-objects', name: 'Shared objects', swift: 'supported', kotlin: 'supported' },
  {
    id: 'shared-object-static-members',
    name: 'Static members of shared objects',
    swift: 'supported',
    kotlin: 'not-supported',
  },
  {
    id: 'js-classes',
    name: 'JavaScript classes without a shared object',
    swift: 'supported',
    kotlin: 'not-supported',
  },
  { id: 'records', name: 'Records', swift: 'supported', kotlin: 'supported' },
  { id: 'enums', name: 'Enums', swift: 'supported', kotlin: 'supported' },
  { id: 'unions', name: 'Unions', swift: 'supported', kotlin: 'supported' },
  { id: 'byte-arrays', name: 'Byte arrays', swift: 'supported', kotlin: 'supported' },
  {
    id: 'array-buffers',
    name: 'Array buffers',
    swift: 'supported',
    kotlin: 'not-supported',
    note: 'in Kotlin, use a byte array',
  },
  { id: 'typed-arrays', name: 'Typed arrays', swift: 'supported', kotlin: 'supported' },
  {
    id: 'tuples',
    name: 'Tuples',
    swift: 'supported',
    kotlin: 'supported',
    note: 'in Kotlin, Pair and Triple, as arrays',
  },
  {
    id: 'closure-arguments',
    name: 'Closure arguments',
    swift: 'supported',
    kotlin: 'supported',
  },
  {
    id: 'javascript-values',
    name: 'JavaScript values as arguments',
    swift: 'supported',
    kotlin: 'supported',
  },
];

const STATUS_LABELS: Record<LanguageStatus, string> = {
  supported: 'Supported',
  'not-supported': 'Not supported yet',
};

/** Returns the label of a language status, for example "Not supported yet". */
export function getLanguageStatusLabel(status: LanguageStatus): string {
  return STATUS_LABELS[status];
}

export function getModulesV2Feature(id: string): ModulesV2Feature {
  const feature = modulesV2Features.find(feature => feature.id === id);
  if (!feature) {
    throw new Error(`Unknown Expo Modules API 2.0 feature: "${id}"`);
  }
  return feature;
}
