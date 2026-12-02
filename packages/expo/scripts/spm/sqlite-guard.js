/**
 * The Podfile properties ExpoSQLite.podspec reads to change how SQLite is compiled. expo-sqlite's
 * checked-in Package.swift cannot read them, so SwiftPM always builds plain SQLite with the
 * podspec's default flags. A property that would change the stored data fails the sync; one that
 * only changes the binary is a warning.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const { pluginError, rerunSpmUpdate } = require('./diagnostics');

const PACKAGE = 'expo-sqlite';
const WARNING = '[expo-spm-plugin] WARNING:';

function guardSQLiteProperties({ podfileProperties, autolinkedPackages }) {
  if (!autolinkedPackages.has(PACKAGE)) return;
  // Compared as strings, as ExpoSQLite.podspec compares them.
  const property = (name) => podfileProperties[`expo.sqlite.${name}`];

  const refusals = [];
  if (property('useSQLCipher') === 'true') {
    refusals.push({
      name: 'expo.sqlite.useSQLCipher',
      reason:
        'Swift Package Manager builds expo-sqlite with plain SQLite, not SQLCipher. `PRAGMA key` then has no effect, and the app stores its data unencrypted with no error.',
    });
  }
  const customBuildFlags = property('customBuildFlags');
  if (typeof customBuildFlags === 'string' && customBuildFlags.trim() !== '') {
    refusals.push({
      name: 'expo.sqlite.customBuildFlags',
      reason: `Swift Package Manager cannot pass build flags to expo-sqlite, so the flags \`${customBuildFlags}\` would be dropped with no error.`,
    });
  }
  if (refusals.length > 0) {
    const names = refusals.map(({ name }) => `\`${name}\``).join(' and ');
    throw pluginError({
      what: `expo-sqlite cannot be built with Swift Package Manager, because Podfile.properties.json sets ${names}.`,
      why: refusals.map(({ reason }) => reason).join(' '),
      how: `Build this app with CocoaPods, or remove ${names} from ios/Podfile.properties.json (and the matching option of the expo-sqlite config plugin). ${rerunSpmUpdate()}`,
    });
  }

  if (property('enableFTS') === 'false') {
    console.warn(
      `${WARNING} Podfile.properties.json sets \`expo.sqlite.enableFTS\` to "false", but Swift Package Manager builds expo-sqlite with full-text search (FTS3, FTS4 and FTS5) on. To leave full-text search out, build this app with CocoaPods. Otherwise, remove the property.`
    );
  }
  if (property('withSQLiteVecExtension') === 'true') {
    console.warn(
      `${WARNING} Podfile.properties.json sets \`expo.sqlite.withSQLiteVecExtension\` to "true", but Swift Package Manager does not link the sqlite-vec extension into expo-sqlite, so the app cannot load it. To use sqlite-vec, build this app with CocoaPods. Otherwise, remove the property.`
    );
  }
}

/**
 * `guardSQLiteProperties` for a sync that generates its packages in `outDir`. When it refuses,
 * it first removes the expo-sqlite package the last good sync linked: React Native's Xcode sync
 * phase only warns about a failed sync and builds with the packages already generated, which
 * would build plain SQLite again. Without the link, the build fails at package resolution.
 */
function guardSQLiteSync(inputs, outDir) {
  try {
    guardSQLiteProperties(inputs);
  } catch (error) {
    removeDirectPackageLink(outDir, PACKAGE);
    throw error;
  }
}

function removeDirectPackageLink(outDir, packageName) {
  fs.rmSync(path.join(outDir, 'direct', packageName), { recursive: true, force: true });
}

module.exports = { guardSQLiteProperties, guardSQLiteSync, removeDirectPackageLink };
