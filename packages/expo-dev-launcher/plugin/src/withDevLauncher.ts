import {
  createRunOncePlugin,
  AndroidConfig,
  withInfoPlist,
  withAndroidManifest,
  withBaseMod,
  type ConfigPlugin,
  type XcodeProject,
} from 'expo/config-plugins';

import { PluginConfigType, validateConfig } from './pluginConfig';

const pkg = require('../../package.json');

/**
 * Adds a build phase script that strips dev-launcher-specific local network permission keys
 * from release builds. It keeps the keys in any debug build, detected via the DEBUG compile
 * condition rather than the configuration name, so custom debug configurations (e.g. "Dev",
 * "Staging") keep working. Only the dev-launcher entries are removed from release builds.
 *
 * IMPORTANT: This script only removes _expo._tcp Bonjour services and the dev-launcher
 * usage description. Any other Bonjour services or custom local network descriptions
 * added by the app will be preserved in release builds.
 */
export const withStripLocalNetworkKeysForRelease: ConfigPlugin = (config) => {
  return withBaseMod<XcodeProject>(config, {
    platform: 'ios',
    mod: 'xcodeproj',
    isProvider: false,
    async action({ modRequest: { nextMod, ...modRequest }, ...config }) {
      const results = await nextMod!({ ...config, modRequest });
      addStripLocalNetworkKeysPhase(results.modResults, modRequest.projectName);
      return results;
    },
  });
};

const STRIP_PHASE_NAME = '[Expo Dev Launcher] Strip Local Network Keys for Release';

type BuildPhaseReference = { value: string; comment?: string };

function unquote(value: unknown): string {
  return typeof value === 'string' ? value.replace(/^"(.*)"$/, '$1') : '';
}

function copiesAppExtension(project: XcodeProject, phase: BuildPhaseReference): boolean {
  const objects: Record<string, Record<string, any> | undefined> = project.hash.project.objects;
  const copyPhase = objects.PBXCopyFilesBuildPhase?.[phase.value];
  if (!copyPhase) {
    return false;
  }
  return (copyPhase.files ?? []).some((file: BuildPhaseReference) => {
    const fileRef = objects.PBXBuildFile?.[file.value]?.fileRef;
    const reference = objects.PBXFileReference?.[fileRef] ?? objects.PBXReferenceProxy?.[fileRef];
    return [reference?.path, reference?.name].some((name) => unquote(name).endsWith('.appex'));
  });
}

function getStripPhaseIndex(project: XcodeProject, targetPhases: BuildPhaseReference[]): number {
  const lastAppExtensionCopyIdx = targetPhases.findLastIndex((phase) =>
    copiesAppExtension(project, phase)
  );
  if (lastAppExtensionCopyIdx >= 0) {
    return lastAppExtensionCopyIdx + 1;
  }
  const firstEmbedIdx = targetPhases.findIndex((phase) =>
    /^Embed |^\[CP\] Embed /.test(phase.comment ?? '')
  );
  return firstEmbedIdx >= 0 ? firstEmbedIdx : targetPhases.length;
}

export function addStripLocalNetworkKeysPhase(project: XcodeProject, targetName?: string) {
  const nativeTargetId = project.findTargetKey(targetName ?? '');
  if (!nativeTargetId) {
    console.warn(
      `[Expo Dev Launcher] Could not find target "${targetName}" to add build phase script`
    );
    return;
  }

  const hasPhase = (project.pbxNativeTargetSection()[nativeTargetId]?.buildPhases ?? []).some(
    (phase: BuildPhaseReference) => phase.comment === STRIP_PHASE_NAME
  );

  if (!hasPhase) {
    project.addBuildPhase(
      [],
      'PBXShellScriptBuildPhase',
      STRIP_PHASE_NAME,
      nativeTargetId,
      {
        shellPath: '/bin/sh',
        shellScript: `# Strip dev-launcher-specific local network permission keys from release builds.
# This only removes _expo._tcp Bonjour services and the dev-launcher usage description.
# Other Bonjour services and custom descriptions are preserved for production use.
#
# Detect debug builds via the DEBUG compile condition rather than the configuration name,
# so custom debug configurations (e.g. "Dev", "Staging") that define DEBUG keep the keys.
case " $SWIFT_ACTIVE_COMPILATION_CONDITIONS " in
  *" DEBUG "*) IS_DEBUG_BUILD=1 ;;
  *) IS_DEBUG_BUILD=0 ;;
esac

if [ "$IS_DEBUG_BUILD" != "1" ]; then
  PLIST_PATH="\${TARGET_BUILD_DIR}/\${INFOPLIST_PATH}"
  if [ -f "$PLIST_PATH" ]; then
    # Check if NSBonjourServices exists
    if /usr/libexec/PlistBuddy -c "Print :NSBonjourServices" "$PLIST_PATH" >/dev/null 2>&1; then
      # Get the count of services
      COUNT=$(/usr/libexec/PlistBuddy -c "Print :NSBonjourServices" "$PLIST_PATH" 2>/dev/null | grep "^    " | wc -l | tr -d ' ')

      # Remove _expo._tcp
      for ((i=COUNT-1; i>=0; i--)); do
        SERVICE=$(/usr/libexec/PlistBuddy -c "Print :NSBonjourServices:$i" "$PLIST_PATH" 2>/dev/null || echo "")
        if echo "$SERVICE" | grep -q "_expo._tcp"; then
          /usr/libexec/PlistBuddy -c "Delete :NSBonjourServices:$i" "$PLIST_PATH" 2>/dev/null || true
        fi
      done

      # If the array is now empty, remove it entirely
      REMAINING=$(/usr/libexec/PlistBuddy -c "Print :NSBonjourServices" "$PLIST_PATH" 2>/dev/null | grep "^    " | wc -l | tr -d ' ')
      if [ "$REMAINING" -eq "0" ]; then
        /usr/libexec/PlistBuddy -c "Delete :NSBonjourServices" "$PLIST_PATH" 2>/dev/null || true
      fi
    fi

    # Only delete the description if it matches the dev-launcher default text
    DESC=$(/usr/libexec/PlistBuddy -c "Print :NSLocalNetworkUsageDescription" "$PLIST_PATH" 2>/dev/null || echo "")
    if echo "$DESC" | grep -q "Expo Dev Launcher"; then
      /usr/libexec/PlistBuddy -c "Delete :NSLocalNetworkUsageDescription" "$PLIST_PATH" 2>/dev/null || true
    fi
  fi
fi
`,
      },
      undefined
    );
  }

  const targetPhases: BuildPhaseReference[] =
    project.pbxNativeTargetSection()[nativeTargetId]?.buildPhases ?? [];
  const stripPhaseIdx = targetPhases.findIndex((phase) => phase.comment === STRIP_PHASE_NAME);
  const [stripPhase] = stripPhaseIdx >= 0 ? targetPhases.splice(stripPhaseIdx, 1) : [];
  if (stripPhase) {
    targetPhases.splice(getStripPhaseIndex(project, targetPhases), 0, stripPhase);
  }
}

/**
 * Adds the required Info.plist keys for local network permission.
 * Only adds _expo._tcp to the Bonjour services array and sets the usage description
 * if one doesn't already exist (preserving custom descriptions).
 */
const withLocalNetworkPermission: ConfigPlugin = (config) => {
  return withInfoPlist(config, (config) => {
    const bonjourServices = (config.modResults.NSBonjourServices as string[] | undefined) ?? [];

    const hasExpoService = bonjourServices.some(
      (service) => service.toLowerCase().replace(/\.$/, '') === '_expo._tcp'
    );

    if (!hasExpoService) {
      bonjourServices.push('_expo._tcp');
    }
    config.modResults.NSBonjourServices = bonjourServices;

    if (!config.modResults.NSLocalNetworkUsageDescription) {
      config.modResults.NSLocalNetworkUsageDescription =
        'Expo Dev Launcher uses the local network to discover and connect to development servers running on your computer.';
    }

    return config;
  });
};

export default createRunOncePlugin<PluginConfigType>(
  (config, props = {}) => {
    validateConfig(props);

    const androidDefaultLaunchURL = props.android?.defaultLaunchURL ?? props.defaultLaunchURL;
    const iosDefaultLaunchURL = props.ios?.defaultLaunchURL ?? props.defaultLaunchURL;
    const iOSLaunchMode =
      props.ios?.launchMode ??
      props.launchMode ??
      props.ios?.launchModeExperimental ??
      props.launchModeExperimental;

    config = withInfoPlist(config, (config) => {
      if (iOSLaunchMode === 'launcher') {
        config.modResults['DEV_CLIENT_TRY_TO_LAUNCH_LAST_BUNDLE'] = false;
      }
      if (iosDefaultLaunchURL) {
        config.modResults['DEV_CLIENT_DEFAULT_LAUNCHER_URL'] = iosDefaultLaunchURL;
      }
      return config;
    });

    const iOSToolsButton = props.ios?.toolsButton ?? props.toolsButton;
    if (iOSToolsButton !== undefined) {
      config = withInfoPlist(config, (config) => {
        config.modResults['EXDevMenuShowFloatingActionButton'] = iOSToolsButton;
        return config;
      });
    }

    const iOSEmbeddedBundle = props.ios?.embeddedBundle ?? props.embeddedBundle;
    if (iOSEmbeddedBundle) {
      config = withInfoPlist(config, (config) => {
        config.modResults['EXDevClientEmbeddedBundle'] = true;
        return config;
      });
    }

    const iOSSkipOnboarding = props.ios?.skipOnboarding ?? props.skipOnboarding;
    if (iOSSkipOnboarding !== undefined) {
      config = withInfoPlist(config, (config) => {
        config.modResults['EXDevMenuIsOnboardingFinished'] = iOSSkipOnboarding;
        return config;
      });
    }

    const iOSShowMenuAtLaunch = props.ios?.showMenuAtLaunch ?? props.showMenuAtLaunch;
    if (iOSShowMenuAtLaunch !== undefined) {
      config = withInfoPlist(config, (config) => {
        config.modResults['EXDevMenuShowsAtLaunch'] = iOSShowMenuAtLaunch;
        return config;
      });
    }

    const androidLaunchMode =
      props.android?.launchMode ??
      props.launchMode ??
      props.android?.launchModeExperimental ??
      props.launchModeExperimental;

    config = withAndroidManifest(config, (config) => {
      const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
      if (androidLaunchMode === 'launcher') {
        AndroidConfig.Manifest.addMetaDataItemToMainApplication(
          mainApplication,
          'DEV_CLIENT_TRY_TO_LAUNCH_LAST_BUNDLE',
          false?.toString()
        );
      }
      if (androidDefaultLaunchURL) {
        AndroidConfig.Manifest.addMetaDataItemToMainApplication(
          mainApplication,
          'DEV_CLIENT_DEFAULT_LAUNCHER_URL',
          androidDefaultLaunchURL
        );
      }
      return config;
    });

    const androidToolsButton = props.android?.toolsButton ?? props.toolsButton;
    if (androidToolsButton !== undefined) {
      config = withAndroidManifest(config, (config) => {
        const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);

        AndroidConfig.Manifest.addMetaDataItemToMainApplication(
          mainApplication,
          'EXDevMenuShowFloatingActionButton',
          String(androidToolsButton)
        );
        return config;
      });
    }

    const androidEmbeddedBundle = props.android?.embeddedBundle ?? props.embeddedBundle;
    if (androidEmbeddedBundle) {
      config = withAndroidManifest(config, (config) => {
        const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);

        AndroidConfig.Manifest.addMetaDataItemToMainApplication(
          mainApplication,
          'EXDevClientEmbeddedBundle',
          String(true)
        );
        return config;
      });
    }

    const androidSkipOnboarding = props.android?.skipOnboarding ?? props.skipOnboarding;
    if (androidSkipOnboarding !== undefined) {
      config = withAndroidManifest(config, (config) => {
        const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);

        AndroidConfig.Manifest.addMetaDataItemToMainApplication(
          mainApplication,
          'EXDevMenuIsOnboardingFinished',
          String(androidSkipOnboarding)
        );
        return config;
      });
    }

    const androidShowMenuAtLaunch = props.android?.showMenuAtLaunch ?? props.showMenuAtLaunch;
    if (androidShowMenuAtLaunch !== undefined) {
      config = withAndroidManifest(config, (config) => {
        const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);

        AndroidConfig.Manifest.addMetaDataItemToMainApplication(
          mainApplication,
          'EXDevMenuShowsAtLaunch',
          String(androidShowMenuAtLaunch)
        );
        return config;
      });
    }

    config = withLocalNetworkPermission(config);
    config = withStripLocalNetworkKeysForRelease(config);

    return config;
  },
  pkg.name,
  pkg.version
);
