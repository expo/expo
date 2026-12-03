import spawnAsync from '@expo/spawn-async';
import path from 'path';

import { CommandError } from '../../utils/errors';
import type { BuildProps } from './resolveOptions';

export function getXcodeBuildArgs(
  props: Pick<BuildProps, 'xcodeProject' | 'configuration' | 'scheme'>
): string[] {
  return [
    props.xcodeProject.isWorkspace ? '-workspace' : '-project',
    props.xcodeProject.name,
    '-configuration',
    props.configuration,
    '-scheme',
    props.scheme,
    '-destination',
    'generic/platform=iOS Simulator',
    '-hideShellScriptEnvironment',
    'COCOAPODS_PARALLEL_CODE_SIGN=true',
    'COMPILER_INDEX_STORE_ENABLE=NO',
    'ARCHS=$(NATIVE_ARCH)',
  ];
}

export async function buildAsync(
  projectRoot: string,
  props: Pick<BuildProps, 'xcodeProject' | 'configuration' | 'scheme'>
): Promise<void> {
  await removeExtendedAttributesAsync(projectRoot);
  try {
    await spawnAsync('xcodebuild', getXcodeBuildArgs(props), {
      stdio: 'inherit',
      env: { ...process.env, RCT_NO_LAUNCH_PACKAGER: 'true' },
    });
  } catch (error: any) {
    if (error.signal) {
      throw new CommandError(
        `Failed to build iOS project. "xcodebuild" was stopped by ${error.signal}.`
      );
    }
    if (error.code) {
      throw new CommandError(
        `Failed to build iOS project. Could not run "xcodebuild" (${error.code}).`
      );
    }
    const setupError = await spawnAsync('xcodebuild', ['-version']).then(
      () => null,
      (versionError) => versionError
    );
    if (setupError) {
      throw new CommandError(
        `Failed to build iOS project. Xcode isn't set up: ${setupError.stderr.trim()}\nFix the problem above. If Xcode is installed but not selected, run \`sudo xcode-select --switch /Applications/Xcode.app\` or set DEVELOPER_DIR to it.`
      );
    }
    throw new CommandError(
      `Failed to build iOS project. "xcodebuild" exited with error code ${error.status}.`
    );
  }
}

async function removeExtendedAttributesAsync(projectRoot: string): Promise<void> {
  for (const attribute of ['com.apple.FinderInfo', 'com.apple.provenance']) {
    await spawnAsync('xattr', ['-r', '-d', attribute, path.join(projectRoot, 'ios')]).catch(
      () => {}
    );
  }
}

export async function getAppPathAsync(
  props: Pick<BuildProps, 'xcodeProject' | 'configuration' | 'scheme'>
): Promise<string> {
  const { stdout } = await spawnAsync('xcodebuild', [
    ...getXcodeBuildArgs(props),
    '-showBuildSettings',
    '-json',
  ]);
  let settings;
  try {
    settings = JSON.parse(stdout);
  } catch (error: any) {
    throw new CommandError(
      `Could not parse JSON returned from "xcodebuild -showBuildSettings -json".\n\n${stdout.trim()}\n\nError: ${error.message}`
    );
  }
  const match = settings.find(({ target }: { target: string }) => target === props.scheme);
  if (!match) {
    const targets = settings.map(({ target }: { target: string }) => target).join(', ');
    throw new CommandError(
      `The "${props.scheme}" scheme doesn't build a target named "${props.scheme}". Targets it builds: ${targets}. Edit the scheme in Xcode so it builds the "${props.scheme}" target.`
    );
  }
  const { buildSettings } = match;
  return path.join(buildSettings.TARGET_BUILD_DIR, buildSettings.WRAPPER_NAME);
}
