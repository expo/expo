import type { ExpoConfig, ProjectConfig } from '@expo/config';
import { getOriginalEnv } from '@expo/env';
import spawnAsync from '@expo/spawn-async';
import chalk from 'chalk';
import type { Props as SplashProps } from 'expo-splash-screen/plugin';
import type { Dirent } from 'fs';
import fs from 'fs/promises';
import path from 'path';
import semver from 'semver';

import type { LoadedModuleSource } from '../ExpoConfigLoader';
import { resolveExpoAutolinkingCliPath } from '../ExpoResolver';
import type { HashSource, NormalizedOptions } from '../Fingerprint.types';
import {
  getNodeModulesPackageJsonPath,
  isIgnoredPathWithMatchObjects,
  toPosixPath,
} from '../utils/Path';
import { profile } from '../utils/Profile';
import { normalizeAutolinkingConfig } from './AutolinkingConfig';
import { SourceSkips } from './SourceSkips';
import {
  createAutolinkingHashSourceAsync,
  getFileBasedHashSourceAsync,
  maybeGetRealPathAsync,
  readPackageIdentityAsync,
  relativizeJsonPaths,
  stringifyJsonSorted,
} from './Utils';

const debug = require('debug')('expo:fingerprint:sourcer:Expo');

export async function getExpoConfigSourcesAsync(
  projectRoot: string,
  config: ProjectConfig | null,
  loadedModules: LoadedModuleSource[] | null,
  options: NormalizedOptions
): Promise<HashSource[]> {
  if (options.sourceSkips & SourceSkips.ExpoConfigAll) {
    return [];
  }
  if (config == null) {
    return [];
  }

  const results: HashSource[] = [];
  let expoConfig = normalizeExpoConfig(config.exp, projectRoot, options);

  // external files in config
  const isAndroid = options.platforms.includes('android');
  const isIos = options.platforms.includes('ios');
  const splashScreenPluginProps = getConfigPluginProps<SplashProps>(
    expoConfig,
    'expo-splash-screen'
  );
  const fontPluginProps = getConfigPluginProps<{
    // Type mirrors FontProps from expo-font/plugin/src/withFonts.ts and must stay in sync with it
    fonts?: string[];
    android?: {
      fonts?: (string | { path?: string; fontDefinitions: { path?: string }[] })[];
    };
    ios?: { fonts?: string[] };
  }>(expoConfig, 'expo-font');

  const externalFiles = [
    // expo-font files
    ...(fontPluginProps?.fonts ?? []),
    ...(isIos ? (fontPluginProps?.ios?.fonts ?? []) : []),
    ...(isAndroid
      ? (fontPluginProps?.android?.fonts ?? []).flatMap((f) =>
          typeof f === 'string'
            ? [f]
            : // When a variable font file backs several definitions,
              // a family may name the file path once instead of each definition repeating it
              (f.fontDefinitions ?? []).map((d) => d.path ?? f.path)
        )
      : []),

    // icons
    expoConfig.icon,
    isAndroid ? expoConfig.android?.icon : undefined,
    ...(isIos ? collectIosIcons(expoConfig.ios?.icon) : []),
    isAndroid ? expoConfig.android?.adaptiveIcon?.foregroundImage : undefined,
    isAndroid ? expoConfig.android?.adaptiveIcon?.backgroundImage : undefined,

    // expo-splash-screen images
    splashScreenPluginProps?.image,
    splashScreenPluginProps?.dark?.image,
    isAndroid ? splashScreenPluginProps?.android?.image : undefined,
    isAndroid ? splashScreenPluginProps?.android?.mdpi : undefined,
    isAndroid ? splashScreenPluginProps?.android?.hdpi : undefined,
    isAndroid ? splashScreenPluginProps?.android?.xhdpi : undefined,
    isAndroid ? splashScreenPluginProps?.android?.xxhdpi : undefined,
    isAndroid ? splashScreenPluginProps?.android?.xxxhdpi : undefined,
    isAndroid ? splashScreenPluginProps?.android?.dark?.image : undefined,
    isAndroid ? splashScreenPluginProps?.android?.dark?.mdpi : undefined,
    isAndroid ? splashScreenPluginProps?.android?.dark?.hdpi : undefined,
    isAndroid ? splashScreenPluginProps?.android?.dark?.xhdpi : undefined,
    isAndroid ? splashScreenPluginProps?.android?.dark?.xxhdpi : undefined,
    isAndroid ? splashScreenPluginProps?.android?.dark?.xxxhdpi : undefined,
    isIos ? splashScreenPluginProps?.ios?.image : undefined,
    isIos ? splashScreenPluginProps?.ios?.tabletImage : undefined,
    isIos ? splashScreenPluginProps?.ios?.dark?.image : undefined,
    isIos ? splashScreenPluginProps?.ios?.dark?.tabletImage : undefined,

    // google service files
    isAndroid ? expoConfig.android?.googleServicesFile : undefined,
    isIos ? expoConfig.ios?.googleServicesFile : undefined,

    // expo-app-intents Siri skills
    isIos ? getSiriSkillsDirectory(expoConfig, projectRoot) : undefined,
  ]
    .filter((file): file is string => Boolean(file))
    .map((filePath) => ensureRelativePath(projectRoot, filePath));

  const externalFileSources = (
    await Promise.all(
      externalFiles.map((file) =>
        createHashSourceExternalFileAsync({ projectRoot, file, reason: 'expoConfigExternalFile' })
      )
    )
  ).filter(Boolean) as HashSource[];
  results.push(...externalFileSources);
  results.push(...(await getInlineModulesSourcesAsync(projectRoot, expoConfig, options)));

  expoConfig = postUpdateExpoConfig(expoConfig, projectRoot);
  results.push({
    type: 'contents',
    id: 'expoConfig',
    contents: stringifyJsonSorted(expoConfig),
    reasons: ['expoConfig'],
  });

  // config plugins
  // With `configPluginSourceType: 'package'`, node_modules plugin files collapse to their package
  // name+version; in-repo files and virtual modules are hashed directly.
  const configPluginModules: HashSource[] = await Promise.all(
    (loadedModules ?? []).map(async (loadedModule): Promise<HashSource> => {
      if (loadedModule.type === 'contents') {
        return {
          type: 'contents',
          id: loadedModule.id,
          contents: loadedModule.contents,
          reasons: ['expoConfigPlugins'],
        };
      }
      if (options.configPluginSourceType === 'package') {
        const packageJsonPath = getNodeModulesPackageJsonPath(loadedModule.path);
        if (packageJsonPath) {
          const identity = await readPackageIdentityAsync(path.join(projectRoot, packageJsonPath));
          if (identity) {
            return {
              type: 'package',
              ...identity,
              filePath: packageJsonPath,
              reasons: ['expoConfigPlugins'],
            };
          }
        }
      }
      return { type: 'file', filePath: loadedModule.path, reasons: ['expoConfigPlugins'] };
    })
  );
  results.push(...configPluginModules);

  return results;
}

function normalizeExpoConfig(
  config: ExpoConfig,
  projectRoot: string,
  options: NormalizedOptions
): ExpoConfig {
  // Deep clone by JSON.parse/stringify that assumes the config is serializable.
  const normalizedConfig: ExpoConfig = JSON.parse(JSON.stringify(config));

  const { sourceSkips } = options;
  delete normalizedConfig._internal;

  if (sourceSkips & SourceSkips.ExpoConfigVersions) {
    delete normalizedConfig.version;
    delete normalizedConfig.android?.versionCode;
    delete normalizedConfig.android?.version;
    delete normalizedConfig.ios?.buildNumber;
    delete normalizedConfig.ios?.version;
  }

  if (sourceSkips & SourceSkips.ExpoConfigRuntimeVersionIfString) {
    if (typeof normalizedConfig.runtimeVersion === 'string') {
      delete normalizedConfig.runtimeVersion;
    }
    if (typeof normalizedConfig.android?.runtimeVersion === 'string') {
      delete normalizedConfig.android.runtimeVersion;
    }
    if (typeof normalizedConfig.ios?.runtimeVersion === 'string') {
      delete normalizedConfig.ios.runtimeVersion;
    }
    if (typeof normalizedConfig.web?.runtimeVersion === 'string') {
      delete normalizedConfig.web.runtimeVersion;
    }
  }

  if (sourceSkips & SourceSkips.ExpoConfigNames) {
    normalizedConfig.name = '';
    delete normalizedConfig.description;
    delete normalizedConfig.web?.name;
    delete normalizedConfig.web?.shortName;
    delete normalizedConfig.web?.description;
  }

  if (sourceSkips & SourceSkips.ExpoConfigAndroidPackage) {
    delete normalizedConfig.android?.package;
  }

  if (sourceSkips & SourceSkips.ExpoConfigIosBundleIdentifier) {
    delete normalizedConfig.ios?.bundleIdentifier;
  }

  if (sourceSkips & SourceSkips.ExpoConfigSchemes) {
    delete normalizedConfig.scheme;
    normalizedConfig.slug = '';
  }

  if (sourceSkips & SourceSkips.ExpoConfigEASProject) {
    delete normalizedConfig.owner;
    delete normalizedConfig?.extra?.eas;
    delete normalizedConfig?.updates?.url;
  }

  if (sourceSkips & SourceSkips.ExpoConfigAssets) {
    delete normalizedConfig.icon;
    delete normalizedConfig.android?.adaptiveIcon;
    delete normalizedConfig.android?.icon;
    delete normalizedConfig.ios?.icon;
    delete normalizedConfig.web?.favicon;
    delete normalizedConfig.web?.splash;
  }

  if (sourceSkips & SourceSkips.ExpoConfigExtraSection) {
    delete normalizedConfig.extra;
  }

  return relativizeJsonPaths(normalizedConfig, projectRoot);
}

/**
 * Gives the last chance to modify the ExpoConfig.
 * For example, we can remove some fields that are already included in the fingerprint.
 */
function postUpdateExpoConfig(config: ExpoConfig, projectRoot: string): ExpoConfig {
  // The config is already a clone, so we can modify it in place for performance.

  // googleServicesFile may contain absolute paths on EAS with file-based secrets.
  // Given we include googleServicesFile as external files already, we can remove it from the config.
  delete config.android?.googleServicesFile;
  delete config.ios?.googleServicesFile;

  return config;
}

/**
 * Collect iOS icon to flattened file paths.
 */
function collectIosIcons(icon: NonNullable<ExpoConfig['ios']>['icon']): string[] {
  if (icon == null) {
    return [];
  }
  if (typeof icon === 'string') {
    return [icon];
  }
  return [icon.light, icon.dark, icon.tinted].filter((file): file is string => Boolean(file));
}

/**
 * The `expo-app-intents` plugin reads Siri skills from a sibling of its intents directory.
 * Must stay in sync with expo-app-intents/plugin/src/withAppIntents.ts
 */
function getSiriSkillsDirectory(config: ExpoConfig, projectRoot: string): string | undefined {
  const pluginName = 'expo-app-intents';
  if (!config.plugins?.some((plugin) => plugin === pluginName || plugin[0] === pluginName)) {
    return undefined;
  }
  const props = getConfigPluginProps<{ directory?: string }>(config, pluginName);
  return `${path.resolve(projectRoot, props?.directory ?? 'app-intents')}-skills`;
}

/**
 * Native files that inline modules compile into the app. A watched directory can also contain
 * JavaScript, which does not affect the native build, so do not hash the whole directory.
 */
async function getInlineModulesSourcesAsync(
  projectRoot: string,
  config: ExpoConfig,
  options: NormalizedOptions
): Promise<HashSource[]> {
  const extensions = [
    ...(options.platforms.includes('android') ? ['.kt'] : []),
    ...(options.platforms.includes('ios') ? ['.swift'] : []),
  ];
  const results: HashSource[] = [];

  async function visitAsync(directory: string): Promise<void> {
    if (isIgnoredPathWithMatchObjects(directory, options.ignoreDirMatchObjects)) {
      return;
    }
    let dirents: Dirent[];
    try {
      dirents = await fs.readdir(path.join(projectRoot, directory), { withFileTypes: true });
    } catch {
      // The build also skips a watched directory that does not exist.
      return;
    }
    for (const dirent of dirents) {
      const filePath = toPosixPath(path.join(directory, dirent.name));
      if (dirent.isDirectory() && dirent.name !== 'node_modules') {
        await visitAsync(filePath);
      } else if (dirent.isFile() && extensions.includes(path.extname(dirent.name))) {
        debug(`Adding inline module file - ${chalk.dim(filePath)}`);
        results.push({ type: 'file', filePath, reasons: ['expoInlineModules'] });
      }
    }
  }

  for (const directory of config.experiments?.inlineModules?.watchedDirectories ?? []) {
    await visitAsync(toPosixPath(ensureRelativePath(projectRoot, directory)));
  }
  return results;
}

/**
 * The filePath in config could be relative (`./assets/icon.png`, `assets/icon.png`) or even absolute.
 * We need to normalize the path and return as relative path without `./` prefix.
 */
function ensureRelativePath(projectRoot: string, filePath: string): string {
  const absolutePath = path.resolve(projectRoot, filePath);
  return path.relative(projectRoot, absolutePath);
}

export async function createHashSourceExternalFileAsync({
  projectRoot,
  file,
  reason,
}: {
  projectRoot: string;
  file: string;
  reason: string;
}): Promise<HashSource | null> {
  const hashSource = await getFileBasedHashSourceAsync(projectRoot, file, reason);
  if (hashSource) {
    debug(`Adding config external file - ${chalk.dim(file)}`);
    if (hashSource.type === 'file' || hashSource.type === 'dir') {
      // We include the expo config contents in the fingerprint,
      // the `filePath` hashing for the external files is not necessary.
      // Especially people using EAS environment variables for the google service files,
      // the `filePath` will be different between local and remote builds.
      // We use a fixed override hash key and basically ignore the `filePath` hashing.
      hashSource.overrideHashKey = 'expoConfigExternalFile:contentsOnly';
    }
  }
  return hashSource;
}

export async function getEasBuildSourcesAsync(projectRoot: string, options: NormalizedOptions) {
  const files = [
    ...(options.sourceSkips & SourceSkips.EasJson ? [] : ['eas.json']),
    ...(options.sourceSkips & SourceSkips.Easignore ? [] : ['.easignore']),
  ];
  const results = (
    await Promise.all(
      files.map(async (file) => {
        const result = await getFileBasedHashSourceAsync(projectRoot, file, 'easBuild');
        if (result != null) {
          debug(`Adding eas file - ${chalk.dim(file)}`);
        }
        return result;
      })
    )
  ).filter(Boolean) as HashSource[];
  return results;
}

export async function getExpoAutolinkingAndroidSourcesAsync(
  projectRoot: string,
  options: NormalizedOptions,
  expoAutolinkingVersion: string
): Promise<HashSource[]> {
  if (!options.platforms.includes('android')) {
    return [];
  }

  try {
    const reasons = ['expoAutolinkingAndroid'];
    const results: HashSource[] = [];
    const realProjectRoot = await maybeGetRealPathAsync(projectRoot);
    const { stdout } = await spawnAsync(
      'node',
      [resolveExpoAutolinkingCliPath(projectRoot), 'resolve', '-p', 'android', '--json'],
      { cwd: projectRoot, env: getOriginalEnv() }
    );
    const config = sortExpoAutolinkingAndroidConfig(JSON.parse(stdout));
    for (const module of config.modules) {
      for (const project of module.projects) {
        const filePath = toPosixPath(path.relative(realProjectRoot, project.sourceDir));
        project.sourceDir = filePath; // use relative path for the dir
        debug(`Adding expo-modules-autolinking android dir - ${chalk.dim(filePath)}`);
        results.push(
          await createAutolinkingHashSourceAsync(
            realProjectRoot,
            filePath,
            reasons,
            options.nativeModuleSourceType
          )
        );
        // `aarProjects` is present in project starting from SDK 53+.
        if (project.aarProjects) {
          for (const aarProject of project.aarProjects) {
            // use relative path for aarProject fields
            aarProject.aarFilePath = toPosixPath(
              path.relative(realProjectRoot, aarProject.aarFilePath)
            );
            aarProject.projectDir = toPosixPath(
              path.relative(realProjectRoot, aarProject.projectDir)
            );
          }
        }

        if (typeof project.shouldUsePublicationScriptPath === 'string') {
          project.shouldUsePublicationScriptPath = toPosixPath(
            path.relative(realProjectRoot, project.shouldUsePublicationScriptPath)
          );
        }
      }
      if (module.plugins) {
        for (const plugin of module.plugins) {
          // A plugin resolved from Maven by `id` and `version` has no local files to hash.
          // Its `id` and `version` stay in the `expoAutolinkingConfig:android` contents source.
          if (plugin.sourceDir == null) {
            continue;
          }
          const filePath = toPosixPath(path.relative(realProjectRoot, plugin.sourceDir));
          plugin.sourceDir = filePath; // use relative path for the dir
          debug(`Adding expo-modules-autolinking android dir - ${chalk.dim(filePath)}`);
          results.push(
            await createAutolinkingHashSourceAsync(
              realProjectRoot,
              filePath,
              reasons,
              options.nativeModuleSourceType
            )
          );
        }
      }
      // Backward compatibility for SDK versions earlier than 53
      if (module.aarProjects) {
        for (const aarProject of module.aarProjects) {
          // use relative path for aarProject fields
          aarProject.aarFilePath = toPosixPath(
            path.relative(realProjectRoot, aarProject.aarFilePath)
          );
          aarProject.projectDir = toPosixPath(
            path.relative(realProjectRoot, aarProject.projectDir)
          );
        }
      }
    }
    results.push({
      type: 'contents',
      id: 'expoAutolinkingConfig:android',
      contents: JSON.stringify(
        profile(options, normalizeAutolinkingConfig)(config, {
          stripPaths: !!(options.sourceSkips & SourceSkips.AutolinkingConfigPaths),
          roots: [realProjectRoot],
        })
      ),
      reasons,
    });
    return results;
  } catch {
    return [];
  }
}

/**
 * Gets the patch sources for the `patch-project`.
 */
export async function getExpoCNGPatchSourcesAsync(
  projectRoot: string,
  options: NormalizedOptions
): Promise<HashSource[]> {
  const result = await getFileBasedHashSourceAsync(projectRoot, 'cng-patches', 'expoCNGPatches');
  if (result != null) {
    debug(`Adding dir - ${chalk.dim('cng-patches')}`);
    return [result];
  }
  return [];
}

export async function getExpoAutolinkingIosSourcesAsync(
  projectRoot: string,
  options: NormalizedOptions,
  expoAutolinkingVersion: string
): Promise<HashSource[]> {
  if (!options.platforms.includes('ios')) {
    return [];
  }

  // expo-modules-autolinking 1.10.0 added support for apple platform
  const platform = semver.lt(expoAutolinkingVersion, '1.10.0') ? 'ios' : 'apple';
  try {
    const reasons = ['expoAutolinkingIos'];
    const results: HashSource[] = [];
    const realProjectRoot = await maybeGetRealPathAsync(projectRoot);
    const { stdout } = await spawnAsync(
      'node',
      [resolveExpoAutolinkingCliPath(projectRoot), 'resolve', '-p', platform, '--json'],
      { cwd: projectRoot, env: getOriginalEnv() }
    );
    const config = JSON.parse(stdout);
    for (const module of config.modules) {
      for (const pod of module.pods) {
        const filePath = toPosixPath(path.relative(realProjectRoot, pod.podspecDir));
        pod.podspecDir = filePath; // use relative path for the dir
        debug(`Adding expo-modules-autolinking ios dir - ${chalk.dim(filePath)}`);
        results.push(
          await createAutolinkingHashSourceAsync(
            realProjectRoot,
            filePath,
            reasons,
            options.nativeModuleSourceType
          )
        );
      }
    }
    results.push({
      type: 'contents',
      id: 'expoAutolinkingConfig:ios',
      contents: JSON.stringify(
        profile(options, normalizeAutolinkingConfig)(config, {
          stripPaths: !!(options.sourceSkips & SourceSkips.AutolinkingConfigPaths),
          roots: [realProjectRoot],
        })
      ),
      reasons,
    });
    return results;
  } catch {
    return [];
  }
}

/**
 * Sort the expo-modules-autolinking android config to make it stable from hashing.
 */
export function sortExpoAutolinkingAndroidConfig(config: Record<string, any>): Record<string, any> {
  for (const module of config.modules) {
    // Sort the projects by project.name
    module.projects.sort((a: Record<string, any>, b: Record<string, any>) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0
    );
  }
  return config;
}

/**
 * Get the props for a config-plugin
 */
export function getConfigPluginProps<Props>(config: ExpoConfig, pluginName: string): Props | null {
  const plugin = (config.plugins ?? []).find((plugin) => {
    if (Array.isArray(plugin)) {
      return plugin[0] === pluginName;
    }
    return plugin === pluginName;
  });
  if (Array.isArray(plugin)) {
    return (plugin[1] ?? null) as Props;
  }
  return null;
}
