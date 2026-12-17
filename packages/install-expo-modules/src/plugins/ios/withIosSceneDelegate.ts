import type { ConfigPlugin, InfoPlist } from '@expo/config-plugins';
import { IOSConfig, withDangerousMod, withInfoPlist, withPlugins } from '@expo/config-plugins';
import spawnAsync from '@expo/spawn-async';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { PBXBuildFile, PBXFileReference, PBXFrameworksBuildPhase, PBXGroup } from 'xcparse';
import { ISA } from 'xcparse';

import type { XCParseXcodeProject } from './withXCParseXcodeProject';
import { withXCParseXcodeProject } from './withXCParseXcodeProject';

type PBXSourcesBuildPhase = Omit<PBXFrameworksBuildPhase, 'isa'> & {
  isa: ISA.PBXSourcesBuildPhase;
};

const SCENE_DELEGATE_FILE_NAME = 'SceneDelegate.swift';

export function getSceneDelegatePath(appDelegatePath: string): string {
  return path.join(path.dirname(appDelegatePath), SCENE_DELEGATE_FILE_NAME);
}

const SCENE_DELEGATE_CONTENTS = `internal import Expo

@objc(SceneDelegate)
class SceneDelegate: ExpoAppSceneDelegate {
}
`;

/** `template/ios/HelloWorld/SceneDelegate.swift` from react-native-community/template 0.88-stable. */
const REACT_NATIVE_SCENE_DELEGATE_TEMPLATE = `import React
import React_RCTAppDelegate
import ReactAppDependencyProvider
import UIKit

class SceneDelegate: RCTDefaultReactNativeFactoryDelegate, UIWindowSceneDelegate {
  var window: UIWindow?
  var reactNativeFactory: RCTReactNativeFactory?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene else {
      return
    }

    dependencyProvider = RCTAppDependencyProvider()
    reactNativeFactory = RCTReactNativeFactory(delegate: self)
    window = UIWindow(windowScene: windowScene)

    #if DEBUG
    let devMenuConfiguration = RCTDevMenuConfiguration(
      devMenuEnabled: true,
      shakeGestureEnabled: true,
      keyboardShortcutsEnabled: true
    )
    reactNativeFactory?.devMenuConfiguration = devMenuConfiguration
    #endif

    reactNativeFactory?.startReactNative(
      withModuleName: "HelloWorld",
      in: window,
      connectionOptions: connectionOptions
    )
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    RCTLinkingManager.scene(scene, openURLContexts: URLContexts)
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    RCTLinkingManager.scene(scene, continue: userActivity)
  }

  override func bundleURL() -> URL? {
    #if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
    #else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
    #endif
  }
}
`;

const REACT_NATIVE_APP_DELEGATE_TEMPLATE = `import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    true
  }
}
`;

export const withIosSceneDelegate: ConfigPlugin = (config) => {
  return withPlugins(config, [
    withSceneDelegateFile,
    withSceneDelegateXcodeProject,
    withSceneManifest,
  ]);
};

const withSceneDelegateFile: ConfigPlugin = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const appDelegatePath = IOSConfig.Paths.getAppDelegateFilePath(config.modRequest.projectRoot);
      if (appDelegatePath.endsWith('.swift')) {
        await migrateSceneDelegateLayoutAsync(appDelegatePath);
      }
      await writeSceneDelegateFileAsync(getSceneDelegatePath(appDelegatePath));
      return config;
    },
  ]);
};

const withSceneDelegateXcodeProject: ConfigPlugin = (config) => {
  return withXCParseXcodeProject(config, (config) => {
    config.modResults = addSceneDelegateToXcodeProject(config.modResults);
    return config;
  });
};

const withSceneManifest: ConfigPlugin = (config) => {
  return withInfoPlist(config, (config) => {
    config.modResults = setSceneManifest(config.modResults);
    return config;
  });
};

export async function writeSceneDelegateFileAsync(filePath: string): Promise<void> {
  if (fs.existsSync(filePath)) {
    return;
  }
  await fs.promises.writeFile(filePath, SCENE_DELEGATE_CONTENTS);
}

export async function migrateSceneDelegateLayoutAsync(appDelegatePath: string): Promise<void> {
  const sceneDelegatePath = getSceneDelegatePath(appDelegatePath);
  const appDelegate = await fs.promises.readFile(appDelegatePath, 'utf8');
  const migrated = migrateSceneDelegateLayout({
    appDelegate,
    sceneDelegate: fs.existsSync(sceneDelegatePath)
      ? await fs.promises.readFile(sceneDelegatePath, 'utf8')
      : null,
  });
  if (!migrated) {
    return;
  }
  const temporaryFiles = new Set<string>();
  const cleanup = () => [...temporaryFiles].map(removeTemporaryDelegate);
  async function stage(filePath: string, contents: string) {
    const target = await fs.promises.realpath(filePath);
    await fs.promises.access(target, fs.constants.W_OK);
    const temporary = `${target}.${crypto.randomUUID()}.tmp`;
    temporaryFiles.add(temporary);
    await copyDelegateFile(target, temporary);
    await fs.promises.writeFile(temporary, contents);
    return { target, temporary };
  }

  try {
    const scene = await stage(sceneDelegatePath, migrated.sceneDelegate);
    if (appDelegate === migrated.appDelegate) {
      await fs.promises.rename(scene.temporary, scene.target);
    } else {
      const app = await stage(appDelegatePath, migrated.appDelegate);
      const backup = `${app.temporary}.backup`;
      temporaryFiles.add(backup);
      await copyDelegateFile(app.target, backup);
      await fs.promises.rename(app.temporary, app.target);
      try {
        await fs.promises.rename(scene.temporary, scene.target);
      } catch (error) {
        try {
          await fs.promises.rename(backup, app.target);
        } catch (rollbackError) {
          temporaryFiles.delete(backup);
          throw new AggregateError(
            [error, rollbackError],
            `Could not replace SceneDelegate.swift or restore AppDelegate.swift. Restore AppDelegate.swift from ${backup}. ${error}. ${rollbackError}.`
          );
        }
        throw error;
      }
    }
  } catch (error) {
    await Promise.allSettled(cleanup());
    throw error;
  }
  await Promise.all(cleanup());
}

async function copyDelegateFile(source: string, destination: string): Promise<void> {
  if (process.platform === 'win32') {
    await fs.promises.copyFile(source, destination);
    return;
  }
  // Keep file permissions, ACLs and extended attributes when replacing the original.
  await spawnAsync('cp', [
    process.platform === 'linux' ? '--preserve=all' : '-p',
    source,
    destination,
  ]);
}

async function removeTemporaryDelegate(filePath: string): Promise<void> {
  try {
    await fs.promises.rm(filePath, { force: true });
  } catch (error) {
    if (
      process.platform !== 'darwin' ||
      !(error instanceof Error) ||
      !('code' in error) ||
      (error.code !== 'EACCES' && error.code !== 'EPERM')
    ) {
      throw error;
    }
    // A copied macOS ACL can deny deletion of the temporary file.
    await spawnAsync('chmod', ['-N', filePath]);
    await fs.promises.rm(filePath, { force: true });
  }
}

type DelegateSources = { appDelegate: string; sceneDelegate: string };

/**
 * Converts the React Native 0.88 template layout, where `SceneDelegate.swift` creates the factory and
 * starts React Native, into the SDK 58 layout, where `AppDelegate.swift` creates the factory and
 * `ExpoAppSceneDelegate` starts React Native. Returns null if the scene delegate does not use the React Native factory delegate.
 * Throws when either file differs from the supported template.
 */
export function migrateSceneDelegateLayout({
  appDelegate,
  sceneDelegate,
}: {
  appDelegate: string;
  sceneDelegate: string | null;
}): DelegateSources | null {
  const launchStub = normalizeSwift(REACT_NATIVE_APP_DELEGATE_TEMPLATE);
  const usesLaunchStub = normalizeSwift(appDelegate) === launchStub;
  if (!usesLaunchStub && normalizeSwift(withoutSwiftComments(appDelegate)) === launchStub) {
    throw unsupportedDelegateError('AppDelegate.swift');
  }
  if (sceneDelegate === null) {
    if (usesLaunchStub) {
      throw new Error(
        `Cannot find ${SCENE_DELEGATE_FILE_NAME} next to the React Native launch stub. Follow the manual installation instructions at https://docs.expo.dev/bare/installing-expo-modules/`
      );
    }
    return null;
  }
  if (!sceneDelegate.trim()) {
    throw unsupportedDelegateError(SCENE_DELEGATE_FILE_NAME);
  }
  const sceneCode = withoutSwiftComments(sceneDelegate);
  if (
    !usesLaunchStub &&
    (/\bclass\s+\w+\s*:\s*(?:Expo\.)?ExpoAppSceneDelegate\b/.test(sceneCode) ||
      !/\b(?:RCTDefaultReactNativeFactoryDelegate|startReactNative\s*\()/.test(sceneCode))
  ) {
    return null;
  }

  const moduleNamePattern = /withModuleName:\s*"([^"\\\r\n]+)"/;
  const moduleName = sceneDelegate.match(moduleNamePattern)?.[1];
  if (
    !moduleName ||
    normalizeSwift(sceneDelegate.replace(moduleNamePattern, 'withModuleName: "HelloWorld"')) !==
      normalizeSwift(REACT_NATIVE_SCENE_DELEGATE_TEMPLATE)
  ) {
    throw unsupportedDelegateError(SCENE_DELEGATE_FILE_NAME);
  }
  const updatedAppDelegate = createExpoAppDelegate(moduleName).replaceAll(
    '\n',
    appDelegate.includes('\r\n') ? '\r\n' : '\n'
  );
  if (!usesLaunchStub && appDelegate !== updatedAppDelegate) {
    throw unsupportedDelegateError('AppDelegate.swift');
  }

  return {
    appDelegate: updatedAppDelegate,
    sceneDelegate: SCENE_DELEGATE_CONTENTS.replaceAll(
      '\n',
      sceneDelegate.includes('\r\n') ? '\r\n' : '\n'
    ),
  };
}

function unsupportedDelegateError(fileName: string): Error {
  return new Error(
    `Cannot install Expo modules automatically because ${fileName} differs from the supported React Native 0.88 template. The file may contain custom code or come from a newer React Native template. Follow the manual installation instructions at https://docs.expo.dev/bare/installing-expo-modules/`
  );
}

function withoutSwiftComments(contents: string): string {
  return contents.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n\r]*/g, ' ');
}

function normalizeSwift(contents: string): string {
  return contents.replace(/\s+/g, ' ').trim();
}

function createExpoAppDelegate(moduleName: string): string {
  return `import UIKit
internal import Expo
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider

@main
class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {
  var window: UIWindow?

  var reactNativeDelegate: ReactNativeDelegate?
  var reactNativeFactory: RCTReactNativeFactory?
  let reactNativeFactoryModuleName = "${moduleName}"

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let delegate = ReactNativeDelegate()
    let factory = ExpoReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory

    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
}

class ReactNativeDelegate: ExpoReactNativeFactoryDelegate {
  override func bundleURL() -> URL? {
    #if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
    #else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
    #endif
  }
}
`;
}

export function addSceneDelegateToXcodeProject(project: XCParseXcodeProject): XCParseXcodeProject {
  const objects = project.objects ?? {};
  const entries = Object.entries(objects);
  const fileReferences = entries.filter(([, obj]) => obj.isa === ISA.PBXFileReference) as [
    string,
    PBXFileReference,
  ][];

  if (
    fileReferences.some(([, ref]) => path.basename(ref.path ?? '') === SCENE_DELEGATE_FILE_NAME)
  ) {
    return project;
  }

  const appDelegateEntry = fileReferences.find(
    ([, ref]) => path.basename(ref.path ?? '') === 'AppDelegate.swift'
  );
  const appDelegateBuildFileEntry =
    appDelegateEntry &&
    (entries.find(
      ([, obj]) =>
        obj.isa === ISA.PBXBuildFile && (obj as PBXBuildFile).fileRef === appDelegateEntry[0]
    ) as [string, PBXBuildFile] | undefined);
  const group =
    appDelegateEntry &&
    (entries.find(
      ([, obj]) =>
        obj.isa === ISA.PBXGroup && (obj as PBXGroup).children.includes(appDelegateEntry[0])
    )?.[1] as PBXGroup | undefined);
  const sourcesPhase =
    appDelegateBuildFileEntry &&
    (entries.find(
      ([, obj]) =>
        obj.isa === ISA.PBXSourcesBuildPhase &&
        (obj as PBXSourcesBuildPhase).files.includes(appDelegateBuildFileEntry[0])
    )?.[1] as PBXSourcesBuildPhase | undefined);

  if (!appDelegateEntry || !group || !sourcesPhase) {
    throw new Error(
      `Unable to find AppDelegate.swift in the Xcode project, so ${SCENE_DELEGATE_FILE_NAME} could not be added to the app target. Add the file to your app target in Xcode manually.`
    );
  }

  const [appDelegateRefId, appDelegateRef] = appDelegateEntry;
  const sceneDelegateRefId = createObjectId(objects);
  objects[sceneDelegateRefId] = {
    isa: ISA.PBXFileReference,
    lastKnownFileType: 'sourcecode.swift',
    name: SCENE_DELEGATE_FILE_NAME,
    path: path.join(path.dirname(appDelegateRef.path ?? ''), SCENE_DELEGATE_FILE_NAME),
    sourceTree: '<group>',
  } as unknown as PBXFileReference;

  const sceneDelegateBuildFileId = createObjectId(objects);
  objects[sceneDelegateBuildFileId] = {
    isa: ISA.PBXBuildFile,
    fileRef: sceneDelegateRefId,
  } as PBXBuildFile;

  group.children.splice(group.children.indexOf(appDelegateRefId) + 1, 0, sceneDelegateRefId);
  sourcesPhase.files.push(sceneDelegateBuildFileId);

  project.objects = objects;
  return project;
}

export function setSceneManifest(infoPlist: InfoPlist): InfoPlist {
  if (infoPlist.UIApplicationSceneManifest) {
    return infoPlist;
  }
  infoPlist.UIApplicationSceneManifest = {
    UIApplicationSupportsMultipleScenes: false,
    UISceneConfigurations: {
      UIWindowSceneSessionRoleApplication: [
        {
          UISceneConfigurationName: 'Default Configuration',
          UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
        },
      ],
    },
  };
  return infoPlist;
}

function createObjectId(objects: Record<string, unknown>): string {
  let id: string;
  do {
    id = crypto.randomBytes(12).toString('hex').toUpperCase();
  } while (id in objects);
  return id;
}
