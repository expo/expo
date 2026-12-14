/**
 * The facts about the app's Xcode target that the modules-provider generator
 * needs and RN's `PluginContext` does not carry: the target name, the
 * code-signing entitlements file, and the Podfile properties file. CocoaPods
 * reads all three off the target it integrates (project_integrator.rb); under
 * SwiftPM the plugin never sees that target, so each is derived from disk.
 */

'use strict';

const { IOSConfig } = require('@expo/config-plugins');
const autolinking = require('expo-modules-autolinking/exports');
const fs = require('fs');
const path = require('path');

// Not a dependency of this package; resolving it through config-plugins also
// yields the exact parser IOSConfig's helpers expect.
const xcode = require(
  require.resolve('xcode', { paths: [path.dirname(require.resolve('@expo/config-plugins'))] })
);

const { spmUpdateCommand } = require('./commands');
const { immediateDiagnostics, pluginError, rerunSpmUpdate } = require('./diagnostics');

/** Written by RN's SwiftPM injector into the .xcodeproj it modified. */
const INJECTION_MARKER = '.spm-injected.json';

/** In the order IOSConfig.Paths.getAllPBXProjectPaths picks them, which prebuild writes through. */
function listXcodeProjects(appRoot) {
  try {
    return fs
      .readdirSync(appRoot)
      .filter((name) => name.endsWith('.xcodeproj'))
      .sort((a, b) => a.localeCompare(b))
      .map((name) => path.join(appRoot, name))
      .filter((project) => isFile(path.join(project, 'project.pbxproj')));
  } catch {
    return [];
  }
}

/**
 * The project RN injected into and the target it names, per the marker on disk.
 *
 * Deliberately not `process.env.TARGET_NAME`: the plugin runs both outside
 * Xcode (`react-native spm sync`) and inside a build, and for the test target
 * as well as the app target. A value that differs between those runs would
 * rewrite the provider's contents each time, and the generator only
 * short-circuits when the contents are unchanged — so every switch would
 * recompile the registry. The marker names the target that actually compiles
 * the provider, whoever is asking.
 */
function readInjectionMarker(appRoot, projects, diagnostics) {
  const markers = projects
    .map((project) => path.join(project, INJECTION_MARKER))
    .filter((marker) => fs.existsSync(marker));
  if (markers.length > 1) {
    // RN injects into the first project it finds; matching that guess could
    // register inline modules against a target nobody builds. Say so instead —
    // a dropped --target-name is otherwise invisible until runtime.
    diagnostics.warning({
      what: 'The Expo module registry will not register inline modules.',
      why:
        `${markers.length} Xcode projects under ${appRoot} carry a SwiftPM injection marker ` +
        `(${markers.map((m) => path.basename(path.dirname(m))).join(', ')}), so the app target is ambiguous.`,
      next: `Delete the ${INJECTION_MARKER} marker of the project you no longer build.`,
    });
  }
  if (markers.length !== 1) return null;
  const project = path.dirname(markers[0]);
  try {
    const { target } = JSON.parse(fs.readFileSync(markers[0], 'utf8'));
    return { project, targetName: typeof target === 'string' && target.length > 0 ? target : null };
  } catch {
    return { project, targetName: null };
  }
}

function isFile(candidate) {
  try {
    return fs.statSync(candidate).isFile();
  } catch {
    return false;
  }
}

/** Xcode expands both `$(SRCROOT)` and `${SRCROOT}`; neither can be expanded here. */
const BUILD_VARIABLE = /\$[({]/;

const NO_APP_GROUPS = 'The Expo module registry will report no app groups.';

function warnUnreadableProject(appRoot, projectPath, error, diagnostics) {
  diagnostics.warning({
    what: `${NO_APP_GROUPS} Modules that rely on an app group will not find one at runtime.`,
    why: `The Xcode project ${projectPath ?? `under ${appRoot}`} could not be read (${error.message}).`,
    next: `Make sure the Xcode project in ${appRoot} has a readable project.pbxproj. ${rerunSpmUpdate()}`,
  });
}

/** The native target the registry is generated for, with its project, or null. */
function findTarget(appRoot, projectPath, targetName, diagnostics) {
  let project;
  try {
    if (projectPath == null) throw new Error('no .xcodeproj with a project.pbxproj was found');
    project = xcode.project(path.join(projectPath, 'project.pbxproj'));
    project.parseSync();
  } catch (error) {
    warnUnreadableProject(appRoot, projectPath, error, diagnostics);
    return null;
  }
  try {
    const [, target] =
      targetName != null
        ? IOSConfig.Target.findNativeTargetByName(project, targetName)
        : IOSConfig.Target.findFirstNativeTarget(project);
    return { project, target };
  } catch {
    diagnostics.warning(
      targetName != null
        ? {
            what: NO_APP_GROUPS,
            why:
              `The Xcode project under ${appRoot} has no target "${targetName}", which is the target ` +
              'its SwiftPM injection marker names. The target was most likely renamed after the last sync.',
            next: `Run \`${spmUpdateCommand()}\` again to re-inject it.`,
          }
        : {
            what: NO_APP_GROUPS,
            why: `The Xcode project under ${appRoot} has no application target.`,
            next: 'Regenerate the project with `npx expo prebuild`.',
          }
    );
    return null;
  }
}

/**
 * The app target's CODE_SIGN_ENTITLEMENTS file. Without it the generated
 * provider reports empty app groups to every module that asks for them.
 *
 * Every build configuration of the target is scanned, because an app that signs
 * entitlements only in Debug still needs them in the registry. Where they
 * disagree the first file that EXISTS wins — CocoaPods takes the first declared
 * one, but a declared path with nothing behind it yields an empty registry, and
 * the configurations are not iterated in the order the target lists them anyway.
 */
function findEntitlementsFile(appRoot, projectPath, targetName, diagnostics) {
  const found = findTarget(appRoot, projectPath, targetName, diagnostics);
  if (found == null) return null;
  const { project, target } = found;
  const name = IOSConfig.XcodeUtils.unquote(String(target.name));

  let configurations;
  try {
    configurations = IOSConfig.XcodeUtils.getBuildConfigurationsForListId(
      project,
      target.buildConfigurationList
    );
  } catch (error) {
    warnUnreadableProject(appRoot, projectPath, error, diagnostics);
    return null;
  }

  const declared = [];
  for (const [, configuration] of configurations) {
    const setting = configuration.buildSettings?.CODE_SIGN_ENTITLEMENTS;
    if (setting == null) continue;
    const value = IOSConfig.XcodeUtils.unquote(String(setting)).trim();
    // An empty setting would resolve to the project directory, which exists.
    if (value.length === 0) continue;
    if (BUILD_VARIABLE.test(value)) {
      diagnostics.warning({
        what: `The Expo module registry ignores the entitlements of one build configuration of target "${name}".`,
        why: `Its entitlements path (${value}) is built from Xcode build settings, which the plugin cannot expand.`,
        next: `To include them, set CODE_SIGN_ENTITLEMENTS to a path without build settings. ${rerunSpmUpdate()}`,
      });
      continue;
    }
    const file = path.resolve(appRoot, value);
    if (!declared.includes(file)) declared.push(file);
  }

  const entitlementPath = declared.find(isFile) ?? null;
  // Declaring nothing is the common case and needs no comment; declaring
  // something that is not there always does.
  if (entitlementPath == null && declared.length > 0) {
    diagnostics.warning({
      what: NO_APP_GROUPS,
      why: `Target "${name}" declares an entitlements file that is not on disk (${declared.join(', ')}).`,
      next:
        'Point CODE_SIGN_ENTITLEMENTS at the file the target really uses, then re-run ' +
        `\`${spmUpdateCommand()}\`.`,
    });
  } else if (declared.length > 1) {
    diagnostics.warning({
      what:
        `The Expo module registry is generated against ${entitlementPath}, ignoring ` +
        `${declared.filter((file) => file !== entitlementPath).join(', ')}.`,
      why: `The build configurations of target "${name}" declare different entitlements files, and the registry takes the first one on disk.`,
      next: `If the app groups differ between those files, make every build configuration use the same one. ${rerunSpmUpdate()}`,
    });
  }
  return entitlementPath;
}

/**
 * @param appRoot the Xcode project directory (`<app>/ios`), i.e. `context.appRoot`.
 * @param diagnostics where the warnings go; they print at once when omitted.
 * @returns each value, or null when it cannot be derived unambiguously — the
 * generator then falls back to what it does for an app that has none.
 */
function resolveAppTarget(appRoot, diagnostics = immediateDiagnostics) {
  const projects = listXcodeProjects(appRoot);
  const marker = readInjectionMarker(appRoot, projects, diagnostics);
  const targetName = marker?.targetName ?? null;
  const podfilePropertiesPath = path.join(appRoot, 'Podfile.properties.json');
  return {
    targetName,
    entitlementPath: findEntitlementsFile(
      appRoot,
      marker?.project ?? projects[0],
      targetName,
      diagnostics
    ),
    podfilePropertiesPath: fs.existsSync(podfilePropertiesPath) ? podfilePropertiesPath : null,
  };
}

/**
 * Podfile.properties.json. Missing → {}; present but unusable → throw, since every gate would
 * silently fall to its default. This intentionally differs from
 * precompiled_modules.rb#read_podfile_properties and the Podfile template, which both rescue an
 * invalid file to {}.
 */
function readPodfileProperties(propertiesPath) {
  if (typeof propertiesPath !== 'string' || propertiesPath.length === 0) return {};
  try {
    return autolinking.readPodfileProperties(propertiesPath, { strict: true });
  } catch (error) {
    if (!(error instanceof autolinking.PodfilePropertiesError)) throw error;
    throw unusablePropertiesError(error.propertiesPath, error.reason, { cause: error.cause });
  }
}

const DISABLE_LIBDAV1D_PROPERTY = 'expo-image.disable-libdav1d';

/**
 * Fills in `expo-image.disable-libdav1d` from `EXPO_IMAGE_DISABLE_LIBDAV1D` when the file has no
 * key, as ExpoImage.podspec does. Returns a new object.
 */
function applyEnvironmentDefaults(properties, env) {
  const value = env.EXPO_IMAGE_DISABLE_LIBDAV1D;
  if (properties[DISABLE_LIBDAV1D_PROPERTY] != null || !value) return { ...properties };
  return { ...properties, [DISABLE_LIBDAV1D_PROPERTY]: String(value === '1' || value === 'true') };
}

function unusablePropertiesError(propertiesPath, reason, options) {
  return pluginError(
    {
      what: `${propertiesPath} could not be read as Podfile properties (${reason}), so the plugin cannot tell which products this app links.`,
      why: "Carrying on would read every property as unset and leave each gated product to its own default instead of the app's configuration, which only shows up at runtime, so the sync stops here.",
      how: `Restore the file to a JSON object of properties, then re-run \`${spmUpdateCommand()}\`.`,
    },
    options
  );
}

function xcodeProjectsContaining(appRoot, text) {
  return listXcodeProjects(appRoot).filter((project) =>
    fs.readFileSync(path.join(project, 'project.pbxproj'), 'utf8').includes(text)
  );
}

module.exports = {
  applyEnvironmentDefaults,
  readPodfileProperties,
  resolveAppTarget,
  xcodeProjectsContaining,
};
