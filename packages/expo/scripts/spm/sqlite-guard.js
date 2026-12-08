/**
 * The Podfile properties of ExpoSQLite.podspec under Swift Package Manager. The ExpoSQLiteConfig
 * settings package carries them into the build. This module warns about the properties it cannot
 * honor, and fails the sync when SQLCipher is on but expo-sqlite is built without that package.
 * The warnings are reported here, not where the package is generated: the plugin calls this once
 * a sync, but can generate the package in more than one round.
 */

'use strict';

const {
  BUILD_FROM_SOURCE_OPTION,
  immediateDiagnostics,
  pluginError,
  rerunSpmUpdate,
} = require('./diagnostics');
const { expoSQLiteConfig } = require('./settings-packages');

const PACKAGE = 'expo-sqlite';
const SETTINGS_PACKAGE = 'ExpoSQLiteConfig';
const VEC_PRODUCT = 'ExpoSQLiteVec';

const UPDATE_EXPO_SQLITE =
  'Update expo-sqlite to the version that matches expo with `npx expo install --fix`, or build this app with CocoaPods.';

/**
 * Why expo-sqlite is built without ExpoSQLiteConfig or its ExpoSQLiteVec product, and what to do,
 * by how the sync links it: `why` it builds plain SQLite, and `vecWhy` it does not link sqlite-vec.
 */
const PLAIN_SQLITE_ROUTES = {
  precompiled: {
    why: 'expo-sqlite is linked as a precompiled artifact, which is built with plain SQLite.',
    vecWhy: 'expo-sqlite is linked as a precompiled artifact, which does not link sqlite-vec.',
    how: `Add "expo-sqlite" to ${BUILD_FROM_SOURCE_OPTION} to build it from source, remove the local precompiled expo-sqlite artifact, or build this app with CocoaPods.`,
  },
  manifest: {
    why: `The Package.swift of the installed expo-sqlite does not depend on ${SETTINGS_PACKAGE}, the package that carries the SQLCipher defines, so expo-sqlite is built with plain SQLite.`,
    vecWhy: `The Package.swift of the installed expo-sqlite does not declare the ${VEC_PRODUCT} product, which links sqlite-vec.`,
    how: UPDATE_EXPO_SQLITE,
  },
  unlinked: {
    why: `expo-sqlite is not built from its own Package.swift in this sync, so no ${SETTINGS_PACKAGE} carries the SQLCipher defines into its build.`,
    vecWhy: `expo-sqlite is not built from its own Package.swift in this sync, so the app does not link its ${VEC_PRODUCT} product.`,
    how: UPDATE_EXPO_SQLITE,
  },
};

/** @param diagnostics where the warnings go; they print at once when omitted. */
function warnSQLiteProperties(inputs, diagnostics = immediateDiagnostics) {
  const { autolinkedPackages } = inputs;
  if (!autolinkedPackages.has(PACKAGE)) return;
  for (const warning of expoSQLiteConfig(inputs).warnings) {
    diagnostics.warning({ what: warning });
  }
}

/**
 * expo-sqlite's record in `linked`, or undefined when the sync does not link it, and its route
 * as PLAIN_SQLITE_ROUTES describes it.
 */
function linkedSQLite(linked) {
  const sqlite = linked.find(({ identity }) => identity.packageName === PACKAGE);
  return { sqlite, route: PLAIN_SQLITE_ROUTES[sqlite?.linkedAs] ?? PLAIN_SQLITE_ROUTES.unlinked };
}

/**
 * Warns when `expo.sqlite.withSQLiteVecExtension` is "true" and the sync does not link
 * expo-sqlite's ExpoSQLiteVec product, which links sqlite-vec into the app.
 *
 * @param linked `{ identity, linkedAs, emission }` for each module the sync links.
 * @param productDependencies the products the app links, after `autolinkWhen` gating.
 * @param diagnostics where the warning goes; it prints at once when omitted.
 */
function warnUnlinkedSQLiteVec(
  { podfileProperties, autolinkedPackages },
  linked,
  productDependencies,
  diagnostics = immediateDiagnostics
) {
  // Compared as a string, as ExpoSQLite.podspec compares it.
  if (
    !autolinkedPackages.has(PACKAGE) ||
    podfileProperties['expo.sqlite.withSQLiteVecExtension'] !== 'true'
  ) {
    return;
  }
  if (productDependencies.some(({ name }) => name === VEC_PRODUCT)) return;
  const { sqlite, route } = linkedSQLite(linked);
  const why = sqlite?.emission?.productDeps.some(({ name }) => name === VEC_PRODUCT)
    ? `The spm.config.json of the installed expo-sqlite gates its ${VEC_PRODUCT} product on a different autolinkWhen condition, so the sync leaves the product out.`
    : route.vecWhy;
  diagnostics.warning({
    what: 'Podfile.properties.json sets `expo.sqlite.withSQLiteVecExtension` to "true", but the app cannot load the sqlite-vec extension.',
    why,
    next: `${route.how} ${rerunSpmUpdate()} If the app does not use sqlite-vec, remove the property.`,
  });
}

/**
 * Fails the sync when `expo.sqlite.useSQLCipher` is "true" and expo-sqlite is not built from a
 * manifest that depends on ExpoSQLiteConfig. Any other route builds plain SQLite: `PRAGMA key`
 * then succeeds, and the app stores its data unencrypted with no error.
 *
 * @param linked `{ identity, linkedAs, settingsPackages }` for each module the sync links.
 */
function guardSQLCipherBuild({ podfileProperties, autolinkedPackages }, linked) {
  if (
    !autolinkedPackages.has(PACKAGE) ||
    podfileProperties['expo.sqlite.useSQLCipher'] !== 'true'
  ) {
    return;
  }
  const { sqlite, route } = linkedSQLite(linked);
  if (sqlite?.settingsPackages?.includes(SETTINGS_PACKAGE)) return;
  throw pluginError({
    what: 'expo-sqlite cannot be built with SQLCipher, which `expo.sqlite.useSQLCipher` in Podfile.properties.json turns on.',
    why: `${route.why} \`PRAGMA key\` would then succeed, and the app would store its data unencrypted with no error.`,
    how: `${route.how} ${rerunSpmUpdate()}`,
  });
}

module.exports = { guardSQLCipherBuild, warnSQLiteProperties, warnUnlinkedSQLiteVec };
