/**
 * I/O adapters: shell out to the `expo-modules-autolinking` CLI (module
 * resolution + provider generation) and to `swift package dump-package`.
 * RN invokes the plugin SYNCHRONOUSLY, so everything here blocks until the tool exits.
 */

'use strict';

const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const MAX_BUFFER = 64 * 1024 * 1024;

/** Locate the expo-modules-autolinking CLI (expo depends on it). */
function resolveAutolinkingBin() {
  return require.resolve('expo-modules-autolinking/bin/expo-modules-autolinking.js', {
    paths: [__dirname],
  });
}

function runAutolinking(appRoot, args) {
  return JSON.parse(
    execFileSync(process.execPath, [resolveAutolinkingBin(), ...args], {
      cwd: appRoot,
      encoding: 'utf8',
      maxBuffer: MAX_BUFFER,
    })
  );
}

/**
 * `resolve --platform apple --json`: {modules, extraDependencies, buildFromSource}, all
 * always arrays (older CLIs return the bare array). `buildFromSource` is the app's
 * autolinking option, read from the same output CocoaPods reads it from.
 *
 * `resolve` reads Podfile.properties.json from its project root, so `nativeRoot` (the
 * ios dir CocoaPods runs it from) is passed as `--project-root`. Modules still resolve
 * from the app's package.json, found by walking up from there.
 */
function resolveExpoModules(appRoot, nativeRoot) {
  const parsed = runAutolinking(appRoot, [
    'resolve',
    '--platform',
    'apple',
    '--json',
    '--strict-podfile-properties',
    '--project-root',
    nativeRoot,
  ]);
  if (Array.isArray(parsed)) {
    return { modules: parsed, extraDependencies: [], buildFromSource: [] };
  }
  return {
    modules: parsed.modules ?? [],
    extraDependencies: parsed.extraDependencies ?? [],
    buildFromSource: parsed.configuration?.buildFromSource ?? [],
  };
}

/** `prebuilt-metadata --json`: the same pod → package → product document `pod install` reads. */
function prebuiltMetadata(appRoot) {
  return runAutolinking(appRoot, ['prebuilt-metadata', '--json']);
}

/**
 * Generate ExpoModulesProvider.swift (the module registry) via the autolinking CLI.
 * Returns its absolute path for `generatedSources`, or null if generation produced nothing.
 * `generate-modules-provider` filters to an explicit allowlist (`--packages`); without it the
 * provider is empty, so pass every resolved module's package name.
 *
 * `--target-name` and `--podfile-properties-file-path` only have an effect together: inline
 * modules are registered by looking the target name up in the properties file.
 *
 * `swiftModuleNamesByPod` names the SwiftPM target of each pod that is not built as a target named
 * after the pod. Autolinking derives the Swift module name from it.
 */
function generateModulesProvider({
  appRoot,
  outDir,
  moduleNames,
  targetName = null,
  entitlementPath = null,
  podfilePropertiesPath = null,
  swiftModuleNamesByPod = new Map(),
}) {
  // `--packages` is variadic and the CLI rejects it without a value, so an app that
  // autolinks nothing (everything excluded) must not reach the generator at all.
  if (moduleNames.length === 0) return null;
  const bin = resolveAutolinkingBin();
  const target = path.join(outDir, 'ExpoModulesProvider.swift');
  fs.mkdirSync(outDir, { recursive: true });
  execFileSync(
    process.execPath,
    [
      bin,
      'generate-modules-provider',
      '--target',
      target,
      '--app-root',
      appRoot,
      '--platform',
      'apple',
      // The generated SwiftPM manifests target iOS only.
      '--target-platform',
      'ios',
      ...(targetName != null ? ['--target-name', targetName] : []),
      ...(entitlementPath != null ? ['--entitlement', entitlementPath] : []),
      ...(podfilePropertiesPath != null
        ? ['--podfile-properties-file-path', podfilePropertiesPath]
        : []),
      '--strict-podfile-properties',
      ...[...swiftModuleNamesByPod].flatMap(([podName, moduleName]) => [
        '--swift-module-name',
        `${podName}=${moduleName}`,
      ]),
      // Variadic: everything after it is read as a package name, so it goes last.
      '--packages',
      ...moduleNames,
    ],
    { cwd: appRoot, encoding: 'utf8', maxBuffer: MAX_BUFFER }
  );
  return fs.existsSync(target) ? target : null;
}

function dumpPackageEnv() {
  // Inside an Xcode build phase, SDKROOT points at the iOS/tvOS SDK, which
  // breaks `swift package` manifest compilation (it targets macOS but inherits
  // the iOS sysroot: "unable to load standard library for target
  // 'arm64-apple-macosx'"). Drop it so swiftpm picks the macOS SDK itself.
  const { SDKROOT: _sdkroot, ...env } = process.env;
  return env;
}

/** Raw `swift package dump-package` JSON for a module (parse it with parseDumpedManifest). */
function runDumpPackage(moduleRoot) {
  return execFileSync('swift', ['package', '--package-path', moduleRoot, 'dump-package'], {
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
    env: dumpPackageEnv(),
  });
}

/**
 * `runDumpPackage` for each of `moduleRoots`, run in parallel. Returns a Map from each root to
 * `{ json }`, or to `{ error }` with the `code`, `stderr` and `message` the dump failed with.
 * Returns an empty Map when the batch itself fails, so callers fall back to `runDumpPackage`.
 */
function runDumpPackages(moduleRoots) {
  if (moduleRoots.length === 0) return new Map();
  const result = spawnSync(process.execPath, [path.join(__dirname, 'dump-packages.js')], {
    input: JSON.stringify(moduleRoots),
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
    env: dumpPackageEnv(),
  });
  if (result.error != null || result.status !== 0) return new Map();
  try {
    return new Map(
      JSON.parse(result.stdout).map(({ root, json, error }) => [
        root,
        error == null ? { json } : { error: Object.assign(new Error(error.message), error) },
      ])
    );
  } catch {
    return new Map();
  }
}

module.exports = {
  resolveAutolinkingBin,
  resolveExpoModules,
  prebuiltMetadata,
  generateModulesProvider,
  runDumpPackage,
  runDumpPackages,
};
