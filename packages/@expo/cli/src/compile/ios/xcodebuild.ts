import spawnAsync from '@expo/spawn-async';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { stripVTControlCharacters } from 'util';

import { createTempFilePath } from '../../utils/createTempPath';
import { CommandError } from '../../utils/errors';
import { spawnBuildAsync } from '../spawnBuildAsync';
import type { BuildProps } from './resolveOptions';

export function getXcodeBuildArgs(
  props: Pick<BuildProps, 'xcodeProject' | 'configuration' | 'scheme' | 'simulator'>
): string[] {
  return [
    props.xcodeProject.isWorkspace ? '-workspace' : '-project',
    props.xcodeProject.name,
    '-configuration',
    props.configuration,
    '-scheme',
    props.scheme,
    '-destination',
    props.simulator ? `id=${props.simulator.udid}` : 'generic/platform=iOS Simulator',
    '-hideShellScriptEnvironment',
    'COCOAPODS_PARALLEL_CODE_SIGN=true',
    'COMPILER_INDEX_STORE_ENABLE=NO',
    'ARCHS=$(NATIVE_ARCH)',
  ];
}

export async function buildAsync(
  projectRoot: string,
  props: Pick<
    BuildProps,
    'xcodeProject' | 'configuration' | 'scheme' | 'buildCache' | 'simulator' | 'port'
  >
): Promise<void> {
  await removeExtendedAttributesAsync(projectRoot);
  const resultBundlePath = createTempFilePath('build.xcresult');
  try {
    await spawnBuildAsync(
      'xcodebuild',
      [
        ...getXcodeBuildArgs(props),
        ...(props.buildCache ? [] : ['clean', 'build', 'COMPILATION_CACHE_ENABLE_CACHING=NO']),
        ...(props.port ? [`RCT_METRO_PORT=${props.port}`] : []),
        '-resultBundlePath',
        resultBundlePath,
      ],
      {
        stdio: 'inherit',
        env: { ...process.env, RCT_NO_LAUNCH_PACKAGER: 'true' },
      }
    );
  } catch (error: any) {
    await assertXcodeRanAsync(error);
    const buildErrors = await getBuildErrorsAsync(resultBundlePath);
    if (
      buildErrors.includes('database is locked') &&
      buildErrors.includes('there are two concurrent builds running')
    ) {
      throw new CommandError(
        'Failed to build iOS project. Another build of this app is using the same build folder. Wait for it to finish, then try again.'
      );
    }
    throw new CommandError(
      `Failed to build iOS project. "xcodebuild" exited with error code ${error.status}.${buildErrors}`
    );
  } finally {
    await fs.promises.rm(path.dirname(resultBundlePath), { recursive: true, force: true });
  }
}

async function assertXcodeRanAsync(error: any): Promise<void> {
  if (error.signal) {
    throw Object.assign(
      new CommandError(`Failed to build iOS project. "xcodebuild" was stopped by ${error.signal}.`),
      {
        exitCode: 128 + os.constants.signals[error.signal as NodeJS.Signals],
        signal: error.receivedSignal,
      }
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
}

async function getBuildErrorsAsync(resultBundlePath: string): Promise<string> {
  try {
    const { stdout } = await spawnAsync('xcrun', [
      'xcresulttool',
      'get',
      'build-results',
      '--path',
      resultBundlePath,
    ]);
    const { errors } = JSON.parse(stdout);
    const failedScript = errors.some(
      ({ message }: { message: string }) => message === SCRIPT_FAILED
    )
      ? await getFailedScriptAsync(resultBundlePath)
      : undefined;
    return errors
      .map(({ message, sourceURL }: { message: string; sourceURL?: string }) => {
        if (sourceURL) {
          return `\n${formatSourceLocation(sourceURL)}: ${message}`;
        }
        if (message === SCRIPT_FAILED && failedScript) {
          return [`${failedScript.title}: ${message}`, ...getNodeErrorLines(failedScript.output)]
            .map((line) => `\n${line}`)
            .join('');
        }
        return `\n${message}`;
      })
      .join('');
  } catch {
    return '';
  }
}

const SCRIPT_FAILED = 'Command PhaseScriptExecution failed with a nonzero exit code';

type BuildLogSection = {
  title: string;
  startTime?: number;
  duration?: number;
  messages?: { type: string; title: string }[];
  subsections?: BuildLogSection[];
};

async function getFailedScriptAsync(
  resultBundlePath: string
): Promise<{ title: string; output: string[] } | undefined> {
  try {
    const { stdout } = await spawnAsync('xcrun', [
      'xcresulttool',
      'get',
      'log',
      '--type',
      'build',
      '--path',
      resultBundlePath,
    ]);
    const scripts: { title: string; output: string[]; end: number }[] = [];
    const visit = (section: BuildLogSection) => {
      if (
        section.messages?.some(({ type, title }) => type === 'error' && title === SCRIPT_FAILED)
      ) {
        scripts.push({
          title: section.title,
          output: section.messages
            .filter(({ type }) => type !== 'error')
            .map(({ title }) => stripVTControlCharacters(title)),
          end: (section.startTime ?? 0) + (section.duration ?? 0),
        });
      }
      section.subsections?.forEach(visit);
    };
    visit(JSON.parse(stdout));
    return scripts.sort((a, b) => a.end - b.end)[0];
  } catch {
    return undefined;
  }
}

function getNodeErrorLines(output: string[]): string[] {
  const start = output.findIndex((line) => /^\w*Error\b[^:]*: /.test(line));
  if (start === -1) {
    return [];
  }
  const end = output.findIndex((line, index) => index > start && /^\s+at\s/.test(line));
  const lines = output.slice(start, end === -1 ? undefined : end).filter((line) => line.trim());
  return lines.length > 8 ? [...lines.slice(0, 1), '…', ...lines.slice(-7)] : lines;
}

function formatSourceLocation(sourceURL: string): string {
  const url = new URL(sourceURL);
  const location = new URLSearchParams(url.hash.slice(1));
  const line = location.get('StartingLineNumber');
  if (line === null) {
    return fileURLToPath(url);
  }
  const column = Number(location.get('StartingColumnNumber')) + 1;
  return `${fileURLToPath(url)}:${Number(line) + 1}:${column}`;
}

async function removeExtendedAttributesAsync(projectRoot: string): Promise<void> {
  for (const attribute of ['com.apple.FinderInfo', 'com.apple.provenance']) {
    await spawnAsync('xattr', ['-r', '-d', attribute, path.join(projectRoot, 'ios')]).catch(
      () => {}
    );
  }
}

export async function getAppPathAsync(
  props: Pick<BuildProps, 'xcodeProject' | 'configuration' | 'scheme' | 'simulator'>
): Promise<string> {
  const resultBundlePath = createTempFilePath('build-settings.xcresult');
  let stdout: string;
  try {
    ({ stdout } = await spawnAsync('xcodebuild', [
      ...getXcodeBuildArgs(props),
      '-showBuildSettings',
      '-json',
      '-resultBundlePath',
      resultBundlePath,
    ]));
  } catch (error: any) {
    await assertXcodeRanAsync(error);
    const reason = error.stderr?.trim();
    throw new CommandError(
      `Failed to build iOS project. "xcodebuild" exited with error code ${error.status}.${reason ? `\n${reason}` : ''}`
    );
  } finally {
    await fs.promises.rm(path.dirname(resultBundlePath), { recursive: true, force: true });
  }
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
