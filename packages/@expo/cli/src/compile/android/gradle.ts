import spawnAsync from '@expo/spawn-async';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { createTempFilePath } from '../../utils/createTempPath';
import { CommandError } from '../../utils/errors';
import { spawnBuildAsync } from '../spawnBuildAsync';
import type { BuildProps } from './resolveOptions';

export function getGradleArgs(
  props: Pick<BuildProps, 'variant' | 'outputType' | 'buildCache' | 'port' | 'architecture'>
): string[] {
  const task = props.variant.charAt(0).toUpperCase() + props.variant.slice(1);
  return [
    `app:${props.outputType === 'aab' ? 'bundle' : 'assemble'}${task}`,
    '-x',
    'lint',
    '-x',
    'test',
    '--configure-on-demand',
    props.buildCache ? '--build-cache' : '--no-build-cache',
    ...(props.port ? [`-PreactNativeDevServerPort=${props.port}`] : []),
    ...(props.architecture ? [`-PreactNativeArchitectures=${props.architecture}`] : []),
  ];
}

export async function buildAsync(
  projectRoot: string,
  props: Pick<
    BuildProps,
    'variant' | 'outputType' | 'buildCache' | 'mode' | 'port' | 'architecture'
  >
): Promise<void> {
  const androidProjectRoot = path.join(projectRoot, 'android');
  const failurePath = createTempFilePath('build-failure.txt');
  const modeCheckPath = path.join(path.dirname(failurePath), 'mode-check.txt');
  try {
    await spawnBuildAsync(
      path.join(androidProjectRoot, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew'),
      [
        ...getGradleArgs(props),
        '-I',
        path.join(
          require.resolve('@expo/cli/package.json'),
          '../static/compile/build-failure.init.gradle'
        ),
        '-I',
        path.join(
          require.resolve('@expo/cli/package.json'),
          '../static/compile/mode-check.init.gradle'
        ),
      ],
      {
        cwd: androidProjectRoot,
        stdio: 'inherit',
        env: {
          ...process.env,
          EXPO_COMPILE_BUILD_FAILURE_PATH: failurePath,
          EXPO_COMPILE_MODE: props.mode,
          EXPO_COMPILE_VARIANT: props.variant,
          EXPO_COMPILE_MODE_CHECK_PATH: modeCheckPath,
        },
      }
    );
  } catch (error: any) {
    if (error.signal) {
      throw Object.assign(
        new CommandError(
          `Failed to build Android project. "gradlew" was stopped by ${error.signal}.`
        ),
        {
          exitCode: 128 + os.constants.signals[error.signal as NodeJS.Signals],
          signal: error.receivedSignal,
        }
      );
    }
    if (error.code) {
      throw new CommandError(
        `Failed to build Android project. Could not run "gradlew" (${error.code}).`
      );
    }
    const refusal = await fs.promises.readFile(modeCheckPath, 'utf8').catch(() => undefined);
    if (refusal) {
      throw new CommandError('BAD_ARGS', refusal);
    }
    const setupError = process.env.JAVA_HOME
      ? null
      : await spawnAsync('java', ['-version']).then(
          () => null,
          (versionError) => versionError
        );
    if (setupError) {
      const reason = setupError.stderr.trim();
      throw new CommandError(
        `Failed to build Android project. Java isn't set up to run Gradle${reason ? `: ${reason}` : '.'}\nInstall JDK 17 or later (Android Studio includes one) and set JAVA_HOME to it.`
      );
    }
    const buildFailure = await fs.promises.readFile(failurePath, 'utf8').then(
      (failure) => `\n${failure.trim()}`,
      () => ''
    );
    throw new CommandError(
      `Failed to build Android project. "gradlew" exited with error code ${error.status}.${buildFailure}`
    );
  } finally {
    await fs.promises.rm(path.dirname(failurePath), { recursive: true, force: true });
  }
}

export function getApkPath(projectRoot: string, props: Pick<BuildProps, 'variant'>): string {
  const apkDirectory = path.join(projectRoot, 'android/app/build/outputs/apk', props.variant);
  const metadataPath = path.join(apkDirectory, 'output-metadata.json');
  if (!fs.existsSync(metadataPath)) {
    throw new CommandError(`Could not find the built APK in ${apkDirectory}.`);
  }
  const contents = fs.readFileSync(metadataPath, 'utf8');
  let metadata: { elements: { type: string; outputFile: string }[] };
  try {
    metadata = JSON.parse(contents);
  } catch (error: any) {
    throw new CommandError(
      `Could not parse JSON in "${metadataPath}".\n\n${contents.trim()}\n\nError: ${error.message}`
    );
  }
  const element = metadata.elements.find(({ type }) => type === 'SINGLE' || type === 'UNIVERSAL');
  if (!element) {
    throw new CommandError(
      `The build made several APKs in ${apkDirectory}, and compile needs one APK that works on every device. If android/app/build.gradle splits APKs by architecture, add \`universalApk true\` to its \`splits.abi\` block.`
    );
  }
  return path.join(apkDirectory, element.outputFile);
}

export function getAabPath(projectRoot: string, props: Pick<BuildProps, 'variant'>): string {
  const aabDirectory = path.join(projectRoot, 'android/app/build/outputs/bundle', props.variant);
  const aabFiles = fs.existsSync(aabDirectory)
    ? fs.readdirSync(aabDirectory).filter((file) => file.endsWith('.aab'))
    : [];
  const [aabFile] = aabFiles;
  if (!aabFile) {
    throw new CommandError(`Could not find the built AAB in ${aabDirectory}.`);
  }
  if (aabFiles.length > 1) {
    throw new CommandError(
      `Found several AABs in ${aabDirectory}: ${aabFiles.join(', ')}. An old build may have left one behind, for example after renaming the archive. Delete the ones you don't want and build again.`
    );
  }
  return path.join(aabDirectory, aabFile);
}
