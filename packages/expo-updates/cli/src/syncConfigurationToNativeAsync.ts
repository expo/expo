import plist from '@expo/plist';
import { type ExpoConfig, getConfig } from 'expo/config';
import { XML, AndroidConfig, IOSConfig } from 'expo/config-plugins';
import fs from 'fs';
import path from 'path';

import {
  ML_DSA_87_PODFILE_PROPERTY,
  setMLDSA87CodeSigningPodfileProperty,
  usesMLDSA87CodeSigning,
} from '../../utils/build/codeSigning';
import { Workflow } from '../../utils/build/workflow';

type SyncConfigurationToNativeOptions = {
  projectRoot: string;
  platform: 'ios' | 'android';
  workflow: Workflow;
};

/**
 * Synchronize updates configuration to native files. This needs to do essentially the same thing as `withUpdates`
 */
export async function syncConfigurationToNativeAsync(
  options: SyncConfigurationToNativeOptions
): Promise<void> {
  if (options.workflow !== 'generic') {
    // not applicable to managed workflow
    return;
  }

  switch (options.platform) {
    case 'android':
      await syncConfigurationToNativeAndroidAsync(options);
      break;
    case 'ios':
      await syncConfigurationToNativeIosAsync(options);
      break;
  }
}

async function syncConfigurationToNativeAndroidAsync(
  options: SyncConfigurationToNativeOptions
): Promise<void> {
  const { exp } = getConfig(options.projectRoot, {
    isPublicConfig: false, // This must be false or it will drop codesigning config
    skipSDKVersionRequirement: true,
  });

  const packageVersion = require('../../package.json').version;

  // sync AndroidManifest.xml
  const androidManifestPath = await AndroidConfig.Paths.getAndroidManifestAsync(
    options.projectRoot
  );
  if (!androidManifestPath) {
    throw new Error(
      `Could not find AndroidManifest.xml in project directory: "${options.projectRoot}"`
    );
  }
  const androidManifest =
    await AndroidConfig.Manifest.readAndroidManifestAsync(androidManifestPath);

  const updatedAndroidManifest = await AndroidConfig.Updates.setUpdatesConfigAsync(
    options.projectRoot,
    exp,
    androidManifest,
    packageVersion
  );
  await AndroidConfig.Manifest.writeAndroidManifestAsync(
    androidManifestPath,
    updatedAndroidManifest
  );

  // sync strings.xml
  const stringsJSONPath = await AndroidConfig.Strings.getProjectStringsXMLPathAsync(
    options.projectRoot
  );
  const stringsResourceXML = await AndroidConfig.Resources.readResourcesXMLAsync({
    path: stringsJSONPath,
  });

  const updatedStringsResourceXML =
    await AndroidConfig.Updates.applyRuntimeVersionFromConfigForProjectRootAsync(
      options.projectRoot,
      exp,
      stringsResourceXML
    );
  await XML.writeXMLAsync({ path: stringsJSONPath, xml: updatedStringsResourceXML });

  await syncMLDSA87GradlePropertyAsync(options.projectRoot, exp);
}

/**
 * The Gradle property that `expo-updates/android/build.gradle` reads to decide whether Bouncy
 * Castle is added to the app. Android verifies ML-DSA-87 signatures with it.
 */
const ML_DSA_87_GRADLE_PROPERTY = 'EX_UPDATES_ML_DSA_87_CODE_SIGNING';

/**
 * Sets the Gradle property that adds Bouncy Castle when the app config asks for ML-DSA-87 code
 * signing, and removes it otherwise, like the `expo-updates` config plugin does during prebuild.
 *
 * The certificate and the algorithm are synchronized to AndroidManifest.xml above. Without the
 * property, the app would be built to require ML-DSA-87 signatures that it cannot verify, and it
 * would start with updates disabled.
 */
export async function syncMLDSA87GradlePropertyAsync(
  projectRoot: string,
  exp: Pick<ExpoConfig, 'updates'>
): Promise<void> {
  const value = usesMLDSA87CodeSigning(exp) ? 'true' : null;

  const gradlePropertiesPath = path.join(projectRoot, 'android', 'gradle.properties');
  if (!fs.existsSync(gradlePropertiesPath)) {
    if (value === null) {
      return;
    }
    throw new Error(
      `Could not find gradle.properties at "${gradlePropertiesPath}", so the Gradle property ${ML_DSA_87_GRADLE_PROPERTY} that ML-DSA-87 code signing needs cannot be set. Create the file with the line "${ML_DSA_87_GRADLE_PROPERTY}=true", or set updates.codeSigningMetadata.alg to "rsa-v1_5-sha256".`
    );
  }

  const contents = await fs.promises.readFile(gradlePropertiesPath, 'utf8');
  const gradleProperties = AndroidConfig.Properties.parsePropertiesFile(contents);
  const currentValue =
    gradleProperties.find(
      (item): item is Extract<typeof item, { type: 'property' }> =>
        item.type === 'property' && item.key === ML_DSA_87_GRADLE_PROPERTY
    )?.value ?? null;
  if (currentValue === value) {
    // The file is left as it is, so that a project that doesn't use ML-DSA-87 is not rewritten.
    return;
  }

  const updatedGradleProperties = AndroidConfig.BuildProperties.updateAndroidBuildProperty(
    gradleProperties,
    ML_DSA_87_GRADLE_PROPERTY,
    value,
    { removePropWhenValueIsNull: true }
  );
  await fs.promises.writeFile(
    gradlePropertiesPath,
    AndroidConfig.Properties.propertiesListToString(updatedGradleProperties),
    'utf8'
  );
}

async function syncConfigurationToNativeIosAsync(
  options: SyncConfigurationToNativeOptions
): Promise<void> {
  const { exp } = getConfig(options.projectRoot, {
    isPublicConfig: false, // This must be false or it will drop codesigning config
    skipSDKVersionRequirement: true,
  });

  const packageVersion = require('../../package.json').version;

  const expoPlist = await readExpoPlistAsync(options.projectRoot);
  const updatedExpoPlist = await IOSConfig.Updates.setUpdatesConfigAsync(
    options.projectRoot,
    exp,
    expoPlist,
    packageVersion
  );
  await writeExpoPlistAsync(options.projectRoot, updatedExpoPlist);
  await syncMLDSA87PodfilePropertyAsync(options.projectRoot, exp);
}

// Existing native projects bypass prebuild. Keep their next pod install or SwiftPM update
// in sync with the algorithm written to Expo.plist.
export async function syncMLDSA87PodfilePropertyAsync(
  projectRoot: string,
  exp: Pick<ExpoConfig, 'updates'>
): Promise<void> {
  const file = path.join(projectRoot, 'ios', 'Podfile.properties.json');
  const properties = fs.existsSync(file)
    ? JSON.parse(await fs.promises.readFile(file, 'utf8'))
    : {};
  const previous = properties[ML_DSA_87_PODFILE_PROPERTY];
  setMLDSA87CodeSigningPodfileProperty(exp, properties);
  if (previous !== properties[ML_DSA_87_PODFILE_PROPERTY]) {
    await fs.promises.writeFile(file, JSON.stringify(properties, null, 2) + '\n');
  }
}

async function readExpoPlistAsync(projectDir: string): Promise<IOSConfig.ExpoPlist> {
  const expoPlistPath = IOSConfig.Paths.getExpoPlistPath(projectDir);
  return ((await readPlistAsync(expoPlistPath)) ?? {}) as IOSConfig.ExpoPlist;
}

async function writeExpoPlistAsync(
  projectDir: string,
  expoPlist: IOSConfig.ExpoPlist
): Promise<void> {
  const expoPlistPath = IOSConfig.Paths.getExpoPlistPath(projectDir);
  await writePlistAsync(expoPlistPath, expoPlist);
}

async function readPlistAsync(plistPath: string): Promise<object | null> {
  if (fs.existsSync(plistPath)) {
    const expoPlistContent = await fs.promises.readFile(plistPath, 'utf8');
    try {
      return plist.parse(expoPlistContent);
    } catch (err: any) {
      err.message = `Failed to parse ${plistPath}. ${err.message}`;
      throw err;
    }
  } else {
    return null;
  }
}

async function writePlistAsync(
  plistPath: string,
  plistObject: IOSConfig.ExpoPlist | IOSConfig.InfoPlist
): Promise<void> {
  const contents = plist.build(plistObject);
  await fs.promises.mkdir(path.dirname(plistPath), { recursive: true });
  await fs.promises.writeFile(plistPath, contents, 'utf8');
}
