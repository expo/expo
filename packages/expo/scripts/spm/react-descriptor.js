/**
 * Rendering helpers for React's SwiftPM wiring, derived from `context.react`
 * (the ReactDescriptor RN passes). Pure string producers — no I/O — so the
 * generated Package.swift fragments are unit-testable.
 */

'use strict';

const path = require('path');

// React Native's names for packages its sync declares (react-native scripts/spm/spm-utils.js).
const REACT_NATIVE_PACKAGE = 'ReactNative';
const REACT_CODEGEN_PACKAGE = 'React-GeneratedCode';
const AUTOLINKED_PACKAGE = 'Autolinked';

/** Render the React package ref (ReactDescriptor.packageRef) as a Package.swift `.package(...)`. */
function reactPackageDependency(react) {
  const ref = react.packageRef;
  if (ref.url != null) {
    return `.package(url: "${ref.url}", exact: "${ref.version}")`;
  }
  return `.package(name: "${ref.name}", path: "${ref.path}")`;
}

/** Render the React product set (ReactDescriptor.products) as target `.product(...)` deps. */
function reactProductDependencies(react) {
  return react.products.map((p) => `.product(name: "${p.name}", package: "${p.package}")`);
}

/**
 * Package `.package(...)` declarations for EVERY package referenced by the React products —
 * `packageRef` covers "ReactNative", but some products (ReactAppHeaders) live in the separate,
 * per-app "React-GeneratedCode" package, which the ReactDescriptor doesn't hand us a ref for.
 * Its location is RN's convention: `<outputDir>/../ios` (the codegen package). We derive it here.
 */
function reactPackageDeclarations(react, codegenPkgPath) {
  const decls = [reactPackageDependency(react)];
  const packages = new Set(react.products.map((p) => p.package));
  if (packages.has(REACT_CODEGEN_PACKAGE) && codegenPkgPath != null) {
    decls.push(`.package(name: "${REACT_CODEGEN_PACKAGE}", path: "${codegenPkgPath}")`);
  }
  return decls;
}

/**
 * The packages React Native's sync declares besides `packageRef`. generate-spm-autolinking.js puts
 * Autolinked in the output folder, and React-GeneratedCode at `<outputDir>/../ios` for Autolinked
 * and at `<appRoot>/build/generated/ios` for each library package it generates.
 * generate-spm-xcodeproj.js references Autolinked, React-GeneratedCode and, unless React Native is
 * a remote package, ReactNative from the app's Xcode project at fixed folders under
 * `<appRoot>/build`, whatever `--output` and `--xcframeworks-path` say. None of these folders need
 * exist for React Native to declare it. Returns `{ name, path }` for each, with `xcframeworks` set
 * on ReactNative, the package of React Native's xcframeworks.
 *
 * @param outputDir, `appRoot` and `react` as React Native passes them in the plugin context.
 */
function reactNativeSyncPackages({ outputDir, appRoot, react }) {
  const buildDir = path.join(appRoot, 'build');
  return [
    { name: AUTOLINKED_PACKAGE, path: outputDir },
    { name: AUTOLINKED_PACKAGE, path: path.join(buildDir, 'generated', 'autolinking') },
    { name: REACT_CODEGEN_PACKAGE, path: path.join(outputDir, '..', 'ios') },
    { name: REACT_CODEGEN_PACKAGE, path: path.join(buildDir, 'generated', 'ios') },
    ...(react?.packageRef.url == null
      ? [
          {
            name: REACT_NATIVE_PACKAGE,
            path: path.join(buildDir, 'xcframeworks'),
            xcframeworks: true,
          },
        ]
      : []),
  ];
}

module.exports = {
  reactPackageDependency,
  reactProductDependencies,
  reactPackageDeclarations,
  reactNativeSyncPackages,
};
