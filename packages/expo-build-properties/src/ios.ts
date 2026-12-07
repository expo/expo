import type { ConfigPlugin, XcodeProject } from 'expo/config-plugins';
import {
  IOSConfig,
  withInfoPlist,
  withPodfileProperties,
  withXcodeProject,
} from 'expo/config-plugins';

import type { PluginConfigType } from './pluginConfig';
import { resolveConfigValue } from './pluginConfig';

const { createBuildPodfilePropsConfigPlugin } = IOSConfig.BuildProperties;

/**
 * Removes `apple.swiftPackages` when `ios.swiftPackages` is `[]`. The property rules of
 * `withIosBuildProperties` only set properties, and leaving one alone when its option is unset
 * keeps the packages when another plugin applies expo-build-properties without them.
 */
export const withIosSwiftPackagesRemoval: ConfigPlugin<PluginConfigType> = (config, props) =>
  props.ios?.swiftPackages?.length === 0
    ? withPodfileProperties(config, (config) => {
        delete config.modResults['apple.swiftPackages'];
        return config;
      })
    : config;

export const withIosBuildProperties = createBuildPodfilePropsConfigPlugin<PluginConfigType>(
  [
    {
      propName: 'ios.useFrameworks',
      propValueGetter: (config) => config.ios?.useFrameworks,
    },
    {
      propName: 'ios.forceStaticLinking',
      propValueGetter: (config) => JSON.stringify(config.ios?.forceStaticLinking ?? []),
    },
    {
      propName: 'EX_DEV_CLIENT_NETWORK_INSPECTOR',
      propValueGetter: (config) => (config.ios?.networkInspector ?? true).toString(),
    },
    {
      propName: 'apple.extraPods',
      propValueGetter: (config) => {
        const extraPods = config.ios?.extraPods ?? [];
        return extraPods.length > 0 ? JSON.stringify(extraPods) : undefined;
      },
    },
    {
      propName: 'apple.swiftPackages',
      propValueGetter: (config) => {
        const swiftPackages = config.ios?.swiftPackages ?? [];
        return swiftPackages.length > 0 ? JSON.stringify(swiftPackages) : undefined;
      },
    },
    {
      propName: 'apple.ccacheEnabled',
      propValueGetter: (config) => config.ios?.ccacheEnabled?.toString(),
    },
    {
      propName: 'apple.privacyManifestAggregationEnabled',
      propValueGetter: (config) =>
        (config.ios?.privacyManifestAggregationEnabled ?? true).toString(),
    },
    {
      propName: 'ios.buildReactNativeFromSource',
      propValueGetter: (config) =>
        resolveConfigValue(config, 'ios', 'buildReactNativeFromSource')?.toString(),
    },
    {
      propName: 'EXPO_USE_PRECOMPILED_MODULES',
      propValueGetter: (config) => (config.ios?.usePrecompiledModules ?? true).toString(),
    },
  ],
  'withIosBuildProperties'
);

/** @deprecated use built-in `ios.deploymentTarget` property instead. */
export const withIosDeploymentTarget: ConfigPlugin<PluginConfigType> = (config, props) => {
  const deploymentTarget = props.ios?.deploymentTarget;
  if (!deploymentTarget) {
    return config;
  }

  // Updates deployment target in app xcodeproj
  config = withIosDeploymentTargetXcodeProject(config, { deploymentTarget });

  // Updates deployment target in Podfile (Pods project)
  config = withIosDeploymentTargetPodfile(config, props);

  return config;
};

export const withIosInfoPlist: ConfigPlugin<PluginConfigType> = (config, props) => {
  const reactNativeReleaseLevel = resolveConfigValue(props, 'ios', 'reactNativeReleaseLevel');
  if (reactNativeReleaseLevel) {
    config = withIosReactNativeReleaseLevel(config, { reactNativeReleaseLevel });
  }
  const networkInspector = props.ios?.networkInspector;
  if (networkInspector != null) {
    config = withIosNetworkInspector(config, { networkInspector });
  }

  return config;
};

export const withIosRegions: ConfigPlugin<PluginConfigType> = (config, props) => {
  const { developmentRegion, knownRegions } = props.ios ?? {};
  if (!developmentRegion && !knownRegions) {
    return config;
  }

  return withXcodeProject(config, (config) => {
    config.modResults = updateRegionsXcodeProject(config.modResults, {
      developmentRegion,
      knownRegions,
    });
    return config;
  });
};

// expo-dev-launcher reads this key at runtime in every iOS Debug build. The
// `EX_DEV_CLIENT_NETWORK_INSPECTOR` Podfile property is kept for older versions of expo-dev-launcher.
const withIosNetworkInspector: ConfigPlugin<{ networkInspector: boolean }> = (
  config,
  { networkInspector }
) => {
  return withInfoPlist(config, (config) => {
    if (networkInspector) {
      delete config.modResults.EXDevClientNetworkInspector;
    } else {
      config.modResults.EXDevClientNetworkInspector = false;
    }
    return config;
  });
};

// Xcode quotes region names that contain characters such as `-` (for example, `"zh-Hans"`).
function quoteRegion(region: string): string {
  return /^[A-Za-z0-9_]+$/.test(region) ? region : `"${region}"`;
}

function unquoteRegion(region: string): string {
  return region.replace(/^"(.*)"$/, '$1');
}

export function updateRegionsXcodeProject(
  project: XcodeProject,
  { developmentRegion, knownRegions }: { developmentRegion?: string; knownRegions?: string[] }
): XcodeProject {
  const { firstProject } = project.getFirstProject();
  if (developmentRegion) {
    firstProject.developmentRegion = quoteRegion(developmentRegion);
  }

  const regions = knownRegions
    ? ['Base', ...knownRegions]
    : (firstProject.knownRegions ?? []).map(unquoteRegion);
  const resolvedDevelopmentRegion = unquoteRegion(firstProject.developmentRegion ?? 'en');
  firstProject.knownRegions = [...new Set([resolvedDevelopmentRegion, ...regions])].map(
    quoteRegion
  );
  return project;
}

const withIosReactNativeReleaseLevel: ConfigPlugin<{
  reactNativeReleaseLevel: 'stable' | 'canary' | 'experimental';
}> = (config, { reactNativeReleaseLevel }) => {
  return withInfoPlist(config, (config) => {
    config.modResults['ReactNativeReleaseLevel'] = reactNativeReleaseLevel;
    return config;
  });
};

const withIosDeploymentTargetXcodeProject: ConfigPlugin<{ deploymentTarget: string }> = (
  config,
  props
) => {
  return withXcodeProject(config, (config) => {
    config.modResults = updateDeploymentTargetXcodeProject(
      config.modResults,
      props.deploymentTarget
    );
    return config;
  });
};

function updateDeploymentTargetXcodeProject(
  project: XcodeProject,
  deploymentTarget: string
): XcodeProject {
  const { Target } = IOSConfig;
  const targetBuildConfigListIds = Target.getNativeTargets(project)
    .filter(([_, target]) => Target.isTargetOfType(target, Target.TargetType.APPLICATION))
    .map(([_, target]) => target.buildConfigurationList);

  for (const buildConfigListId of targetBuildConfigListIds) {
    for (const [, configurations] of IOSConfig.XcodeUtils.getBuildConfigurationsForListId(
      project,
      buildConfigListId
    )) {
      const { buildSettings } = configurations;
      if (buildSettings?.IPHONEOS_DEPLOYMENT_TARGET) {
        buildSettings.IPHONEOS_DEPLOYMENT_TARGET = deploymentTarget;
      }
    }
  }
  return project;
}

const withIosDeploymentTargetPodfile = createBuildPodfilePropsConfigPlugin<PluginConfigType>(
  [
    {
      propName: 'ios.deploymentTarget',
      propValueGetter: (config) => config.ios?.deploymentTarget,
    },
  ],
  'withIosDeploymentTargetPodfile'
);
