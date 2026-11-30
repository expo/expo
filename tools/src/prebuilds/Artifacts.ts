/**
 * Generic artifact downloader library for downloading prebuilt artifacts
 * from Maven repositories or nightly builds.
 */

import spawnAsync from '@expo/spawn-async';
import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import stream from 'stream';
import { promisify } from 'util';

import {
  ArtifactConfig,
  ArtifactDownloadOptions,
  ArtifactSourceType,
  ArtifactSourceTypes,
} from './Artifacts.types';
import { BuildFlavor } from './Prebuilder.types';
import { AsyncSpinner, createAsyncSpinner, SpinnerError } from './Utils';

const pipeline = promisify(stream.pipeline);

const DEFAULT_MAVEN_REPO_URL = 'https://repo1.maven.org/maven2';

// Artifact path constants - these match the structure inside the downloaded tarballs
const HERMES_XCFRAMEWORK_RELATIVE_PATH = [
  'destroot',
  'Library',
  'Frameworks',
  'universal',
  'hermesvm.xcframework',
];
const RN_DEPENDENCIES_XCFRAMEWORK_RELATIVE_PATH = [
  'packages',
  'react-native',
  'third-party',
  'ReactNativeDependencies.xcframework',
];
const RN_CORE_XCFRAMEWORK_NAME = 'React.xcframework';
const RN_DEPENDENCIES_XCFRAMEWORK_NAME = 'ReactNativeDependencies.xcframework';

/**
 * Creates a tarball filename generator for Maven artifacts.
 * @param artifactId The Maven artifact ID
 * @param artifactSuffix The suffix used in the tarball name (e.g., 'hermes-ios', 'reactnative-core')
 */
const createTarballFilenameGenerator =
  (artifactId: string, artifactSuffix: string) =>
  (version: string, buildType: BuildFlavor): string =>
    `${artifactId}-${version}-${artifactSuffix}-${buildType.toLowerCase()}.tar.gz`;

/**
 * Creates a nightly tarball URL generator for Maven artifacts.
 * @param mavenGroup The Maven group (e.g., 'hermes', 'react')
 * @param artifactCoordinate The artifact coordinate
 * @param artifactNameTemplate Function to generate artifact name from buildType
 */
const createNightlyTarballUrlGenerator =
  (
    mavenGroup: string,
    artifactCoordinate: string,
    artifactNameTemplate: (buildType: BuildFlavor) => string
  ) =>
  async (version: string, buildType: BuildFlavor): Promise<string | null> =>
    computeNightlyTarballURL(
      version,
      buildType,
      mavenGroup,
      artifactCoordinate,
      artifactNameTemplate(buildType)
    );

export const Artifacts = {
  /**
   * Downloads and prepares an artifact based on the provided configuration and options.
   *
   * @param config - The artifact configuration
   * @param options - Download options including version, build type, and output path
   * @returns The path to the extracted artifacts
   */
  downloadArtifactAsync: async (
    config: ArtifactConfig,
    options: ArtifactDownloadOptions
  ): Promise<string> => {
    const spinner = createAsyncSpinner(`Preparing ${config.name}...`);

    try {
      const { outputPath, localTarballPath, buildType, skipArtifacts } = options;
      let { version } = options;

      // Ensure that the output folder exists
      if (!fs.existsSync(outputPath)) {
        await fs.mkdir(outputPath, { recursive: true });
      }

      // Path for keeping track of the current version in the artifacts folder
      const versionFilePath = path.join(outputPath, `${config.name.toLowerCase()}.version`);

      // Check if the artifacts are already downloaded - only if we're asked to actually download artifacts
      if (
        !skipArtifacts &&
        !localTarballPath &&
        checkExistingVersion(config, versionFilePath, version, buildType, outputPath)
      ) {
        spinner.succeed(`${config.name} ${version} (${buildType}) - already downloaded`);
        return outputPath;
      }

      if (skipArtifacts) {
        // Ensure that the file exists if we're skipping artifacts
        if (!fs.existsSync(config.getValidationPath(outputPath))) {
          throw new SpinnerError(
            `${config.name} artifacts not found at ${outputPath}, cannot skip download.`,
            spinner
          );
        }
        spinner.succeed(`${config.name}: Skipping download`);
        return outputPath;
      }

      let tarballPath: string | null = localTarballPath ?? null;

      // Only check if the artifacts folder exists if we are not using a local tarball
      if (!tarballPath) {
        // Resolve nightly version if needed
        if (version === 'nightly') {
          spinner.info(`${config.name}: Resolving latest nightly version...`);
          version = await getNightlyVersionFromNPMAsync(config.npmPackageName);
        }

        spinner.info(`${config.name}: Checking artifact availability...`);
        const sourceType = await determineSourceTypeAsync(config, options, version);

        spinner.info(`${config.name}: Downloading ${version} (${buildType})...`);
        tarballPath = await downloadFromSourceTypeAsync(
          config,
          sourceType,
          version,
          buildType,
          outputPath,
          options.mavenRepoUrl,
          spinner
        );
      } else {
        spinner.info(`${config.name}: Using local tarball`);

        // Check if local tarball has changed since last extraction
        // by comparing tarball mtime with a stored timestamp file
        // Note: tarballPath === localTarballPath at this point, both are defined
        const tarballTimestampPath = path.join(
          outputPath,
          `${config.name.toLowerCase()}.tarball-mtime`
        );
        const tarballStat = fs.statSync(tarballPath);
        const tarballMtime = tarballStat.mtimeMs.toString();

        if (
          fs.existsSync(tarballTimestampPath) &&
          fs.existsSync(config.getValidationPath(outputPath))
        ) {
          const storedMtime = fs.readFileSync(tarballTimestampPath, 'utf8').trim();
          if (storedMtime === tarballMtime) {
            spinner.succeed(`${config.name} - local tarball unchanged, using existing extraction`);
            return outputPath;
          }
        }

        // Clean the output directory and recreate it when using a local tarball
        // to ensure we're starting fresh with the new tarball contents
        await fs.rm(outputPath, { recursive: true, force: true });
        await fs.mkdir(outputPath, { recursive: true });

        // Store the tarball mtime after we recreate the directory (will be written after extraction)
        // We'll write this after successful extraction below
      }

      // Custom post-extraction if provided
      spinner.info(`${config.name}: Extracting...`);
      if (config.postExtract) {
        await config.postExtract(tarballPath, outputPath);
      } else {
        // Default extraction: extract tarball directly to output path
        await spawnAsync('tar', ['-xzf', tarballPath, '-C', outputPath]);
      }

      // Delete the tarball after extraction (unless it's a user-provided local tarball)
      if (!localTarballPath && fs.existsSync(tarballPath)) {
        await fs.unlink(tarballPath);
      }

      // Write version/timestamp tracking files after successful extraction
      if (!localTarballPath) {
        const resolvedVersion = `${version}-${buildType}`;
        await fs.writeFile(versionFilePath, resolvedVersion, 'utf8');
        spinner.succeed(`${config.name} ${version} (${buildType}) - downloaded and extracted`);
      } else {
        // Write tarball mtime so we can detect changes on next run
        // Note: tarballPath === localTarballPath at this point
        const tarballTimestampPath = path.join(
          outputPath,
          `${config.name.toLowerCase()}.tarball-mtime`
        );
        const tarballStat = fs.statSync(tarballPath!);
        await fs.writeFile(tarballTimestampPath, tarballStat.mtimeMs.toString(), 'utf8');
        spinner.succeed(`${config.name} - extracted from local tarball`);
      }

      return outputPath;
    } catch (error: any) {
      spinner.fail(`${config.name}: ${error.message}`);
      throw error;
    }
  },

  /**
   * Returns the centralized cache path for downloading and storing external artifacts.
   * Supports EXPO_PREBUILD_CACHE_PATH environment variable for custom cache locations.
   * @param rootPath Root path of the prebuild packages
   * @returns Path to the cache folder
   */
  getCachePath: (rootPath: string): string => {
    return process.env.EXPO_PREBUILD_CACHE_PATH || path.join(rootPath, 'precompile', '.cache');
  },

  /**
   * Returns a versioned path for a specific artifact within the cache.
   * Structure: <cache>/<artifactName>/<version>/<flavor>/
   * @param cachePath Base cache path
   * @param artifactName Name of the artifact (e.g., 'hermes', 'react-native-dependencies', 'react')
   * @param version Version string
   * @param flavor Build flavor (Debug/Release)
   * @returns Path to the versioned artifact folder
   */
  getVersionedArtifactPath: (
    cachePath: string,
    artifactName: string,
    version: string,
    flavor: BuildFlavor
  ): string => {
    return path.join(cachePath, artifactName, version, flavor.toLowerCase());
  },

  /**
   * @deprecated Use getCachePath instead. This function is kept for backward compatibility.
   * Returns the shared artifacts path for downloading and storing external artifacts.
   * @param rootPath Root path of the prebuild packages
   * @returns Path to the artifacts folder
   */
  getArtifactsPath: (rootPath: string) => {
    return Artifacts.getCachePath(rootPath);
  },

  /**
   * Configuration for downloading Hermes artifacts.
   */
  HermesArtifactConfig: {
    name: 'Hermes',
    npmPackageName: 'hermes-compiler',
    mavenNamespace: 'com/facebook/hermes',
    mavenArtifactId: 'hermes-ios',
    getTarballFilename: createTarballFilenameGenerator('hermes-ios', 'hermes-ios'),
    getNightlyTarballUrl: createNightlyTarballUrlGenerator(
      'hermes',
      'hermes-ios',
      (buildType) => `hermes-ios-${buildType.toLowerCase()}.tar.gz`
    ),
    getValidationPath: (outputPath: string) =>
      path.join(outputPath, ...HERMES_XCFRAMEWORK_RELATIVE_PATH),
  } as ArtifactConfig,

  /**
   * Configuration for downloading ReactNativeDependencies artifacts.
   */
  ReactNativeDependenciesArtifactConfig: {
    name: 'ReactNativeDependencies',
    npmPackageName: 'react-native',
    mavenNamespace: 'com/facebook/react',
    mavenArtifactId: 'react-native-artifacts',
    getTarballFilename: createTarballFilenameGenerator(
      'react-native-artifacts',
      'reactnative-dependencies'
    ),
    getNightlyTarballUrl: createNightlyTarballUrlGenerator(
      'react',
      'react-native-artifacts',
      (buildType) => `reactnative-dependencies-${buildType.toLowerCase()}.tar.gz`
    ),
    getValidationPath: (outputPath: string) =>
      path.join(outputPath, RN_DEPENDENCIES_XCFRAMEWORK_NAME),

    postExtract: async (tarballPath: string, outputPath: string) => {
      // ReactNativeDependencies has a nested structure that needs special handling
      const tmpPath = await fs.mkdtemp(path.join(os.tmpdir(), 'react-native-dependencies-'));
      try {
        // Extract to a unique temp directory so concurrent package tasks never share writes.
        await spawnAsync('tar', ['-xzf', tarballPath, '-C', tmpPath]);

        // The xcframework is nested in the tarball
        const xcframeworkSource = path.join(tmpPath, ...RN_DEPENDENCIES_XCFRAMEWORK_RELATIVE_PATH);

        // Copy the xcframework to the output path
        await spawnAsync('cp', ['-R', xcframeworkSource, outputPath]);
      } finally {
        await fs.remove(tmpPath);
      }
    },
  } as ArtifactConfig,

  /**
   * Configuration for downloading React Native Core artifacts.
   */
  ReactNativeArtifactConfig: {
    name: 'ReactNative',
    npmPackageName: 'react-native',
    mavenNamespace: 'com/facebook/react',
    mavenArtifactId: 'react-native-artifacts',
    getTarballFilename: createTarballFilenameGenerator(
      'react-native-artifacts',
      'reactnative-core'
    ),
    getNightlyTarballUrl: createNightlyTarballUrlGenerator(
      'react',
      'react-native-artifacts',
      (buildType) => `reactnative-core-${buildType.toLowerCase()}.tar.gz`
    ),
    // React Native core artifacts contain the React xcframeworks
    getValidationPath: (outputPath: string) => path.join(outputPath, RN_CORE_XCFRAMEWORK_NAME),
  } as ArtifactConfig,
};

/**
 * Fetches the latest nightly version from NPM.
 */
async function getNightlyVersionFromNPMAsync(packageName: string): Promise<string> {
  const npmResponse = await fetch(`https://registry.npmjs.org/${packageName}/nightly`);

  if (!npmResponse.ok) {
    throw new Error(
      `Couldn't get an answer from NPM: ${npmResponse.status} ${npmResponse.statusText}`
    );
  }

  const json = (await npmResponse.json()) as { version: string };
  return json.version;
}

/**
 * Checks if the artifacts are already downloaded and up to date with the specified version.
 * Returns true if the artifacts are up to date, false otherwise.
 */
function checkExistingVersion(
  config: ArtifactConfig,
  versionFilePath: string,
  version: string,
  buildType: BuildFlavor,
  outputPath: string
): boolean {
  const resolvedVersion = `${version}-${buildType}`;
  const validationPath = config.getValidationPath(outputPath);

  if (fs.existsSync(validationPath) && fs.existsSync(versionFilePath)) {
    const versionFileContent = fs.readFileSync(versionFilePath, 'utf8');
    if (versionFileContent.trim() === resolvedVersion) {
      return true;
    }
  }

  // If the version file does not exist or the version does not match, delete the artifacts folder
  fs.rmSync(outputPath, { recursive: true, force: true });

  // Recreate the output directory
  fs.mkdirSync(outputPath, { recursive: true });

  return false;
}

/**
 * Builds the Maven tarball URL for a stable release.
 */
function getTarballUrl(
  config: ArtifactConfig,
  version: string,
  buildType: BuildFlavor,
  mavenRepoUrl?: string
): string {
  const repoUrl = mavenRepoUrl ?? DEFAULT_MAVEN_REPO_URL;
  const filename = config.getTarballFilename(version, buildType);
  return `${repoUrl}/${config.mavenNamespace}/${config.mavenArtifactId}/${version}/${filename}`;
}

/**
 * Checks if an artifact exists at the given URL.
 */
async function getArtifactExistsAsync(tarballUrl: string): Promise<boolean> {
  try {
    const response = await fetch(tarballUrl, { method: 'HEAD' });
    return response.status === 200;
  } catch {
    return false;
  }
}

/**
 * Determines the source type for the artifact based on availability.
 */
async function determineSourceTypeAsync(
  config: ArtifactConfig,
  options: ArtifactDownloadOptions,
  version: string
): Promise<ArtifactSourceType> {
  const { buildType, localTarballPath, mavenRepoUrl } = options;

  if (localTarballPath && fs.existsSync(localTarballPath)) {
    return ArtifactSourceTypes.LOCAL_PREBUILT_TARBALL;
  }

  const tarballUrl = getTarballUrl(config, version, buildType, mavenRepoUrl);
  if (await getArtifactExistsAsync(tarballUrl)) {
    return ArtifactSourceTypes.DOWNLOAD_PREBUILD_TARBALL;
  }

  let nightlyCheck = '';
  if (config.getNightlyTarballUrl) {
    const nightlyUrl = await config.getNightlyTarballUrl(version, buildType);
    if (nightlyUrl && (await getArtifactExistsAsync(nightlyUrl))) {
      return ArtifactSourceTypes.DOWNLOAD_PREBUILT_NIGHTLY_TARBALL;
    }
    nightlyCheck = ` and nightly snapshots: ${nightlyUrl ?? getNightlyMetadataUrl(config, version)}`;
  }

  throw new Error(
    `Could not find ${config.name} artifact for version ${version} (${buildType}). ` +
      `Checked Maven Central: ${tarballUrl}${nightlyCheck}. ` +
      `Check that this version is published, or pass a local tarball path.`
  );
}

/**
 * Downloads the artifact based on the source type.
 */
async function downloadFromSourceTypeAsync(
  config: ArtifactConfig,
  sourceType: ArtifactSourceType,
  version: string,
  buildType: BuildFlavor,
  outputPath: string,
  mavenRepoUrl: string | undefined,
  spinner: AsyncSpinner
): Promise<string> {
  switch (sourceType) {
    case ArtifactSourceTypes.LOCAL_PREBUILT_TARBALL:
      throw new Error('Local tarball should be handled before this point');

    case ArtifactSourceTypes.DOWNLOAD_PREBUILD_TARBALL: {
      const url = getTarballUrl(config, version, buildType, mavenRepoUrl);
      return downloadTarballAsync(config, url, version, buildType, outputPath, spinner);
    }

    case ArtifactSourceTypes.DOWNLOAD_PREBUILT_NIGHTLY_TARBALL: {
      if (!config.getNightlyTarballUrl) {
        throw new Error(`Nightly builds are not supported for ${config.name}`);
      }
      const url = await config.getNightlyTarballUrl(version, buildType);
      if (!url) {
        throw new Error(
          `Could not find a ${config.name} nightly snapshot for version ${version}. ` +
            `Checked: ${getNightlyMetadataUrl(config, version)}. ` +
            'Check that this version is published, or pass a local tarball path.'
        );
      }
      return downloadTarballAsync(config, url, version, buildType, outputPath, spinner);
    }

    default:
      throw new Error(`Unsupported or invalid source type provided: ${sourceType}`);
  }
}

/**
 * Downloads a tarball from the given URL with progress updates.
 */
async function downloadTarballAsync(
  config: ArtifactConfig,
  tarballUrl: string,
  version: string,
  buildType: BuildFlavor,
  outputPath: string,
  spinner: AsyncSpinner
): Promise<string> {
  const filename = config.getTarballFilename(version, buildType);
  const destPath = path.join(outputPath, filename);

  if (!fs.existsSync(destPath)) {
    const tmpFile = path.join(outputPath, `${config.name.toLowerCase()}.download`);
    try {
      await fs.mkdir(outputPath, { recursive: true });

      const response = await fetch(tarballUrl);

      if (!response.ok) {
        throw new Error(`Failed to download: ${response.status} ${response.statusText}`);
      }

      const contentLength = response.headers.get('content-length');
      const totalSize = contentLength ? parseInt(contentLength, 10) : 0;

      // Create a write stream to the temporary file
      const fileStream = fs.createWriteStream(tmpFile);

      if (response.body && totalSize > 0) {
        // Track download progress
        let downloadedSize = 0;
        const reader = response.body.getReader();

        const readableStream = new ReadableStream({
          async start(controller) {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;

              downloadedSize += value.length;
              const progress = ((downloadedSize / totalSize) * 100).toFixed(1);
              const downloadedMB = (downloadedSize / 1024 / 1024).toFixed(1);
              const totalMB = (totalSize / 1024 / 1024).toFixed(1);
              spinner.info(
                `${config.name}: Downloading... ${progress}% (${downloadedMB}/${totalMB} MB)`
              );

              controller.enqueue(value);
            }
            controller.close();
          },
        });

        await pipeline(readableStream as unknown as NodeJS.ReadableStream, fileStream);
      } else if (response.body) {
        await pipeline(response.body as unknown as NodeJS.ReadableStream, fileStream);
      } else {
        // For older fetch implementations that don't support response.body as a stream
        const buffer = await response.arrayBuffer();
        fs.writeFileSync(tmpFile, Buffer.from(buffer));
      }

      // Move the temporary file to the destination path
      fs.renameSync(tmpFile, destPath);
    } catch (e: any) {
      // Clean up the temporary file if it exists
      if (fs.existsSync(tmpFile)) {
        fs.unlinkSync(tmpFile);
      }
      throw new Error(`Failed to download tarball from ${tarballUrl}: ${e.message}`);
    }
  }

  return destPath;
}

function getNightlySnapshotDirUrl(
  mavenNamespace: string,
  artifactCoordinate: string,
  version: string
): string {
  return `https://central.sonatype.com/repository/maven-snapshots/${mavenNamespace}/${artifactCoordinate}/${version}-SNAPSHOT`;
}

function getNightlyMetadataUrl(config: ArtifactConfig, version: string): string {
  return `${getNightlySnapshotDirUrl(config.mavenNamespace, config.mavenArtifactId, version)}/maven-metadata.xml`;
}

/**
 * Computes the nightly tarball URL from the Maven Central snapshot metadata.
 * Returns `null` when no snapshot is published or the metadata cannot be fetched.
 */
export async function computeNightlyTarballURL(
  version: string,
  _buildType: BuildFlavor,
  group: string,
  artifactCoordinate: string,
  artifactName: string
): Promise<string | null> {
  const snapshotDirUrl = getNightlySnapshotDirUrl(
    `com/facebook/${group}`,
    artifactCoordinate,
    version
  );
  const response = await fetch(`${snapshotDirUrl}/maven-metadata.xml`).catch(() => null);
  if (!response?.ok) {
    return null;
  }
  const snapshot = (await response.text()).match(/<snapshot>([\s\S]*?)<\/snapshot>/)?.[1];
  const timestamp = snapshot?.match(/<timestamp>(.*?)<\/timestamp>/)?.[1];
  const buildNumber = snapshot?.match(/<buildNumber>(.*?)<\/buildNumber>/)?.[1];
  if (!timestamp || !buildNumber) {
    return null;
  }
  return `${snapshotDirUrl}/${artifactCoordinate}-${version}-${timestamp}-${buildNumber}-${artifactName}`;
}
