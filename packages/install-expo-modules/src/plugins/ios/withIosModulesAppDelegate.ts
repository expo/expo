import type { ConfigPlugin } from '@expo/config-plugins';
import { IOSConfig, withAppDelegate, withDangerousMod } from '@expo/config-plugins';
import {
  addObjcImports,
  addSwiftImports,
  insertContentsInsideObjcFunctionBlock,
  insertContentsInsideSwiftFunctionBlock,
} from '@expo/config-plugins/build/ios/codeMod';
import { findMatchingBracketPosition } from '@expo/config-plugins/build/utils/matchBrackets';
import fs from 'fs';
import path from 'node:path';
import semver from 'semver';

import {
  getDesignatedSwiftBridgingHeaderFileReference,
  withXCParseXcodeProject,
} from './withXCParseXcodeProject';

export const withIosModulesAppDelegate: ConfigPlugin = (config) => {
  return withAppDelegate(config, (config) => {
    config.modResults.contents = ['objc', 'objcpp'].includes(config.modResults.language)
      ? updateModulesAppDelegateObjcImpl(config.modResults.contents, config.sdkVersion)
      : updateModulesAppDelegateSwift(config.modResults.contents, config.sdkVersion);
    return config;
  });
};

export const withIosModulesAppDelegateObjcHeader: ConfigPlugin = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      try {
        const appDelegateObjcHeaderPath = IOSConfig.Paths.getAppDelegateObjcHeaderFilePath(
          config.modRequest.projectRoot
        );
        let contents = await fs.promises.readFile(appDelegateObjcHeaderPath, 'utf8');
        contents = updateModulesAppDelegateObjcHeader(contents, config.sdkVersion);
        await fs.promises.writeFile(appDelegateObjcHeaderPath, contents);
      } catch {}
      return config;
    },
  ]);
};

export const withIosModulesSwiftBridgingHeader: ConfigPlugin = (config) => {
  return withXCParseXcodeProject(config, async (config) => {
    const bridgingHeaderFileName = getDesignatedSwiftBridgingHeaderFileReference(config.modResults);
    if (!bridgingHeaderFileName) {
      return config;
    }

    const bridgingHeaderFilePath = path.resolve(
      config.modRequest.projectRoot,
      'ios',
      bridgingHeaderFileName.replace(/['"]/g, '')
    );
    if (!fs.existsSync(bridgingHeaderFilePath)) {
      return config;
    }
    let contents = await fs.promises.readFile(bridgingHeaderFilePath, 'utf8');

    if (!contents.match(/^#import\s+<Expo\/Expo\.h>\s*$/m)) {
      contents = addObjcImports(contents, ['<Expo/Expo.h>']);
    }

    await fs.promises.writeFile(bridgingHeaderFilePath, contents);
    return config;
  });
};

export function updateModulesAppDelegateObjcImpl(
  contents: string,
  sdkVersion: string | undefined
): string {
  // application:didFinishLaunchingWithOptions:
  const superDidFinishLaunchingWithOptionsCode =
    '[super application:application didFinishLaunchingWithOptions:launchOptions];';
  if (!contents.includes(` ${superDidFinishLaunchingWithOptionsCode}`)) {
    contents = insertContentsInsideObjcFunctionBlock(
      contents,
      'application:didFinishLaunchingWithOptions:',
      superDidFinishLaunchingWithOptionsCode,
      { position: 'tailBeforeLastReturn' }
    );
  }

  // ExpoReactDelegate
  if (sdkVersion && semver.gte(sdkVersion, '44.0.0')) {
    contents = contents.replace(
      /\[\[RCTBridge alloc\] initWithDelegate:/g,
      '[self.reactDelegate createBridgeWithDelegate:'
    );
    contents = contents.replace(
      /\[\[RCTRootView alloc\] initWithBridge:/g,
      '[self.reactDelegate createRootViewWithBridge:'
    );
    contents = contents.replace(/\bRCTAppSetupDefaultRootView\((.+)\)/g, (match, group) => {
      const [bridge, moduleName, initProps] = group.split(',').map((s: string) => s.trim());
      return `[self.reactDelegate createRootViewWithBridge:${bridge} moduleName:${moduleName} initialProperties:${initProps}]`;
    });
    contents = contents.replace(
      /\[UIViewController new\]/g,
      '[self.reactDelegate createRootViewController]'
    );
  }

  return contents;
}

export function updateModulesAppDelegateObjcHeader(
  contents: string,
  sdkVersion: string | undefined
): string {
  // Add imports if needed
  if (!contents.match(/^#import\s+<Expo\/Expo\.h>\s*$/m)) {
    contents = addObjcImports(contents, ['<Expo/Expo.h>']);
  }

  // Replace parent class if needed
  contents = contents.replace(
    /^(\s*@interface\s+AppDelegate\s+:\s+)RCTAppDelegate$/m,
    '$1EXAppDelegateWrapper'
  ); // react-native@>=0.71.0

  contents = contents.replace(
    /^(\s*@interface\s+AppDelegate\s+:\s+)UIResponder(\s+.+)$/m,
    '$1EXAppDelegateWrapper$2'
  ); // react-native@<0.71.0

  return contents;
}

export function assertNoLegacySourceUrl(
  contents: string,
  sdkVersion: string | undefined,
  fileName = 'AppDelegate.swift'
): void {
  if (!sdkVersion || semver.lt(sdkVersion, '59.0.0')) {
    return;
  }

  const legacySourceUrl = contents.match(
    /^(?:(?!\/\/)[^\n])*\bfunc\s+sourceURL\s*\(\s*for\s+\w+\s*:\s*(?:React\.)?RCTBridge\b/m
  );
  if (legacySourceUrl) {
    const line = contents.slice(0, legacySourceUrl.index).split('\n').length;
    throw new Error(
      `Cannot install Expo modules because ${fileName} contains the legacy sourceURL(for:) method at line ${line}. SDK 59 and later require bundleURL() instead. Remove sourceURL(for:), including any attached annotations such as @objc. If it contains custom bundle selection, move that logic to bundleURL() first. Then run install-expo-modules again.`
    );
  }
}

export function updateModulesAppDelegateSwift(
  contents: string,
  sdkVersion: string | undefined
): string {
  if (sdkVersion) {
    if (semver.lt(sdkVersion, '52.0.0')) {
      return updateModulesAppDelegateSwiftLegacy(contents, sdkVersion);
    }
    if (semver.lt(sdkVersion, '53.0.0')) {
      return updateModulesAppDelegateSwiftSdk52(contents, sdkVersion);
    }
  }

  // Add imports if needed.
  // SDK 55+ uses `internal import` to match ExpoModulesProvider.swift (Swift 6 compatibility).
  const useInternalImport = sdkVersion && semver.gte(sdkVersion, '55.0.0');
  if (!contents.match(/^(internal\s+)?import\s+Expo\s*$/m)) {
    contents = addSwiftImports(contents, ['Expo']);
    if (useInternalImport) {
      contents = contents.replace(/^import Expo$/m, 'internal import Expo');
    }
  }

  const reactNativeSuperclass =
    /^(class\s+AppDelegate\s*:\s*)UIResponder,\s*UIApplicationDelegate(\W+)/m;
  if (reactNativeSuperclass.test(contents)) {
    contents = contents.replace(reactNativeSuperclass, '$1ExpoAppDelegate$2');
    contents = updateSwiftLaunchMethod(contents);
  }

  // Use Expo classes
  contents = contents.replace(/\b(RCTReactNativeFactory)(\()/, 'ExpoReactNativeFactory$2');
  contents = contents.replace(
    /(\b(?:class\s+\w+\s*:|typealias\s+\w+\s*=)\s*)RCTDefaultReactNativeFactoryDelegate\b/,
    '$1ExpoReactNativeFactoryDelegate'
  );
  // SDK 59 and later keep no sourceURL(for:) method. `runAsync` rejects a legacy one with
  // `assertNoLegacySourceUrl` before any mod runs, so this transform does not check again.
  if (!sdkVersion || semver.lt(sdkVersion, '59.0.0')) {
    contents = contents.replace(
      /(\boverride.*\ssourceURL\(.*\{[\s\S]+?)(\s+)self\.bundleURL\(\)/m,
      '$1$2bridge.bundleURL ?? bundleURL()'
    );
  }
  if (sdkVersion && semver.gte(sdkVersion, '58.0.0')) {
    contents = updateModulesAppDelegateSwiftSceneLifecycle(contents);
  }

  return contents;
}

function updateSwiftLaunchMethod(contents: string): string {
  const declaration =
    /\bfunc\s+application\(\s*_\s+application\s*:\s*(?:UIKit\.)?UIApplication\s*,\s*didFinishLaunchingWithOptions\s+launchOptions\b[^{]*\{/.exec(
      contents
    );
  if (!declaration) {
    return contents;
  }
  const start = declaration.index + declaration[0].length - 1;
  const end = findMatchingBracketPosition(contents, '{', start);
  if (end < 0) {
    return contents;
  }
  const body = contents
    .slice(start, end)
    .replace(
      /\breturn true\b(?=(?:\s|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/)*$)/,
      'return super.application(application, didFinishLaunchingWithOptions: launchOptions)'
    );
  return (
    contents.slice(0, declaration.index) +
    'override ' +
    declaration[0].slice(0, -1) +
    body +
    contents.slice(end)
  );
}

/**
 * SDK 58+ starts React Native from `ExpoAppSceneDelegate`, so the app delegate only creates the factory.
 */
function updateModulesAppDelegateSwiftSceneLifecycle(contents: string): string {
  const startReactNativeRegExp =
    /^[ \t]*factory\.startReactNative\(\s*withModuleName:\s*"([^"]+)"[\s\S]*?\n[ \t]*\)\n\n?/m;
  const moduleName = contents.match(startReactNativeRegExp)?.[1];
  if (!moduleName) {
    return contents;
  }

  contents = contents.replace(startReactNativeRegExp, '');
  contents = contents.replace(
    /^[ \t]*window = UIWindow\(frame: UIScreen\.main\.bounds\)\n\n?/m,
    ''
  );

  if (!contents.match(/\bExpoReactNativeFactoryProvider\b/)) {
    contents = contents.replace(
      /^(class\s+AppDelegate\s*:\s*ExpoAppDelegate)(\s*\{)/m,
      '$1, ExpoReactNativeFactoryProvider$2'
    );
  }

  if (!contents.match(/\breactNativeFactoryModuleName\b/)) {
    contents = contents.replace(
      /^([ \t]*)(var reactNativeFactory: RCTReactNativeFactory\?\n)/m,
      `$1$2$1let reactNativeFactoryModuleName = "${moduleName}"\n`
    );
  }

  return contents;
}

function updateModulesAppDelegateSwiftSdk52(
  contents: string,
  sdkVersion: string | undefined
): string {
  // Add imports if needed
  if (!contents.match(/^import\s+Expo\s*$/m)) {
    contents = addSwiftImports(contents, ['Expo']);
  }
  // SDK 52 serves ExpoAppDelegate from ExpoModulesCore. We also need to import it.
  if (!contents.match(/^import\s+ExpoModulesCore\s*$/m)) {
    contents = addSwiftImports(contents, ['ExpoModulesCore']);
  }

  // Replace superclass with ExpoAppDelegate
  contents = contents.replace(
    /^(class\s+AppDelegate\s*:\s*)RCTAppDelegate(\W+)/m,
    '$1ExpoAppDelegate$2'
  );

  return contents;
}

function updateModulesAppDelegateSwiftLegacy(
  contents: string,
  sdkVersion: string | undefined
): string {
  // Replace superclass with AppDelegateWrapper
  contents = contents.replace(
    /^(class\s+AppDelegate\s*:\s*)NSObject,\s*UIApplicationDelegate(\W+)/m,
    '$1AppDelegateWrapper$2'
  );

  // application:didFinishLaunchingWithOptions:
  const superDidFinishLaunchingWithOptionsCode =
    'super.application(application, didFinishLaunchingWithOptions: launchOptions)';
  if (!contents.includes(` ${superDidFinishLaunchingWithOptionsCode}`)) {
    contents = insertContentsInsideSwiftFunctionBlock(
      contents,
      'application(_:didFinishLaunchingWithOptions:)',
      superDidFinishLaunchingWithOptionsCode,
      { position: 'tailBeforeLastReturn', indent: 4 }
    );
  }

  // ExpoReactDelegate
  if (sdkVersion && semver.gte(sdkVersion, '44.0.0')) {
    contents = contents.replace(/\bRCTBridge\(delegate:/g, 'reactDelegate.createBridge(delegate:');
    contents = contents.replace(/\bRCTRootView\(bridge:/g, 'reactDelegate.createRootView(bridge:');
    contents = contents.replace(
      /\bUIViewController\(\)/g,
      'reactDelegate.createRootViewController()'
    );
  }

  return contents;
}
