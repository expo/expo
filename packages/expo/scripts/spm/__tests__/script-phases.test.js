'use strict';

const { execFileSync, spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { scriptPhasesForModules } = require('../script-phases');

const APP_CONFIG_ID = 'expo-constants.app-config';

describe('scriptPhasesForModules', () => {
  it('emits nothing when expo-constants is not autolinked', () => {
    expect(scriptPhasesForModules([])).toEqual([]);
    expect(scriptPhasesForModules(['expo', 'expo-font'])).toEqual([]);
  });

  it('emits the app.config phase when expo-constants is autolinked', () => {
    const phases = scriptPhasesForModules(['expo', 'expo-constants']);
    expect(phases).toHaveLength(1);
    expect(phases[0]).toMatchObject({
      id: APP_CONFIG_ID,
      position: 'end',
      alwaysOutOfDate: true,
    });
    expect(phases[0].name).toBeTruthy();
  });

  // The phase must run AFTER "Bundle React Native code and images", because it
  // writes into the app bundle's resources directory.
  it('positions the phase at the end of the build', () => {
    const [phase] = scriptPhasesForModules(['expo-constants']);
    expect(phase.position).toBe('end');
  });

  it('declares the generated app.config as an output', () => {
    const [phase] = scriptPhasesForModules(['expo-constants']);
    expect(phase.outputPaths).toEqual([
      '$(TARGET_BUILD_DIR)/$(UNLOCALIZED_RESOURCES_FOLDER_PATH)/EXConstants.bundle/app.config',
    ]);
  });

  // A generation-time absolute path goes stale in pnpm / hoisted stores, so the
  // script must resolve expo-constants itself at build time.
  it('bakes no host-specific absolute path into the script', () => {
    const [phase] = scriptPhasesForModules(['expo-constants']);
    expect(phase.script).not.toMatch(/\/Users\//);
    expect(phase.script).not.toMatch(/node_modules/);
    expect(phase.script).toContain("require.resolve('expo-constants/package.json'");
  });

  // Under SwiftPM there is no CocoaPods, so the script has to be told where the
  // project root and the destination bundle are, and node has to be resolved
  // without PODS_ROOT.
  it('supplies the SwiftPM environment the shared script needs', () => {
    const [phase] = scriptPhasesForModules(['expo-constants']);
    expect(phase.script).toContain('EXPO_CONSTANTS_ALLOW_NON_PODS=1');
    expect(phase.script).toContain('EXPO_CONSTANTS_APP_CONFIG_DEST=');
    expect(phase.script).toContain('PROJECT_ROOT=');
    expect(phase.script).toContain('.xcode.env');
  });

  it('is stable across calls (same id, same script)', () => {
    const a = scriptPhasesForModules(['expo-constants']);
    const b = scriptPhasesForModules(['expo-constants']);
    expect(a).toEqual(b);
  });

  it('accepts the module list in any order and ignores duplicates', () => {
    const once = scriptPhasesForModules(['expo-constants']);
    const twice = scriptPhasesForModules(['expo-constants', 'expo', 'expo-constants']);
    expect(twice).toEqual(once);
  });

  describe('launcher', () => {
    let tmp;

    beforeEach(() => {
      tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'expo-constants-launcher-')));
    });

    afterEach(() => {
      fs.rmSync(tmp, { recursive: true, force: true });
    });

    // pnpm layout: expo-constants is a dependency of expo, not of the app.
    it('resolves expo-constants through expo when the app root cannot reach it', () => {
      const app = path.join(tmp, 'app');
      const srcRoot = path.join(app, 'ios');
      const expoDir = path.join(app, 'node_modules', 'expo');
      const constantsDir = path.join(expoDir, 'node_modules', 'expo-constants');
      const packageScript = path.join(constantsDir, 'scripts', 'get-app-config-ios.sh');
      fs.mkdirSync(srcRoot, { recursive: true });
      fs.mkdirSync(path.dirname(packageScript), { recursive: true });
      fs.writeFileSync(path.join(expoDir, 'package.json'), JSON.stringify({ name: 'expo' }));
      fs.writeFileSync(
        path.join(constantsDir, 'package.json'),
        JSON.stringify({ name: 'expo-constants' })
      );
      fs.writeFileSync(packageScript, '#!/usr/bin/env bash\necho "SCRIPT=$0"\n', { mode: 0o755 });

      const [{ script }] = scriptPhasesForModules(['expo-constants']);
      const result = spawnSync('bash', ['-c', script], {
        cwd: srcRoot,
        encoding: 'utf8',
        env: { HOME: tmp, PATH: process.env.PATH, SRCROOT: srcRoot, NODE_BINARY: process.execPath },
      });
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(`SCRIPT=${packageScript}\n`);
    });
  });
});

describe('the expo-updates resources phase', () => {
  const UPDATES_ID = 'expo-updates.resources';
  const updatesPhase = (modules, options) =>
    scriptPhasesForModules(modules, options).find((p) => p.id === UPDATES_ID);

  it('is emitted only when expo-updates is autolinked', () => {
    expect(updatesPhase(['expo', 'expo-constants'])).toBeUndefined();
    expect(updatesPhase(['expo', 'expo-updates'])).toBeDefined();
  });

  it('comes after the app.config phase', () => {
    const ids = scriptPhasesForModules(['expo-updates', 'expo-constants']).map((p) => p.id);
    expect(ids).toEqual([APP_CONFIG_ID, UPDATES_ID]);
  });

  // EXUpdates.podspec reads the same `expo.updates.createUpdatesResources` key under CocoaPods.
  it('is left out when Podfile.properties.json turns off the update resources', () => {
    const withProperties = (podfileProperties) =>
      updatesPhase(['expo-updates'], { podfileProperties });
    expect(withProperties({ 'expo.updates.createUpdatesResources': 'false' })).toBeUndefined();
    expect(withProperties({})).toBeDefined();
    expect(withProperties({ 'expo.updates.createUpdatesResources': 'true' })).toBeDefined();
    expect(withProperties({ 'expo.updates.createUpdatesResources': false })).toBeDefined();
  });

  // EXUpdates.podspec runs it before its pod compiles, on every build.
  it('runs before the app target compiles, on every build', () => {
    expect(updatesPhase(['expo-updates'])).toMatchObject({
      name: 'Generate updates resources for expo-updates',
      position: 'beforeCompile',
      alwaysOutOfDate: true,
    });
  });

  describe('launcher', () => {
    let tmp;
    let app;
    let srcRoot;
    let updatesDir;

    beforeEach(() => {
      tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'expo-updates-launcher-')));
      app = path.join(tmp, 'app');
      srcRoot = path.join(app, 'ios');
      fs.mkdirSync(srcRoot, { recursive: true });
      updatesDir = path.join(app, 'node_modules', 'expo-updates');
      fs.mkdirSync(path.join(updatesDir, 'scripts'), { recursive: true });
      fs.writeFileSync(
        path.join(updatesDir, 'package.json'),
        JSON.stringify({ name: 'expo-updates' })
      );
      fs.writeFileSync(
        path.join(updatesDir, 'scripts', 'create-updates-resources-ios.sh'),
        [
          '#!/usr/bin/env bash',
          'echo "SCRIPT=$0"',
          'echo "PROJECT_ROOT=$PROJECT_ROOT"',
          'echo "EX_UPDATES_ALLOW_NON_PODS=${EX_UPDATES_ALLOW_NON_PODS:-unset}"',
          'echo "FORCE_BUNDLING=${FORCE_BUNDLING:-unset}"',
          'echo "EX_UPDATES_RESOURCES_DEST=${EX_UPDATES_RESOURCES_DEST:-unset}"',
          'echo "BUNDLE_FORMAT=${BUNDLE_FORMAT:-unset}"',
          '',
        ].join('\n'),
        { mode: 0o755 }
      );
    });

    afterEach(() => {
      fs.rmSync(tmp, { recursive: true, force: true });
    });

    const runLauncher = (options, env) =>
      spawnSync('bash', ['-c', updatesPhase(['expo-updates'], options).script], {
        cwd: srcRoot,
        encoding: 'utf8',
        env: {
          HOME: tmp,
          PATH: process.env.PATH,
          SRCROOT: srcRoot,
          NODE_BINARY: process.execPath,
          BUNDLE_FORMAT: 'shallow',
          ...env,
        },
      });

    it('is valid bash with no host-specific path baked in', () => {
      const { script } = updatesPhase(['expo-updates']);
      execFileSync('bash', ['-n'], { input: script });
      expect(script).not.toMatch(/\/Users\//);
      expect(script).not.toMatch(/node_modules/);
    });

    it('runs the expo-updates script from the app root, allowed outside the Pods project', () => {
      const result = runLauncher();
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(
        `SCRIPT=${path.join(updatesDir, 'scripts', 'create-updates-resources-ios.sh')}\n`
      );
      expect(result.stdout).toContain(`PROJECT_ROOT=${srcRoot}/..\n`);
      expect(result.stdout).toContain('EX_UPDATES_ALLOW_NON_PODS=1\n');
      expect(result.stdout).toContain('FORCE_BUNDLING=unset\n');
    });

    // On the app target the script would write EXUpdates.bundle beside the .app, and SwiftPM has
    // no copy-resources step that moves it in.
    it("points the expo-updates script at the app's resources folder", () => {
      const result = runLauncher(undefined, {
        TARGET_BUILD_DIR: '/build/Products/Release-iphoneos',
        UNLOCALIZED_RESOURCES_FOLDER_PATH: 'App.app',
      });
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(
        'EX_UPDATES_RESOURCES_DEST=/build/Products/Release-iphoneos/App.app\n'
      );
    });

    // Xcode sets BUNDLE_FORMAT for the platform: shallow on iOS and tvOS, deep on macOS.
    it("keeps Xcode's bundle format for the platform", () => {
      expect(runLauncher({}, { BUNDLE_FORMAT: 'deep' }).stdout).toContain('BUNDLE_FORMAT=deep\n');
      expect(runLauncher({}, { BUNDLE_FORMAT: 'shallow' }).stdout).toContain(
        'BUNDLE_FORMAT=shallow\n'
      );
    });

    // EXUpdates.podspec exports FORCE_BUNDLING=1 under native debugging, so a Debug build
    // embeds the update resources too.
    it('forces bundling under native debugging', () => {
      const result = runLauncher({ updatesNativeDebug: true });
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('FORCE_BUNDLING=1\n');
    });

    // pnpm layout: expo-updates is a dependency of expo, not of the app.
    it('resolves expo-updates through expo when the app root cannot reach it', () => {
      const expoDir = path.join(app, 'node_modules', 'expo');
      const nestedDir = path.join(expoDir, 'node_modules', 'expo-updates');
      fs.mkdirSync(path.dirname(nestedDir), { recursive: true });
      fs.writeFileSync(path.join(expoDir, 'package.json'), JSON.stringify({ name: 'expo' }));
      fs.renameSync(updatesDir, nestedDir);
      const result = runLauncher();
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(
        `SCRIPT=${path.join(nestedDir, 'scripts', 'create-updates-resources-ios.sh')}\n`
      );
    });

    it('fails with a clear error when expo-updates cannot be resolved', () => {
      fs.rmSync(updatesDir, { recursive: true });
      const result = runLauncher();
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('expo-updates could not be resolved');
    });
  });
});

describe('the @expo/log-box phases', () => {
  const BUNDLE_ID = 'expo-log-box.bundle';
  const RESOURCES_ID = 'expo-log-box.resources';
  const logBoxPhases = (modules, options) =>
    scriptPhasesForModules(modules, options).filter((p) => p.id.startsWith('expo-log-box.'));
  const enabledWithBundle = { logBoxEnabled: true, logBoxBundleOnDemand: true };

  it('are emitted when @expo/log-box is autolinked and enabled, the bundle phase only when it bundles on demand', () => {
    const ids = (modules, options) => logBoxPhases(modules, options).map((p) => p.id);
    expect(ids(['@expo/log-box'], { logBoxEnabled: true })).toEqual([RESOURCES_ID]);
    expect(ids(['@expo/log-box'], enabledWithBundle)).toEqual([BUNDLE_ID, RESOURCES_ID]);
    expect(ids(['expo'], enabledWithBundle)).toEqual([]);
    expect(ids(['expo', '@expo/log-box'], { logBoxBundleOnDemand: true })).toEqual([]);
  });

  // ExpoLogBox.podspec runs both before its pod compiles, building the bundle before copying it.
  it('run before the app target compiles, on every build', () => {
    expect(logBoxPhases(['@expo/log-box'], enabledWithBundle)).toEqual([
      expect.objectContaining({
        id: BUNDLE_ID,
        name: 'Build ExpoLogBox Bundle',
        position: 'beforeCompile',
        alwaysOutOfDate: true,
      }),
      expect.objectContaining({
        id: RESOURCES_ID,
        name: 'Prepare ExpoLogBox Resources',
        position: 'beforeCompile',
        alwaysOutOfDate: true,
      }),
    ]);
  });

  it('are valid bash with no host-specific path baked in', () => {
    const phases = logBoxPhases(['@expo/log-box'], enabledWithBundle);
    expect(phases).toHaveLength(2);
    for (const { script } of phases) {
      execFileSync('bash', ['-n'], { input: script });
      expect(script).not.toMatch(/\/Users\//);
      expect(script).not.toMatch(/node_modules/);
    }
  });

  describe('launchers', () => {
    let tmp;
    let srcRoot;
    let logBoxDir;
    let targetBuildDir;

    // As pnpm installs it: @expo/log-box is a dependency of expo, not of the app.
    beforeEach(() => {
      tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'expo-log-box-launcher-')));
      const app = path.join(tmp, 'app');
      srcRoot = path.join(app, 'ios');
      fs.mkdirSync(srcRoot, { recursive: true });
      const expoDir = path.join(app, 'node_modules', 'expo');
      fs.mkdirSync(expoDir, { recursive: true });
      fs.writeFileSync(path.join(expoDir, 'package.json'), JSON.stringify({ name: 'expo' }));
      logBoxDir = path.join(expoDir, 'node_modules', '@expo', 'log-box');
      fs.mkdirSync(path.join(logBoxDir, 'scripts'), { recursive: true });
      fs.writeFileSync(
        path.join(logBoxDir, 'package.json'),
        JSON.stringify({ name: '@expo/log-box' })
      );
      fs.writeFileSync(path.join(logBoxDir, 'scripts', 'build-bundle.mjs'), '');
      fs.writeFileSync(
        path.join(logBoxDir, 'scripts', 'with-node.sh'),
        '#!/bin/bash\necho "WITH_NODE=$0"\necho "ARGS=$*"\necho "NODE_BINARY=$NODE_BINARY"\n',
        { mode: 0o755 }
      );
      const bundle = path.join(logBoxDir, 'dist', 'ExpoLogBox.bundle');
      fs.mkdirSync(bundle, { recursive: true });
      fs.writeFileSync(path.join(bundle, 'index.html'), '<html></html>\n');
      targetBuildDir = path.join(tmp, 'build');
    });

    afterEach(() => {
      fs.rmSync(tmp, { recursive: true, force: true });
    });

    const runPhase = (id, env) =>
      spawnSync(
        'bash',
        ['-c', logBoxPhases(['@expo/log-box'], enabledWithBundle).find((p) => p.id === id).script],
        {
          cwd: srcRoot,
          encoding: 'utf8',
          env: {
            HOME: tmp,
            PATH: process.env.PATH,
            SRCROOT: srcRoot,
            NODE_BINARY: process.execPath,
            TARGET_BUILD_DIR: targetBuildDir,
            UNLOCALIZED_RESOURCES_FOLDER_PATH: 'App.app',
            CONFIGURATION: 'Debug',
            ...env,
          },
        }
      );
    const copiedIndex = () =>
      path.join(targetBuildDir, 'App.app', 'ExpoLogBox.bundle', 'index.html');

    it("builds the bundle with the package's build-bundle.mjs through its with-node.sh", () => {
      const result = runPhase(BUNDLE_ID);
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(
        `WITH_NODE=${path.join(logBoxDir, 'scripts', 'with-node.sh')}\n`
      );
      expect(result.stdout).toContain(
        `ARGS=${path.join(logBoxDir, 'scripts', 'build-bundle.mjs')}\n`
      );
      expect(result.stdout).toContain(`NODE_BINARY=${process.execPath}\n`);
    });

    it("copies the bundle into the app's resources in Debug", () => {
      const result = runPhase(RESOURCES_ID);
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      expect(fs.readFileSync(copiedIndex(), 'utf8')).toBe('<html></html>\n');
    });

    it('copies nothing in Release', () => {
      const result = runPhase(RESOURCES_ID, { CONFIGURATION: 'Release' });
      expect(result.status).toBe(0);
      expect(fs.existsSync(copiedIndex())).toBe(false);
    });

    it('does not resolve @expo/log-box in Release, as it copies nothing there', () => {
      fs.rmSync(logBoxDir, { recursive: true });
      const result = runPhase(RESOURCES_ID, { CONFIGURATION: 'Release' });
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
    });

    it.each([[BUNDLE_ID], [RESOURCES_ID]])(
      '%s fails with a clear error when @expo/log-box cannot be resolved',
      (id) => {
        fs.rmSync(logBoxDir, { recursive: true });
        const result = runPhase(id);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('@expo/log-box could not be resolved');
      }
    );
  });
});

describe('the ExpoModulesJSI build phase', () => {
  const JSI_BUILD_ID = 'expo-modules-jsi.build';
  const PACKAGE_SCRIPT = 'apple/scripts/build-swiftpm-app-phase.sh';
  const PACKAGE_SCRIPT_PATH = path.join(
    __dirname,
    '..',
    '..',
    '..',
    '..',
    'expo-modules-jsi',
    PACKAGE_SCRIPT
  );
  const jsiPhase = (modules) => scriptPhasesForModules(modules).find((p) => p.id === JSI_BUILD_ID);

  it('is emitted only when expo-modules-jsi is autolinked', () => {
    expect(jsiPhase(['expo', 'expo-modules-core'])).toBeUndefined();
    expect(jsiPhase(['expo', 'expo-modules-core', 'expo-modules-jsi'])).toBeDefined();
  });

  // Source packages compile against the headers XCFramework only; the app's own sources
  // and its link step need the real framework, so the phase runs before they compile.
  // It tracks its own inputs, so Xcode must run it on every build.
  it('builds before the app target compiles, on every build', () => {
    expect(jsiPhase(['expo-modules-jsi'])).toMatchObject({
      name: 'Build ExpoModulesJSI',
      position: 'beforeCompile',
      alwaysOutOfDate: true,
    });
  });

  describe('launcher', () => {
    const { script } = jsiPhase(['expo-modules-jsi']) ?? { script: '' };
    let tmp;
    let srcRoot;
    let rnDir;
    let jsiDir;

    // pnpm layout: expo-modules-jsi is reachable only from expo-modules-core's real
    // location in the store, not from the app root.
    beforeEach(() => {
      tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'expo-jsi-launcher-')));
      const app = path.join(tmp, 'app');
      const store = path.join(app, 'node_modules', '.pnpm', 'expo-modules-core', 'node_modules');
      const writePackage = (dir, name) => {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name }));
        return dir;
      };
      srcRoot = path.join(app, 'ios');
      fs.mkdirSync(srcRoot, { recursive: true });
      rnDir = writePackage(path.join(app, 'node_modules', 'react-native'), 'react-native');
      const expoDir = writePackage(path.join(app, 'node_modules', 'expo'), 'expo');
      const coreDir = writePackage(path.join(store, 'expo-modules-core'), 'expo-modules-core');
      fs.mkdirSync(path.join(expoDir, 'node_modules'));
      fs.symlinkSync(coreDir, path.join(expoDir, 'node_modules', 'expo-modules-core'));
      jsiDir = writePackage(path.join(store, 'expo-modules-jsi'), 'expo-modules-jsi');
      const stub = path.join(jsiDir, PACKAGE_SCRIPT);
      fs.mkdirSync(path.dirname(stub), { recursive: true });
      // Not executable, as after a publish that drops the mode bit.
      fs.writeFileSync(stub, 'echo "RN_DIR=$RN_DIR"\necho "SCRIPT=$0"\n', { mode: 0o644 });
    });

    afterEach(() => {
      fs.rmSync(tmp, { recursive: true, force: true });
    });

    const runLauncher = (env) =>
      spawnSync('bash', ['-c', script], {
        // Xcode runs the phase from the project folder. Inside packages/expo, node would
        // resolve `expo` to this package itself.
        cwd: srcRoot,
        encoding: 'utf8',
        env: {
          HOME: tmp,
          PATH: process.env.PATH,
          SRCROOT: srcRoot,
          NODE_BINARY: process.execPath,
          ...env,
        },
      });

    it('is valid bash with no host-specific path baked in', () => {
      execFileSync('bash', ['-n'], { input: script });
      expect(script).not.toMatch(/\/Users\//);
      expect(script).not.toMatch(/node_modules/);
      expect(script).not.toMatch(/SPIKE/i);
    });

    it('runs the package script with RN_DIR set, even without its executable bit', () => {
      const result = runLauncher();
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(`RN_DIR=${fs.realpathSync(rnDir)}\n`);
      expect(result.stdout).toContain(`SCRIPT=${path.join(jsiDir, PACKAGE_SCRIPT)}\n`);
    });

    it('fails with a clear error when expo-modules-jsi has no package script', () => {
      fs.rmSync(path.join(jsiDir, PACKAGE_SCRIPT));
      const result = runLauncher();
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(`has no ${PACKAGE_SCRIPT}`);
    });

    it('fails with a clear error when expo-modules-jsi cannot be resolved', () => {
      fs.rmSync(jsiDir, { recursive: true });
      const result = runLauncher();
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('could not be resolved');
    });

    const nodeOnSystemPath = ['/usr/bin/node', '/bin/node'].some((p) => fs.existsSync(p));
    // Skipped where node is installed in /usr/bin or /bin: the case cannot be set up there.
    (nodeOnSystemPath ? it.skip : it)('fails with a clear error when node is not found', () => {
      const result = runLauncher({ PATH: '/usr/bin:/bin', NODE_BINARY: undefined });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('node was not found');
    });
  });

  describe('package script', () => {
    it('ships in expo-modules-jsi as an executable bash script', () => {
      fs.accessSync(PACKAGE_SCRIPT_PATH, fs.constants.X_OK);
      execFileSync('bash', ['-n', PACKAGE_SCRIPT_PATH]);
    });

    // pnpm publish drops the executable bit from every file not listed here.
    it('keeps its executable bit when expo-modules-jsi is published', () => {
      const packageJson = JSON.parse(
        fs.readFileSync(path.join(PACKAGE_SCRIPT_PATH, '..', '..', '..', 'package.json'), 'utf8')
      );
      expect(packageJson.publishConfig.executableFiles).toContain(`./${PACKAGE_SCRIPT}`);
    });

    describe('when run', () => {
      let tmp;

      beforeEach(() => {
        tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-jsi-phase-'));
      });

      afterEach(() => {
        fs.rmSync(tmp, { recursive: true, force: true });
      });

      const runPackageScript = (env) =>
        spawnSync('bash', [PACKAGE_SCRIPT_PATH], {
          encoding: 'utf8',
          env: { PATH: process.env.PATH, RN_DIR: tmp, ...env },
        });

      it('rejects a missing platform with a clear error', () => {
        const result = runPackageScript();
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('cannot be built for the platform');
        expect(result.stderr).not.toContain('unbound variable');
      });

      it("reads React Native's headers from the slice being built", () => {
        const reactHeaders = path.join(
          tmp,
          'build/xcframeworks/ReactNativeHeaders.xcframework/ios-arm64_x86_64-simulator/Headers'
        );
        fs.mkdirSync(path.join(reactHeaders, 'hermes'), { recursive: true });
        fs.writeFileSync(path.join(reactHeaders, 'hermes', 'hermes.h'), '');
        const result = runPackageScript({
          PLATFORM_NAME: 'iphonesimulator',
          SRCROOT: tmp,
          OBJROOT: path.join(tmp, 'obj'),
        });
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain(
          'ReactNativeDependenciesHeaders.xcframework/ios-arm64_x86_64-simulator/Headers/folly is missing'
        );
        expect(result.stderr).toContain(`node ${tmp}/scripts/setup-apple-spm.js update`);
      });

      // plutil, which reads React Native's version, exists only on macOS.
      (process.platform === 'darwin' ? describe : describe.skip)(
        'with a stub build-xcframework.sh',
        () => {
          const SLICE = 'ios-arm64_x86_64-simulator';
          let script;
          let dsymFolder;

          beforeEach(() => {
            const scriptsDir = path.join(tmp, 'pkg', 'apple', 'scripts');
            fs.mkdirSync(scriptsDir, { recursive: true });
            script = path.join(scriptsDir, 'build-swiftpm-app-phase.sh');
            fs.copyFileSync(PACKAGE_SCRIPT_PATH, script);
            fs.writeFileSync(
              path.join(scriptsDir, 'build-xcframework.sh'),
              [
                '#!/bin/bash',
                'set -euo pipefail',
                ': "${PODS_ROOT:?}" "${EXPO_CUSTOM_BUILD_ROOT:?}"',
                `SLICE_DIR="$EXPO_CUSTOM_BUILD_ROOT/Products/ExpoModulesJSI.xcframework/${SLICE}"`,
                'mkdir -p "$SLICE_DIR/ExpoModulesJSI.framework"',
                'touch "$SLICE_DIR/ExpoModulesJSI.framework/ExpoModulesJSI" "$SLICE_DIR/ExpoModulesJSI.framework/Info.plist"',
                'if [ -n "${STUB_BUILD_LOG:-}" ]; then',
                '  echo start >>"$STUB_BUILD_LOG"',
                '  sleep 1',
                '  echo end >>"$STUB_BUILD_LOG"',
                'fi',
                'if [ -n "${STUB_WITH_DSYM:-}" ]; then',
                '  mkdir -p "$SLICE_DIR/ExpoModulesJSI.framework.dSYM/Contents"',
                '  touch "$SLICE_DIR/ExpoModulesJSI.framework.dSYM/Contents/Info.plist"',
                'fi',
                '',
              ].join('\n'),
              { mode: 0o755 }
            );
            const xcframeworks = path.join(tmp, 'build', 'xcframeworks');
            const reactHeaders = path.join(
              xcframeworks,
              'ReactNativeHeaders.xcframework',
              SLICE,
              'Headers'
            );
            fs.mkdirSync(path.join(reactHeaders, 'hermes'), { recursive: true });
            fs.writeFileSync(path.join(reactHeaders, 'hermes', 'hermes.h'), '');
            fs.mkdirSync(
              path.join(
                xcframeworks,
                'ReactNativeDependenciesHeaders.xcframework',
                SLICE,
                'Headers',
                'folly'
              ),
              { recursive: true }
            );
            fs.writeFileSync(
              path.join(tmp, 'package.json'),
              JSON.stringify({ name: 'react-native', version: '0.88.0' })
            );
            dsymFolder = path.join(tmp, 'dsyms');
          });

          const runStubbedScript = (env, options) =>
            spawnSync('bash', [script], {
              ...options,
              encoding: 'utf8',
              env: {
                PATH: process.env.PATH,
                RN_DIR: tmp,
                PLATFORM_NAME: 'iphonesimulator',
                SRCROOT: tmp,
                OBJROOT: path.join(tmp, 'obj'),
                BUILT_PRODUCTS_DIR: path.join(tmp, 'products'),
                TARGET_BUILD_DIR: path.join(tmp, 'target'),
                WRAPPER_EXTENSION: 'app',
                FRAMEWORKS_FOLDER_PATH: 'Frameworks',
                CODE_SIGNING_ALLOWED: 'NO',
                DWARF_DSYM_FOLDER_PATH: dsymFolder,
                ...env,
              },
            });

          const expectFrameworkCopied = () => {
            for (const dir of [
              path.join(tmp, 'products'),
              path.join(tmp, 'target', 'Frameworks'),
            ]) {
              expect(
                fs.existsSync(path.join(dir, 'ExpoModulesJSI.framework', 'ExpoModulesJSI'))
              ).toBe(true);
            }
          };

          it("copies the framework's dSYM into the app's dSYM folder", () => {
            const result = runStubbedScript({ STUB_WITH_DSYM: '1' });
            expect(result.stderr).toBe('');
            expect(result.status).toBe(0);
            expectFrameworkCopied();
            expect(
              fs.existsSync(
                path.join(dsymFolder, 'ExpoModulesJSI.framework.dSYM', 'Contents', 'Info.plist')
              )
            ).toBe(true);
          });

          it('copies no dSYM when the build produced none', () => {
            const result = runStubbedScript();
            expect(result.stderr).toBe('');
            expect(result.status).toBe(0);
            expectFrameworkCopied();
            expect(fs.existsSync(path.join(dsymFolder, 'ExpoModulesJSI.framework.dSYM'))).toBe(
              false
            );
          });

          it('copies no dSYM when DWARF_DSYM_FOLDER_PATH is empty', () => {
            const result = runStubbedScript({ STUB_WITH_DSYM: '1', DWARF_DSYM_FOLDER_PATH: '' });
            expect(result.stderr).not.toContain('unbound variable');
            expect(result.status).toBe(0);
            expectFrameworkCopied();
            expect(fs.existsSync(dsymFolder)).toBe(false);
          });

          it('runs one build at a time when two targets share the build folder', async () => {
            const buildLog = path.join(tmp, 'build.log');
            const runInBackground = (targetBuildDir) =>
              new Promise((resolve) => {
                const child = spawn('bash', [script], {
                  env: {
                    PATH: process.env.PATH,
                    RN_DIR: tmp,
                    PLATFORM_NAME: 'iphonesimulator',
                    SRCROOT: tmp,
                    OBJROOT: path.join(tmp, 'obj'),
                    BUILT_PRODUCTS_DIR: path.join(tmp, 'products'),
                    TARGET_BUILD_DIR: path.join(tmp, targetBuildDir),
                    FRAMEWORKS_FOLDER_PATH: 'Frameworks',
                    CODE_SIGNING_ALLOWED: 'NO',
                    STUB_BUILD_LOG: buildLog,
                  },
                });
                child.on('close', resolve);
              });

            const statuses = await Promise.all([
              runInBackground('app'),
              runInBackground('framework'),
            ]);

            expect(statuses).toEqual([0, 0]);
            expect(fs.readFileSync(buildLog, 'utf8').split('\n')).toEqual([
              'start',
              'end',
              'start',
              'end',
              '',
            ]);
          }, 20000);

          const lockFile = () => {
            const lock = path.join(tmp, 'obj', 'ExpoModulesJSI', 'build.lock');
            fs.mkdirSync(path.dirname(lock), { recursive: true });
            return lock;
          };

          it('does not wait for a build that was killed while it held the lock', async () => {
            const buildLog = path.join(tmp, 'build.log');
            const killed = spawn('bash', [script], {
              detached: true,
              env: {
                PATH: process.env.PATH,
                RN_DIR: tmp,
                PLATFORM_NAME: 'iphonesimulator',
                SRCROOT: tmp,
                OBJROOT: path.join(tmp, 'obj'),
                BUILT_PRODUCTS_DIR: path.join(tmp, 'products'),
                TARGET_BUILD_DIR: path.join(tmp, 'target'),
                FRAMEWORKS_FOLDER_PATH: 'Frameworks',
                CODE_SIGNING_ALLOWED: 'NO',
                STUB_BUILD_LOG: buildLog,
              },
            });
            const closed = new Promise((resolve) => killed.on('close', resolve));
            while (!fs.existsSync(buildLog)) {
              await new Promise((resolve) => setTimeout(resolve, 50));
            }
            process.kill(-killed.pid, 'SIGKILL');
            await closed;

            const result = runStubbedScript(
              { EXPO_JSI_LOCK_TIMEOUT_SECONDS: '2' },
              { timeout: 10000 }
            );
            expect(result.stderr).toBe('');
            expect(result.status).toBe(0);
            expectFrameworkCopied();
          }, 20000);

          it('fails after the lock timeout while a running build holds the lock', async () => {
            const lock = lockFile();
            const holder = spawn('/usr/bin/lockf', [lock, 'sh', '-c', 'echo locked; sleep 10']);
            try {
              await new Promise((resolve) => holder.stdout.once('data', resolve));
              const result = runStubbedScript(
                { EXPO_JSI_LOCK_TIMEOUT_SECONDS: '2' },
                { timeout: 10000 }
              );
              expect(result.stdout).toContain('Waiting');
              expect(result.status).toBe(1);
              expect(result.stderr).toContain(`held the lock ${lock} for 2s`);
            } finally {
              holder.kill();
            }
          }, 20000);

          it('links but does not embed the framework in a framework target', () => {
            const result = runStubbedScript({
              WRAPPER_EXTENSION: 'framework',
              FRAMEWORKS_FOLDER_PATH: 'MyKit.framework/Frameworks',
            });
            expect(result.stderr).toBe('');
            expect(result.status).toBe(0);
            expect(
              fs.existsSync(
                path.join(tmp, 'products', 'ExpoModulesJSI.framework', 'ExpoModulesJSI')
              )
            ).toBe(true);
            expect(fs.existsSync(path.join(tmp, 'target', 'MyKit.framework'))).toBe(false);
          });

          it('removes an embedded copy left by an earlier build of a framework target', () => {
            const nested = path.join(tmp, 'target', 'MyKit.framework', 'Frameworks');
            fs.mkdirSync(path.join(nested, 'ExpoModulesJSI.framework'), { recursive: true });
            const result = runStubbedScript({
              WRAPPER_EXTENSION: 'framework',
              FRAMEWORKS_FOLDER_PATH: 'MyKit.framework/Frameworks',
            });
            expect(result.status).toBe(0);
            expect(fs.existsSync(nested)).toBe(false);
            expect(fs.existsSync(path.join(tmp, 'target', 'MyKit.framework'))).toBe(true);
          });
        }
      );
    });

    it('builds, copies, embeds and signs the framework', () => {
      const body = fs.readFileSync(PACKAGE_SCRIPT_PATH, 'utf8');
      expect(body).toContain('"$JSI_DIR/apple/scripts/build-xcframework.sh"');
      expect(body).toContain('$BUILT_PRODUCTS_DIR/ExpoModulesJSI.framework/');
      expect(body).toContain(
        'EMBEDDED="$TARGET_BUILD_DIR/$FRAMEWORKS_FOLDER_PATH/ExpoModulesJSI.framework"'
      );
      expect(body).toContain('/usr/bin/codesign');
      expect(body).toContain('DWARF_DSYM_FOLDER_PATH');
    });

    // Inside node_modules the package directory may be read-only and is shared by every
    // build folder, so all build state lives under the build folder's OBJROOT.
    it('keeps the build of expo-modules-jsi under the build folder', () => {
      const body = fs.readFileSync(PACKAGE_SCRIPT_PATH, 'utf8');
      expect(body).toContain('JSI_ROOT="$OBJROOT/ExpoModulesJSI"');
      expect(body).toContain('EXPO_CUSTOM_BUILD_ROOT="$JSI_ROOT/custom-build"');
    });

    it('does not resolve node or packages itself', () => {
      const body = fs.readFileSync(PACKAGE_SCRIPT_PATH, 'utf8');
      expect(body).not.toContain('NODE_BINARY');
      expect(body).not.toContain('require.resolve');
    });
  });
});
