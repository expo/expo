/**
 * The checks for one app Swift package entry. plugin.js runs them on the packages it reads from
 * ios/Podfile.properties.json, and expo-build-properties runs them on `ios.swiftPackages` before it
 * writes the packages there. Keep this module free of the other spm modules: expo-build-properties
 * loads it during prebuild.
 */

'use strict';

const path = require('path');

/**
 * The identity Swift Package Manager compares packages by, for a package URL or path, as
 * `swift package dump-package` reports it: the last `/`-separated component once one trailing
 * slash is dropped, without a lowercase `.git` suffix, in lowercase. The path of a `file://` URL
 * or an absolute path is normalized first, as SwiftPM does for a local package: `.` and `..`
 * segments are resolved and repeated and trailing slashes dropped. An scp-style URL without a
 * slash, such as `git@host:repo.git`, is not split at its colon. The result is in Unicode NFC,
 * because Swift compares strings by canonical equivalence, so SwiftPM treats two spellings of
 * "café" as one identity. `spmPackageIdentity` in manifests.js keeps the repository name's case
 * for the product references it names.
 */
function swiftPMIdentity(location) {
  const localPath = location.startsWith('file://') ? location.slice('file://'.length) : location;
  const normalized = localPath.startsWith('/') ? path.posix.resolve(localPath) : location;
  const trimmed = normalized.endsWith('/') ? normalized.slice(0, -1) : normalized;
  const lastComponent = trimmed.slice(trimmed.lastIndexOf('/') + 1);
  return (lastComponent.endsWith('.git') ? lastComponent.slice(0, -'.git'.length) : lastComponent)
    .toLowerCase()
    .normalize('NFC');
}

// The SemVer 2.0.0 regular expression from https://semver.org.
const EXACT_SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;
// React Native writes Swift package URLs and product names into Package.swift without escaping them.
const UNESCAPED_SWIFT_STRING = /^[^"\\\x00-\x1F\x7F-\x9F]+$/;
// Git's scp-like syntax, [user@]host:path: no `/` before the first `:`, and no `//` after it.
const SCP_STYLE_GIT_URL = /^[^/:]+:(?!\/\/).+$/;
const SWIFT_PACKAGE_KEYS = new Set(['url', 'version', 'products']);
const UNSAFE_CHARACTERS = 'a double quote, a backslash or a control character';
const EXACT_VERSION_REASON = 'React Native pins each Swift package to one exact version';

/** Why one `apple.swiftPackages` entry is unusable, or null when it is usable. */
function swiftPackageProblem(entry) {
  if (entry == null || typeof entry !== 'object' || Array.isArray(entry)) return 'is not an object';
  const unknownKey = Object.keys(entry).find((key) => !SWIFT_PACKAGE_KEYS.has(key));
  if (unknownKey != null) return `has the unknown key "${unknownKey}"`;
  if (typeof entry.url !== 'string' || entry.url.length === 0) return 'has no `url`';
  if (!UNESCAPED_SWIFT_STRING.test(entry.url)) {
    return `has a \`url\` that contains ${UNSAFE_CHARACTERS}`;
  }
  if (/\s/.test(entry.url)) {
    return `has the url ${JSON.stringify(entry.url)}, which contains whitespace`;
  }
  if (!SCP_STYLE_GIT_URL.test(entry.url) && !URL.canParse(entry.url)) {
    return `has the url ${JSON.stringify(entry.url)}, which is neither a URL such as "https://github.com/owner/repo.git" nor a Git SSH address such as "git@github.com:owner/repo.git"`;
  }
  if (swiftPMIdentity(entry.url) === '') {
    return `has the url ${JSON.stringify(entry.url)}, which ends without a package name`;
  }
  if (typeof entry.version !== 'string') {
    return `has no \`version\` string. ${EXACT_VERSION_REASON}`;
  }
  if (!EXACT_SEMVER.test(entry.version)) {
    return `has the version ${JSON.stringify(entry.version)}, which is not an exact version. ${EXACT_VERSION_REASON}`;
  }
  if (!Array.isArray(entry.products) || entry.products.length === 0) return 'lists no `products`';
  const isProductName = (product) =>
    typeof product === 'string' && UNESCAPED_SWIFT_STRING.test(product);
  if (!entry.products.every(isProductName)) {
    return `lists a product that is not a string, is empty, or contains ${UNSAFE_CHARACTERS}`;
  }
  return null;
}

module.exports = { swiftPMIdentity, swiftPackageProblem };
