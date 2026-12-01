/**
 * The Podfile properties of ExpoSQLite.podspec under Swift Package Manager. The ExpoSQLiteConfig
 * settings package carries them into the build. This module warns about the properties it cannot
 * honor, and fails the sync when SQLCipher is on but expo-sqlite is built without that package.
 * The warnings are printed here, not where the package is generated: the plugin calls this once
 * a sync, but can generate the package in more than one round.
 */

'use strict';

const { BUILD_FROM_SOURCE_OPTION, pluginError, rerunSpmUpdate } = require('./diagnostics');
const { expoSQLiteConfig } = require('./settings-packages');

const PACKAGE = 'expo-sqlite';
const SETTINGS_PACKAGE = 'ExpoSQLiteConfig';
const WARNING = '[expo-spm-plugin] WARNING:';

const UPDATE_EXPO_SQLITE =
  'Update expo-sqlite to the version that matches expo with `npx expo install --fix`, or build this app with CocoaPods.';

/** Why expo-sqlite builds plain SQLite, and what to do, by how the sync links it. */
const PLAIN_SQLITE_ROUTES = {
  precompiled: {
    why: 'expo-sqlite is linked as a precompiled artifact, which is built with plain SQLite.',
    how: `Add "expo-sqlite" to ${BUILD_FROM_SOURCE_OPTION} to build it from source, remove the local precompiled expo-sqlite artifact, or build this app with CocoaPods.`,
  },
  manifest: {
    why: `The Package.swift of the installed expo-sqlite does not depend on ${SETTINGS_PACKAGE}, the package that carries the SQLCipher defines, so expo-sqlite is built with plain SQLite.`,
    how: UPDATE_EXPO_SQLITE,
  },
  unlinked: {
    why: `expo-sqlite is not built from its own Package.swift in this sync, so no ${SETTINGS_PACKAGE} carries the SQLCipher defines into its build.`,
    how: UPDATE_EXPO_SQLITE,
  },
};

function warnSQLiteProperties(inputs) {
  const { podfileProperties, autolinkedPackages } = inputs;
  if (!autolinkedPackages.has(PACKAGE)) return;
  for (const warning of expoSQLiteConfig(inputs).warnings) {
    console.warn(`${WARNING} ${warning}`);
  }
  // Compared as a string, as ExpoSQLite.podspec compares it.
  if (podfileProperties['expo.sqlite.withSQLiteVecExtension'] === 'true') {
    console.warn(
      `${WARNING} Podfile.properties.json sets \`expo.sqlite.withSQLiteVecExtension\` to "true", but Swift Package Manager does not link the sqlite-vec extension into expo-sqlite, so the app cannot load it. To use sqlite-vec, build this app with CocoaPods. Otherwise, remove the property.`
    );
  }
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
  const sqlite = linked.find(({ identity }) => identity.packageName === PACKAGE);
  if (sqlite?.settingsPackages?.includes(SETTINGS_PACKAGE)) return;
  const route = PLAIN_SQLITE_ROUTES[sqlite?.linkedAs] ?? PLAIN_SQLITE_ROUTES.unlinked;
  throw pluginError({
    what: 'expo-sqlite cannot be built with SQLCipher, which `expo.sqlite.useSQLCipher` in Podfile.properties.json turns on.',
    why: `${route.why} \`PRAGMA key\` would then succeed, and the app would store its data unencrypted with no error.`,
    how: `${route.how} ${rerunSpmUpdate()}`,
  });
}

module.exports = { guardSQLCipherBuild, warnSQLiteProperties };
