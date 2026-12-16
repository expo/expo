import fs from 'node:fs';
import path from 'node:path';

/** @typedef {'skip' | 'if-published' | 'required'} PrebuildMode */

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string} packageName
 * @returns {{ ios: PrebuildMode, android: PrebuildMode }}
 */
export function getPrebuildModes(env, packageName) {
  if (env.EXPO_PUBLISH_SKIP_PREBUILDS !== '1') {
    return { ios: 'if-published', android: 'if-published' };
  }
  const iosPackages = (env.EXPO_PUBLISH_IOS_PREBUILD_PACKAGES ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  return { ios: iosPackages.includes(packageName) ? 'required' : 'skip', android: 'skip' };
}

export function readPackageName(packageRoot = process.cwd()) {
  return JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')).name;
}

/** @param {string} packageName */
export function missingIosPrebuildsError(packageName) {
  return new Error(
    `Cannot publish iOS prebuilds for ${packageName}. EXPO_PUBLISH_IOS_PREBUILD_PACKAGES lists it, ` +
      'but its spm.config.json is missing or does not set "publishPrebuilds": true. ' +
      `Set "publishPrebuilds": true in the spm.config.json of ${packageName}, ` +
      'or remove the package from EXPO_PUBLISH_IOS_PREBUILD_PACKAGES.'
  );
}
