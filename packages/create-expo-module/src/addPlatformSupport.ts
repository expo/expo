import chalk from 'chalk';
import fs from 'node:fs';
import path from 'node:path';
import prompts from 'prompts';

import {
  detectFeaturesFromFile,
  findExpoModuleFile,
  findModuleDefinitionFile,
} from './featureDetection';
import { filterFeaturesByPlatforms, resolveFeatures, type Feature } from './features';
import { assertSupportedLocalSdk, getLocalSdkMajorVersion } from './localSdk';
import { formatRunCommand, resolvePackageManager } from './packageManager';
import { ALL_PLATFORMS, type Platform } from './prompts';
import { copyNativeFileSnippets, copyWebFileSnippets } from './snippets';
import {
  buildAugmentedData,
  copyTemplateFiles,
  createSubstitutionData,
  type AugmentedData,
  slugToAndroidPackage,
  updateWebStub,
  withTemplateAsync,
} from './templateUtils';
import type { LocalSubstitutionData, SubstitutionData } from './types';
import { isInteractive } from './utils/env';
import { withFileRollback, type WriteFile } from './utils/files';
import { newStep } from './utils/ora';

const CWD = process.env.INIT_CWD || process.cwd();

type ExistingModuleInfo = {
  slug: string;
  /** Base name without "Module" suffix, e.g. "ApsView" */
  name: string;
  /** Full module name, e.g. "ApsViewModule" */
  moduleName: string;
  /** Android package, e.g. "expo.modules.apsview" */
  packageName: string;
  platforms: Platform[];
  isLocal: boolean;
  version: string;
  description: string;
  author: string;
  license: string;
  repo: string;
};

const nativeModuleNamePattern = /Name\s*\(\s*["']([^"']+)["']\s*\)/;
const moduleSourceNamePatterns = [
  /globalThis\.expo\?\.\s*modules\?\.\s*\[\s*(["'`])([^"'`]+)\1\s*\]/,
  /requireNativeModule(?:<[\s\S]*?>)?\(\s*(["'`])([^"'`]+)\1\s*\)/,
  /requireOptionalNativeModule(?:<[\s\S]*?>)?\(\s*(["'`])([^"'`]+)\1\s*\)/,
  /registerWebModule\s*\(\s*[^,]+,\s*(["'`])([^"'`]+)\1\s*\)/,
] as const;

export function detectPublicModuleNameFromNativeContent(content: string): string | null {
  const moduleDefinitionIndex = content.indexOf('ModuleDefinition');
  const searchContent = moduleDefinitionIndex >= 0 ? content.slice(moduleDefinitionIndex) : content;
  return searchContent.match(nativeModuleNamePattern)?.[1] ?? null;
}

export function detectPublicModuleNameFromModuleSourceContent(content: string): string | null {
  for (const pattern of moduleSourceNamePatterns) {
    const match = content.match(pattern);
    if (match?.[2]) {
      return match[2];
    }
  }
  return null;
}

async function findModuleSourceFiles(moduleRoot: string): Promise<string[]> {
  const srcRoot = path.join(moduleRoot, 'src');
  const sourceFiles: string[] = [];

  async function visit(dir: string): Promise<void> {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const entryPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '__tests__') {
          continue;
        }
        await visit(entryPath);
        continue;
      }

      if (
        !/\.(ts|tsx|js|jsx)$/.test(entry.name) ||
        entry.name.endsWith('.d.ts') ||
        entry.name.includes('.test.') ||
        entry.name.includes('.spec.') ||
        entry.name.endsWith('.types.ts')
      ) {
        continue;
      }
      sourceFiles.push(entryPath);
    }
  }

  await visit(srcRoot);
  return sourceFiles.sort((left, right) => {
    const leftRelative = path.relative(srcRoot, left);
    const rightRelative = path.relative(srcRoot, right);
    const leftDepth = leftRelative.split(path.sep).length;
    const rightDepth = rightRelative.split(path.sep).length;
    if (leftDepth !== rightDepth) {
      return leftDepth - rightDepth;
    }
    return leftRelative.localeCompare(rightRelative);
  });
}

async function detectPublicModuleNameFromModuleSourceFiles(
  moduleRoot: string
): Promise<string | null> {
  const sourceFiles = await findModuleSourceFiles(moduleRoot);

  for (const filePath of sourceFiles) {
    const content = await fs.promises.readFile(filePath, 'utf8');
    const moduleName = detectPublicModuleNameFromModuleSourceContent(content);
    if (moduleName) {
      return moduleName;
    }
  }

  return null;
}

async function readExistingModuleInfo(moduleRoot: string): Promise<ExistingModuleInfo> {
  const configPath = path.join(moduleRoot, 'expo-module.config.json');
  const config = JSON.parse(await fs.promises.readFile(configPath, 'utf-8'));

  const platforms: Platform[] = ((config.platforms ?? []) as string[]).filter((p): p is Platform =>
    (ALL_PLATFORMS as readonly string[]).includes(p)
  );

  const appleModule: string | undefined = config.apple?.modules?.[0];
  const androidClass: string | undefined = config.android?.modules?.[0];

  let moduleName: string;
  if (appleModule) {
    moduleName = appleModule;
  } else if (androidClass) {
    moduleName = androidClass.split('.').pop()!;
  } else {
    // Web-only module: derive a conventional module name from the directory name
    const base = path.basename(moduleRoot);
    moduleName =
      base.charAt(0).toUpperCase() +
      base.slice(1).replace(/-./g, (m) => (m[1] ?? '').toUpperCase()) +
      'Module';
  }

  // Determine project.name from the *.types.ts file in src/.
  let name: string;
  try {
    const srcFiles = await fs.promises.readdir(path.join(moduleRoot, 'src'));
    const typesFile = srcFiles.find((f) => f.endsWith('.types.ts'));
    name = typesFile ? typesFile.replace(/\.types\.ts$/, '') : moduleName;
  } catch {
    name = moduleName;
  }

  let packageName: string;
  if (androidClass) {
    packageName = androidClass.split('.').slice(0, -1).join('.');
  } else {
    packageName = slugToAndroidPackage(path.basename(moduleRoot));
  }

  const packageJsonPath = path.join(moduleRoot, 'package.json');
  const isLocal = !fs.existsSync(packageJsonPath);

  let pkgJson: any = null;
  if (!isLocal) {
    pkgJson = JSON.parse(await fs.promises.readFile(packageJsonPath, 'utf-8'));
  }

  const slug = isLocal ? path.basename(moduleRoot) : (pkgJson?.name ?? path.basename(moduleRoot));

  let version = '0.1.0';
  let description = '';
  let author = '';
  let license = 'MIT';
  let repo = '';

  if (pkgJson) {
    version = pkgJson.version ?? '0.1.0';
    description = pkgJson.description ?? '';
    license = pkgJson.license ?? 'MIT';
    repo =
      typeof pkgJson.repository === 'string' ? pkgJson.repository : (pkgJson.repository?.url ?? '');
    if (typeof pkgJson.author === 'string') {
      author = pkgJson.author;
    } else if (pkgJson.author?.name) {
      const a = pkgJson.author;
      author = `${a.name}${a.email ? ` <${a.email}>` : ''}${a.url ? ` (${a.url})` : ''}`;
    }
  }

  return {
    slug,
    name,
    moduleName,
    packageName,
    platforms,
    isLocal,
    version,
    description,
    author,
    license,
    repo,
  };
}

function buildSubstitutionData(
  info: ExistingModuleInfo,
  newPlatforms: Platform[],
  features: Feature[],
  sharedObjectName: string | null
): SubstitutionData | LocalSubstitutionData {
  return createSubstitutionData(
    {
      slug: info.slug,
      name: info.name,
      package: info.packageName,
      moduleName: info.moduleName,
      sharedObjectName: sharedObjectName ?? `${info.moduleName}SharedObject`,
      platforms: [...info.platforms, ...newPlatforms],
      features,
    },
    info.isLocal
      ? null
      : {
          version: info.version,
          description: info.description,
          author: info.author,
          license: info.license,
          repo: info.repo,
        }
  );
}

async function updateModuleConfig(
  configPath: string,
  newPlatforms: Platform[],
  data: SubstitutionData | LocalSubstitutionData,
  writeFile: WriteFile
): Promise<void> {
  const config = JSON.parse(await fs.promises.readFile(configPath, 'utf-8'));
  config.platforms = [...(config.platforms ?? []), ...newPlatforms];

  for (const platform of newPlatforms) {
    if (platform === 'apple') {
      config.apple = { modules: [data.project.moduleName] };
    } else if (platform === 'android') {
      config.android = { modules: [`${data.project.package}.${data.project.moduleName}`] };
    }
    // web: no native config block needed
  }

  await writeFile(configPath, JSON.stringify(config, null, 2) + '\n');
}

export type AddPlatformSupportOptions = {
  platform?: string[];
  features?: string[];
  source?: string;
  ignoreCompatibilityCheck?: boolean;
};

function exitWithError(message: string): never {
  console.error(chalk.red(message));
  process.exit(1);
}

async function readModuleInfoOrExit(
  moduleRoot: string,
  configPath: string
): Promise<ExistingModuleInfo> {
  if (!fs.existsSync(configPath)) {
    exitWithError(
      `❌ Could not find expo-module.config.json in ${moduleRoot}.\n` +
        `   Run this command from the module's root directory, or pass the path as an argument:\n` +
        `   npx create-expo-module add-platform-support <path-to-module>`
    );
  }

  try {
    return await readExistingModuleInfo(moduleRoot);
  } catch (e: any) {
    exitWithError(`❌ Failed to read module configuration: ${e.message}`);
  }
}

async function findExistingModuleDefinitionFile(
  moduleRoot: string,
  moduleInfo: ExistingModuleInfo
): Promise<string | null> {
  const existingNativePlatform = moduleInfo.platforms.find(
    (p): p is 'apple' | 'android' => p === 'apple' || p === 'android'
  );

  if (existingNativePlatform) {
    const moduleDefinitionFile = await findModuleDefinitionFile(moduleRoot, existingNativePlatform);
    if (!moduleDefinitionFile && (await findExpoModuleFile(moduleRoot, existingNativePlatform))) {
      exitWithError(
        `❌ Could not add platforms to the module, because its native code uses the Expo Modules API 2.0, ` +
          `and add-platform-support doesn't support Expo Modules API 2.0 modules yet.\n` +
          `   Create the module with --modules-api v1 to use the Module DSL, ` +
          `or update create-expo-module to a version that supports these modules.`
      );
    }
    if (!moduleDefinitionFile) {
      exitWithError(
        `❌ Could not find a module definition file in ` +
          `${existingNativePlatform === 'apple' ? 'ios/' : 'android/src/'}.\n` +
          `   This command only works with modules using the Expo Modules API DSL.\n` +
          `   Older module formats are not supported.`
      );
    }
    return moduleDefinitionFile;
  }

  return null;
}

async function resolvePlatformsToAdd(
  moduleInfo: ExistingModuleInfo,
  options: AddPlatformSupportOptions
): Promise<Platform[] | null> {
  const availablePlatforms = ALL_PLATFORMS.filter((p) => !moduleInfo.platforms.includes(p));

  if (availablePlatforms.length === 0) {
    console.log(chalk.yellow('ℹ️  All platforms are already supported by this module.'));
    return null;
  }

  if (options.platform && options.platform.length > 0) {
    const invalid = options.platform.filter(
      (p) => !(ALL_PLATFORMS as readonly string[]).includes(p)
    );
    if (invalid.length > 0) {
      exitWithError(
        `❌ Invalid platform(s): ${invalid.join(', ')}. Valid values: ${ALL_PLATFORMS.join(', ')}.`
      );
    }
    const conflicts = options.platform.filter((p) => moduleInfo.platforms.includes(p as Platform));
    if (conflicts.length > 0) {
      exitWithError(
        `❌ The following platform(s) are already supported: ${conflicts.join(', ')}.\n` +
          `   No changes were made.`
      );
    }
    return options.platform as Platform[];
  }

  if (!isInteractive()) {
    exitWithError(
      `❌ --platform is required in non-interactive mode.\n` +
        `   Available: ${availablePlatforms.join(', ')}\n` +
        `   Example: npx create-expo-module add-platform-support --platform ${availablePlatforms[0]}`
    );
  }

  const result = await prompts(
    {
      type: 'multiselect',
      name: 'platforms',
      message: 'Which platforms would you like to add?',
      choices: availablePlatforms.map((p) => ({ title: p, value: p, selected: false })),
      min: 1,
      hint: '- Space to select. Enter to confirm.',
    },
    { onCancel: () => process.exit(0) }
  );
  return result.platforms;
}

function ensureNativePlatformTargetsAvailable(
  moduleRoot: string,
  platformsToAdd: Platform[]
): void {
  for (const platform of platformsToAdd) {
    if (platform === 'web') continue;
    const dir = path.join(moduleRoot, platform === 'apple' ? 'ios' : 'android');
    if (fs.existsSync(dir)) {
      const stat = fs.statSync(dir);
      exitWithError(
        `❌ ${dir} already exists as a ${stat.isDirectory() ? 'directory' : 'file'}.\n` +
          `   Cannot add ${platform === 'apple' ? 'Apple' : 'Android'} platform support without overwriting existing files.\n` +
          `   No changes were made.`
      );
    }
  }
}

async function resolveDetectedFeatures(
  moduleDefinitionFile: string | null,
  options: AddPlatformSupportOptions
): Promise<{ detectedFeatures: Feature[]; sharedObjectName: string | null }> {
  if (options.features && options.features.length > 0) {
    return { detectedFeatures: resolveFeatures(options.features), sharedObjectName: null };
  }

  if (moduleDefinitionFile) {
    const { features, sharedObjectName } = await detectFeaturesFromFile(moduleDefinitionFile);
    if (features.length === 0) {
      console.warn(
        chalk.yellow(
          '⚠️  No features detected in the module definition. Generating a minimal scaffold.'
        )
      );
    } else {
      console.log(
        chalk.dim(
          `Detected features from ${path.relative(CWD, moduleDefinitionFile)} (best effort). ` +
            'Use --features to override.'
        )
      );
    }
    return { detectedFeatures: features, sharedObjectName };
  }

  // Web-only module adding a native platform: no ModuleDefinition to scan.
  console.log(chalk.dim('No native module definition found. Generating minimal scaffold.'));
  return { detectedFeatures: [], sharedObjectName: null };
}

async function updatePublicModuleNameFromSources(
  moduleInfo: ExistingModuleInfo,
  moduleRoot: string,
  moduleDefinitionFile: string | null
): Promise<void> {
  const detectedPublicModuleName =
    (moduleDefinitionFile
      ? detectPublicModuleNameFromNativeContent(
          await fs.promises.readFile(moduleDefinitionFile, 'utf8')
        )
      : null) ?? (await detectPublicModuleNameFromModuleSourceFiles(moduleRoot));

  if (detectedPublicModuleName) {
    moduleInfo.name = detectedPublicModuleName;
  }
}

function withPlatforms(data: AugmentedData, platforms: Platform[]): AugmentedData {
  return { ...data, project: { ...data.project, platforms } };
}

async function addNativePlatformFiles(
  templatePath: string,
  moduleRoot: string,
  moduleInfo: ExistingModuleInfo,
  platformsToAdd: Platform[],
  detectedFeatures: Feature[],
  augmentedData: AugmentedData,
  writeFile: WriteFile
): Promise<void> {
  const nativePlatforms = platformsToAdd.filter(
    (p): p is 'apple' | 'android' => p === 'apple' || p === 'android'
  );
  if (nativePlatforms.length === 0) {
    return;
  }

  const snippetsDir = path.join(templatePath, 'snippets');
  await newStep('Adding platform files', async (step) => {
    await copyTemplateFiles(
      templatePath,
      moduleRoot,
      augmentedData,
      {
        platforms: nativePlatforms,
        platformsOnly: true,
        moduleType: moduleInfo.isLocal ? 'local' : 'standalone',
      },
      writeFile
    );
    const dataForNewPlatforms = withPlatforms(augmentedData, nativePlatforms);
    await copyNativeFileSnippets(
      snippetsDir,
      detectedFeatures,
      dataForNewPlatforms,
      moduleRoot,
      writeFile
    );
    step.succeed('Added platform files');
  });
}

async function addWebPlatformFiles(
  templatePath: string,
  moduleRoot: string,
  platformsToAdd: Platform[],
  detectedFeatures: Feature[],
  augmentedData: AugmentedData,
  writeFile: WriteFile
): Promise<void> {
  if (!platformsToAdd.includes('web')) {
    return;
  }

  const snippetsDir = path.join(templatePath, 'snippets');
  await newStep('Updating web implementation', async (step) => {
    await updateWebStub(templatePath, moduleRoot, augmentedData, writeFile);
    const dataWithWeb = withPlatforms(augmentedData, ['web']);
    await copyWebFileSnippets(snippetsDir, detectedFeatures, dataWithWeb, moduleRoot, writeFile);
    step.succeed('Updated web implementation');
  });
}

function getNativeOpenCommands(platformsToAdd: Platform[]): string[] {
  const packageManager = resolvePackageManager();
  return platformsToAdd
    .filter(
      (platform): platform is 'apple' | 'android' => platform === 'apple' || platform === 'android'
    )
    .map((platform) =>
      platform === 'apple'
        ? formatRunCommand(packageManager, 'open:ios')
        : formatRunCommand(packageManager, 'open:android')
    );
}

export async function addPlatformSupport(
  modulePathArg: string | undefined,
  options: AddPlatformSupportOptions
): Promise<void> {
  const moduleRoot = modulePathArg ? path.resolve(CWD, modulePathArg) : CWD;
  const configPath = path.join(moduleRoot, 'expo-module.config.json');
  const moduleInfo = await readModuleInfoOrExit(moduleRoot, configPath);
  // Prefer the app above the module. A module outside the app (for example, in a custom
  // `nativeModulesDir`) has no `expo` above it, so fall back to the app in the working directory.
  const sdkVersion = moduleInfo.isLocal
    ? (getLocalSdkMajorVersion(moduleRoot) ?? getLocalSdkMajorVersion(CWD))
    : null;
  assertSupportedLocalSdk(sdkVersion, options.ignoreCompatibilityCheck);
  const moduleDefinitionFile = await findExistingModuleDefinitionFile(moduleRoot, moduleInfo);
  const platformsToAdd = await resolvePlatformsToAdd(moduleInfo, options);
  if (!platformsToAdd) {
    return;
  }

  ensureNativePlatformTargetsAvailable(moduleRoot, platformsToAdd);

  const allPlatforms: Platform[] = [...moduleInfo.platforms, ...platformsToAdd];
  const { detectedFeatures: rawFeatures, sharedObjectName } = await resolveDetectedFeatures(
    moduleDefinitionFile,
    options
  );
  const detectedFeatures = filterFeaturesByPlatforms(rawFeatures, allPlatforms);

  await updatePublicModuleNameFromSources(moduleInfo, moduleRoot, moduleDefinitionFile);

  const data = buildSubstitutionData(
    moduleInfo,
    platformsToAdd,
    detectedFeatures,
    sharedObjectName
  );
  await withTemplateAsync(
    {
      source: options.source ? path.resolve(CWD, options.source) : undefined,
      isLocal: moduleInfo.isLocal,
      sdkVersion,
    },
    async (templatePath) => {
      // This command doesn't support Expo Modules API 2.0 modules yet, so it generates the new
      // native code with the Module DSL.
      const augmentedData = await buildAugmentedData(path.join(templatePath, 'snippets'), data, {
        apple: 'v1',
        android: 'v1',
      });
      await withFileRollback(async (writeFile) => {
        await addNativePlatformFiles(
          templatePath,
          moduleRoot,
          moduleInfo,
          platformsToAdd,
          detectedFeatures,
          augmentedData,
          writeFile
        );
        await addWebPlatformFiles(
          templatePath,
          moduleRoot,
          platformsToAdd,
          detectedFeatures,
          augmentedData,
          writeFile
        );

        await newStep('Updating expo-module.config.json', async (step) => {
          await updateModuleConfig(configPath, platformsToAdd, data, writeFile);
          step.succeed('Updated expo-module.config.json');
        });
      });
    }
  );

  console.log();
  console.log(`✅ Successfully added ${platformsToAdd.join(', ')} support to the module.`);
  if (detectedFeatures.length > 0) {
    console.log(chalk.dim(`   Scaffolded features: ${detectedFeatures.join(', ')}`));
  }

  const nativeOpenCommands = getNativeOpenCommands(platformsToAdd);
  if (nativeOpenCommands.length > 0) {
    console.log(
      chalk.dim(`   To write the native implementation, use ${nativeOpenCommands.join(' or ')}.`)
    );
  }
}
