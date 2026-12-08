import fs from 'fs';
import os from 'os';
import path from 'path';
import type { PBXBuildFile, PBXFileReference, PBXFrameworksBuildPhase, PBXGroup } from 'xcparse';
import { ISA, build as xcbuild, parse as xcparse } from 'xcparse';

import { updateVirtualMetroEntryIos } from '../../cli/withCliIntegration';
import { updateModulesAppDelegateSwift } from '../withIosModulesAppDelegate';
import {
  addSceneDelegateToXcodeProject,
  migrateSceneDelegateLayout,
  migrateSceneDelegateLayoutAsync,
  setSceneManifest,
  writeSceneDelegateFileAsync,
} from '../withIosSceneDelegate';
import type { XCParseXcodeProject } from '../withXCParseXcodeProject';

const fixturesPath = path.resolve(__dirname, 'fixtures');

function findObjects<T>(
  project: XCParseXcodeProject,
  isa: ISA,
  predicate: (obj: T) => boolean
): [string, T][] {
  return Object.entries(project.objects ?? {}).filter(
    ([, obj]) => obj.isa === isa && predicate(obj as T)
  ) as [string, T][];
}

function findObject<T>(project: XCParseXcodeProject, isa: ISA, predicate: (obj: T) => boolean) {
  const matches = findObjects(project, isa, predicate);
  expect(matches).toHaveLength(1);
  return matches[0] as [string, T];
}

describe(addSceneDelegateToXcodeProject, () => {
  async function loadProject() {
    const contents = await fs.promises.readFile(
      path.join(fixturesPath, 'xcodeProject-rn088.pbxproj'),
      'utf8'
    );
    return xcparse(contents);
  }

  it('should add SceneDelegate.swift next to AppDelegate.swift and compile it', async () => {
    const project = addSceneDelegateToXcodeProject(await loadProject());

    const [sceneRefId, sceneRef] = findObject<PBXFileReference>(
      project,
      ISA.PBXFileReference,
      (ref) => ref.path === 'HelloWorld/SceneDelegate.swift'
    );
    expect(sceneRef).toMatchObject({
      lastKnownFileType: 'sourcecode.swift',
      name: 'SceneDelegate.swift',
      sourceTree: '<group>',
    });

    const [appDelegateRefId] = findObject<PBXFileReference>(
      project,
      ISA.PBXFileReference,
      (ref) => ref.path === 'HelloWorld/AppDelegate.swift'
    );
    const [, group] = findObject<PBXGroup>(project, ISA.PBXGroup, (group) =>
      group.children.includes(appDelegateRefId)
    );
    expect(group.children).toContain(sceneRefId);

    const [sceneBuildFileId] = findObject<PBXBuildFile>(
      project,
      ISA.PBXBuildFile,
      (file) => file.fileRef === sceneRefId
    );
    findObject<PBXFrameworksBuildPhase>(project, ISA.PBXSourcesBuildPhase, (phase) =>
      phase.files.includes(sceneBuildFileId)
    );
  });

  it('should be idempotent', async () => {
    const once = addSceneDelegateToXcodeProject(await loadProject());
    const objectCount = Object.keys(once.objects ?? {}).length;
    const twice = addSceneDelegateToXcodeProject(once);
    expect(Object.keys(twice.objects ?? {})).toHaveLength(objectCount);
  });

  it('should serialize to a project file that parses back with the new entries', async () => {
    const project = addSceneDelegateToXcodeProject(await loadProject());
    const reparsed = xcparse(xcbuild(project));
    const refs = findObjects<PBXFileReference>(
      reparsed,
      ISA.PBXFileReference,
      (ref) => ref.path === 'HelloWorld/SceneDelegate.swift'
    );
    expect(refs).toHaveLength(1);
  });
});

describe(setSceneManifest, () => {
  it('should add a single-scene manifest pointing at SceneDelegate', () => {
    const infoPlist = setSceneManifest({ CFBundleDisplayName: 'HelloWorld' });
    expect(infoPlist.UIApplicationSceneManifest).toEqual({
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
          },
        ],
      },
    });
    expect(infoPlist.CFBundleDisplayName).toBe('HelloWorld');
  });

  it('should keep an existing manifest untouched', () => {
    const existing = { UIApplicationSupportsMultipleScenes: true };
    const infoPlist = setSceneManifest({ UIApplicationSceneManifest: existing });
    expect(infoPlist.UIApplicationSceneManifest).toBe(existing);
  });
});

describe(writeSceneDelegateFileAsync, () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'install-expo-modules-'));
  });
  afterEach(async () => {
    await fs.promises.rm(dir, { recursive: true, force: true });
  });

  it('should write a SceneDelegate subclassing ExpoAppSceneDelegate', async () => {
    const filePath = path.join(dir, 'SceneDelegate.swift');
    await writeSceneDelegateFileAsync(filePath);
    const contents = await fs.promises.readFile(filePath, 'utf8');
    expect(contents).toBe(`internal import Expo

@objc(SceneDelegate)
class SceneDelegate: ExpoAppSceneDelegate {
}
`);
  });

  it('should not overwrite an existing SceneDelegate.swift', async () => {
    const filePath = path.join(dir, 'SceneDelegate.swift');
    await fs.promises.writeFile(filePath, 'custom');
    await writeSceneDelegateFileAsync(filePath);
    expect(await fs.promises.readFile(filePath, 'utf8')).toBe('custom');
  });
});

describe(migrateSceneDelegateLayout, () => {
  const read = (name: string) => fs.readFileSync(path.join(fixturesPath, name), 'utf8');
  const fixtures = {
    appDelegate: read('AppDelegate-rn088-scene.swift'),
    sceneDelegate: read('SceneDelegate-rn088.swift'),
  };
  const expected = {
    appDelegate: read('AppDelegate-rn088-scene-updated.swift'),
    sceneDelegate: read('SceneDelegate-rn088-updated.swift'),
  };

  it('is idempotent with the later AppDelegate and CLI mods', () => {
    const migrated = migrateSceneDelegateLayout(fixtures)!;
    const updated = updateModulesAppDelegateSwift(migrated.appDelegate, '58.0.0');
    expect(updated).toBe(expected.appDelegate);
    const appDelegate = updateVirtualMetroEntryIos(updated);
    expect(appDelegate).toContain('forBundleRoot: ".expo/.virtual-metro-entry"');

    expect(migrateSceneDelegateLayout({ ...migrated, appDelegate })).toBeNull();
    expect(updateVirtualMetroEntryIos(updateModulesAppDelegateSwift(appDelegate, '58.0.0'))).toBe(
      appDelegate
    );
  });

  it('preserves a user activity override added after installation', () => {
    const migrated = migrateSceneDelegateLayout(fixtures)!;
    const appDelegate = migrated.appDelegate.replace(
      '\n}\n',
      `
  override func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    return true
  }
}
`
    );
    expect(migrateSceneDelegateLayout({ ...migrated, appDelegate })).toBeNull();
    expect(updateModulesAppDelegateSwift(appDelegate, '58.0.0')).toBe(appDelegate);
  });

  it('leaves a custom Expo scene class that starts React Native intact', () => {
    const sceneDelegate = expected.sceneDelegate.replace(
      'class SceneDelegate: ExpoAppSceneDelegate {',
      'class MainSceneDelegate: ExpoAppSceneDelegate {\n  func start() { factory.startReactNative() }'
    );
    expect(
      migrateSceneDelegateLayout({ appDelegate: expected.appDelegate, sceneDelegate })
    ).toBeNull();
  });

  it.each([true, false])('rejects a commented launch stub (scene file present: %s)', (hasScene) => {
    const appDelegate = fixtures.appDelegate.replace('    true', '    // Keep this note\n    true');
    const sceneDelegate = hasScene ? fixtures.sceneDelegate : null;
    expect(() => migrateSceneDelegateLayout({ appDelegate, sceneDelegate })).toThrow(
      /AppDelegate\.swift differs/
    );
  });

  it('refuses an unrecognized scene delegate beside the stock launch stub', () => {
    const sceneDelegate = fixtures.sceneDelegate.replace(
      'class SceneDelegate:',
      'class SceneDelegate: /* startup */'
    );
    expect(() => migrateSceneDelegateLayout({ ...fixtures, sceneDelegate })).toThrow(
      /SceneDelegate\.swift/
    );
  });

  it('completes a migration interrupted after writing AppDelegate.swift', () => {
    expect(migrateSceneDelegateLayout({ ...fixtures, appDelegate: expected.appDelegate })).toEqual(
      expected
    );
  });

  it('accepts a different module name and whitespace', () => {
    const sceneDelegate = fixtures.sceneDelegate
      .replace('withModuleName: "HelloWorld"', 'withModuleName:"Probe"')
      .replace(/\n\s*\n/g, '\n')
      .replace(/^ {2}/gm, '\t');
    const migrated = migrateSceneDelegateLayout({ ...fixtures, sceneDelegate });
    expect(migrated?.sceneDelegate).toBe(expected.sceneDelegate);
    expect(migrated?.appDelegate).toContain('let reactNativeFactoryModuleName = "Probe"');
  });

  it('converts delegates with CRLF line endings', () => {
    const crlf = (source: string) => source.replace(/\n/g, '\r\n');
    expect(
      migrateSceneDelegateLayout({
        appDelegate: crlf(fixtures.appDelegate),
        sceneDelegate: crlf(fixtures.sceneDelegate),
      })
    ).toEqual({
      appDelegate: crlf(expected.appDelegate),
      sceneDelegate: crlf(expected.sceneDelegate),
    });
  });

  it('refuses a SceneDelegate with custom scene code', () => {
    const sceneDelegate = fixtures.sceneDelegate.replace(
      'window = UIWindow(windowScene: windowScene)',
      'window = UIWindow(windowScene: windowScene)\n    window?.tintColor = .red'
    );
    expect(() => migrateSceneDelegateLayout({ ...fixtures, sceneDelegate })).toThrow(
      /SceneDelegate\.swift.*newer React Native template.*manual installation/
    );
  });

  it('refuses a scene delegate that computes its module name', () => {
    const sceneDelegate = fixtures.sceneDelegate.replace(
      '"HelloWorld"',
      'Bundle.main.bundleIdentifier!'
    );
    expect(() => migrateSceneDelegateLayout({ ...fixtures, sceneDelegate })).toThrow(
      /SceneDelegate.swift/
    );
  });

  it('refuses a conditional launch result before writing the factory into the wrong branch', () => {
    const appDelegate = fixtures.appDelegate.replace(
      '    true',
      '    if launchOptions == nil {\n      return true\n    }\n    return false'
    );
    expect(() => migrateSceneDelegateLayout({ ...fixtures, appDelegate })).toThrow(
      /AppDelegate.swift/
    );
  });
});

describe(migrateSceneDelegateLayoutAsync, () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'install-expo-modules-'));
  });
  afterEach(async () => {
    await fs.promises.rm(dir, { recursive: true, force: true });
  });

  it('rewrites both delegate files', async () => {
    const appDelegatePath = path.join(dir, 'AppDelegate.swift');
    await fs.promises.copyFile(
      path.join(fixturesPath, 'AppDelegate-rn088-scene.swift'),
      appDelegatePath
    );
    await fs.promises.copyFile(
      path.join(fixturesPath, 'SceneDelegate-rn088.swift'),
      path.join(dir, 'SceneDelegate.swift')
    );
    await migrateSceneDelegateLayoutAsync(appDelegatePath);
    expect(await fs.promises.readFile(appDelegatePath, 'utf8')).toBe(
      await fs.promises.readFile(
        path.join(fixturesPath, 'AppDelegate-rn088-scene-updated.swift'),
        'utf8'
      )
    );
    expect(await fs.promises.readFile(path.join(dir, 'SceneDelegate.swift'), 'utf8')).toBe(
      await fs.promises.readFile(
        path.join(fixturesPath, 'SceneDelegate-rn088-updated.swift'),
        'utf8'
      )
    );
  });

  it('restores AppDelegate and can retry when SceneDelegate replacement fails', async () => {
    const appPath = path.join(dir, 'AppDelegate.swift');
    const scenePath = path.join(dir, 'SceneDelegate.swift');
    const read = (file: string) => fs.promises.readFile(path.join(fixturesPath, file), 'utf8');
    await fs.promises.copyFile(path.join(fixturesPath, 'AppDelegate-rn088-scene.swift'), appPath);
    await fs.promises.copyFile(path.join(fixturesPath, 'SceneDelegate-rn088.swift'), scenePath);
    const sceneTarget = await fs.promises.realpath(scenePath);
    const renameFile = fs.promises.rename;
    const rename = jest.spyOn(fs.promises, 'rename').mockImplementation(async (from, to) => {
      if (to === sceneTarget) {
        throw new Error('SceneDelegate replacement failed');
      }
      await renameFile(from, to);
    });
    try {
      await expect(migrateSceneDelegateLayoutAsync(appPath)).rejects.toThrow(
        'SceneDelegate replacement failed'
      );
    } finally {
      rename.mockRestore();
    }

    expect(await fs.promises.readFile(appPath, 'utf8')).toBe(
      await read('AppDelegate-rn088-scene.swift')
    );
    expect(await fs.promises.readFile(scenePath, 'utf8')).toBe(
      await read('SceneDelegate-rn088.swift')
    );
    expect((await fs.promises.readdir(dir)).sort()).toEqual([
      'AppDelegate.swift',
      'SceneDelegate.swift',
    ]);

    await migrateSceneDelegateLayoutAsync(appPath);
    expect(await fs.promises.readFile(appPath, 'utf8')).toBe(
      await read('AppDelegate-rn088-scene-updated.swift')
    );
    expect(await fs.promises.readFile(scenePath, 'utf8')).toBe(
      await read('SceneDelegate-rn088-updated.swift')
    );
  });

  it('keeps the original AppDelegate backup if rollback fails', async () => {
    const appPath = path.join(dir, 'AppDelegate.swift');
    const scenePath = path.join(dir, 'SceneDelegate.swift');
    await fs.promises.copyFile(path.join(fixturesPath, 'AppDelegate-rn088-scene.swift'), appPath);
    await fs.promises.copyFile(path.join(fixturesPath, 'SceneDelegate-rn088.swift'), scenePath);
    const originalApp = await fs.promises.readFile(appPath, 'utf8');
    const renameFile = fs.promises.rename;
    const rename = jest
      .spyOn(fs.promises, 'rename')
      .mockImplementationOnce(renameFile)
      .mockRejectedValue(new Error('Rename failed'));
    try {
      await expect(migrateSceneDelegateLayoutAsync(appPath)).rejects.toThrow(
        /Restore AppDelegate.swift from .*AppDelegate.swift.*\.backup/
      );
    } finally {
      rename.mockRestore();
    }

    const backups = (await fs.promises.readdir(dir)).filter((file) => file.endsWith('.backup'));
    const contents = await Promise.all(
      backups.map((file) => fs.promises.readFile(path.join(dir, file), 'utf8'))
    );
    expect(contents).toEqual([originalApp]);
  });

  it('leaves both files intact when SceneDelegate cannot be prepared', async () => {
    const appPath = path.join(dir, 'AppDelegate.swift');
    const scenePath = path.join(dir, 'SceneDelegate.swift');
    await fs.promises.copyFile(path.join(fixturesPath, 'AppDelegate-rn088-scene.swift'), appPath);
    await fs.promises.copyFile(path.join(fixturesPath, 'SceneDelegate-rn088.swift'), scenePath);
    const appDelegate = await fs.promises.readFile(appPath, 'utf8');
    const sceneDelegate = await fs.promises.readFile(scenePath, 'utf8');
    const sceneTarget = await fs.promises.realpath(scenePath);
    const accessFile = fs.promises.access;
    const access = jest.spyOn(fs.promises, 'access').mockImplementation(async (filePath, mode) => {
      if (filePath === sceneTarget) {
        throw new Error('SceneDelegate is read-only');
      }
      await accessFile(filePath, mode);
    });
    try {
      await expect(migrateSceneDelegateLayoutAsync(appPath)).rejects.toThrow(
        'SceneDelegate is read-only'
      );
    } finally {
      access.mockRestore();
    }

    expect(await fs.promises.readFile(appPath, 'utf8')).toBe(appDelegate);
    expect(await fs.promises.readFile(scenePath, 'utf8')).toBe(sceneDelegate);
    expect((await fs.promises.readdir(dir)).sort()).toEqual([
      'AppDelegate.swift',
      'SceneDelegate.swift',
    ]);
  });

  it('leaves both files intact when AppDelegate handles user activity', async () => {
    const appPath = path.join(dir, 'AppDelegate.swift');
    const scenePath = path.join(dir, 'SceneDelegate.swift');
    const template = await fs.promises.readFile(
      path.join(fixturesPath, 'AppDelegate-rn088-scene.swift'),
      'utf8'
    );
    const appDelegate = template.replace(
      /}\s*$/,
      `
  func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    return true
  }
}
`
    );
    const sceneDelegate = await fs.promises.readFile(
      path.join(fixturesPath, 'SceneDelegate-rn088.swift'),
      'utf8'
    );
    await fs.promises.writeFile(appPath, appDelegate);
    await fs.promises.writeFile(scenePath, sceneDelegate);

    await expect(migrateSceneDelegateLayoutAsync(appPath)).rejects.toThrow(/AppDelegate\.swift/);
    expect(await fs.promises.readFile(appPath, 'utf8')).toBe(appDelegate);
    expect(await fs.promises.readFile(scenePath, 'utf8')).toBe(sceneDelegate);
  });

  it('stops when the RN launch stub has no sibling SceneDelegate.swift', async () => {
    const appDelegatePath = path.join(dir, 'AppDelegate.swift');
    await fs.promises.copyFile(
      path.join(fixturesPath, 'AppDelegate-rn088-scene.swift'),
      appDelegatePath
    );
    await expect(migrateSceneDelegateLayoutAsync(appDelegatePath)).rejects.toThrow(
      /SceneDelegate\.swift/
    );
  });

  it('does nothing without SceneDelegate.swift', async () => {
    const appDelegatePath = path.join(dir, 'AppDelegate.swift');
    await fs.promises.writeFile(appDelegatePath, 'custom');
    await migrateSceneDelegateLayoutAsync(appDelegatePath);
    expect(await fs.promises.readFile(appDelegatePath, 'utf8')).toBe('custom');
  });
});
