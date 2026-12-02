/**
 * The test cases for bare-expo E2E testing. The Maestro flow is generated from this list
 * (see `createMaestroFlowAsync`), so adding or removing an entry is all that's needed; each
 * test must also be registered in `apps/test-suite/TestModules.ts` so the app can run it.
 * An entry is a test name, or `{ name, platforms }` for a test that runs only on the given
 * platforms (`'android'`, `'ios'`).
 */
const TESTS = [
  'AppMetrics',
  'Basic',
  // 'Asset',
  // 'FileSystem',
  // 'Font',
  // 'Blur',
  // 'LinearGradient',
  'Constants',
  // 'Contacts',
  'Crypto',
  'CryptoAES',
  // 'GLView',
  'Haptics',
  'Image',
  'ImageManipulator',
  'Localization',
  // 'SecureStore',
  // 'Segment',
  'SQLite',
  'KeepAwake',
  // 'Audio',
  'FileSystem',
  'Fetch',
  // `TestModules.ts` registers it only on iOS.
  { name: 'Worklets', platforms: ['ios'] },
];

module.exports = { TESTS };
