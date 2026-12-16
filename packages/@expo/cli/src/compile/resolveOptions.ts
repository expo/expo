import fs from 'fs';
import path from 'path';

import { canResolveDevClient } from '../start/detectDevClient';
import { ensureDirectory, maybeRealpathSync } from '../utils/dir';
import { CommandError } from '../utils/errors';
import type { EnvironmentMode } from '../utils/nodeEnv';
import { resolveMode } from './resolveMode';

export type Platform = 'ios' | 'android';

export type OutputType = 'app' | 'ipa' | 'apk' | 'aab';

const platforms: Record<Platform, { installable: OutputType; store: OutputType }> = {
  ios: { installable: 'app', store: 'ipa' },
  android: { installable: 'apk', store: 'aab' },
};

export type Options = {
  dev?: boolean;
  prod?: boolean;
  device?: string;
  'output-dir'?: string;
  'output-type'?: string;
  'no-build-cache'?: boolean;
  port?: string;
};

export type ResolvedOptions = {
  mode: EnvironmentMode;
  outputDir?: string;
  outputType: OutputType;
  buildCache: boolean;
  device?: string;
  port?: number;
};

export function resolveOptions(platform: Platform, options: Options): ResolvedOptions {
  const mode = resolveMode(options);
  const outputType = resolveOutputType({
    platform,
    mode,
    device: options.device,
    outputType: options['output-type'],
  });
  const { installable } = platforms[platform];
  if (options.device && platform === 'android' && mode === 'production') {
    throw new CommandError(
      'BAD_ARGS',
      'The --device option only applies to development builds. Build with --dev, or omit --device.'
    );
  }
  if (outputType === 'ipa') {
    throw new CommandError(
      'BAD_ARGS',
      `Building an ${outputType} is not supported yet. Pass --output-type ${installable} to build an ${installable}.`
    );
  }
  return {
    mode,
    outputDir: options['output-dir'],
    outputType,
    buildCache: !options['no-build-cache'],
    device: options.device,
    port: resolvePort(mode, options.port),
  };
}

function resolvePort(mode: EnvironmentMode, port?: string): number | undefined {
  if (port !== undefined && mode === 'production') {
    throw new CommandError(
      'BAD_ARGS',
      `The --port option only applies to development builds. Build with --dev, or omit --port.`
    );
  }
  const envPort = mode === 'development' ? process.env.RCT_METRO_PORT || undefined : undefined;
  const value = port ?? envPort;
  if (value === undefined) {
    return undefined;
  }
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65_535) {
    const source = port !== undefined ? 'option: --port' : 'RCT_METRO_PORT:';
    throw new CommandError('BAD_ARGS', `Invalid ${source} ${value}. Use a port from 1 to 65535.`);
  }
  return Number(value);
}

export function assertPortApplies(projectRoot: string, port?: string): void {
  if (port !== undefined && canResolveDevClient(projectRoot)) {
    throw new CommandError(
      'BAD_ARGS',
      `The --port option has no effect in apps with expo-dev-client, since the dev launcher picks the dev server. Omit --port.`
    );
  }
}

export function resolveOutputDir(projectRoot: string, outputDir?: string): string | undefined {
  if (!outputDir) {
    return undefined;
  }
  const resolvedOutputDir = path.resolve(projectRoot, outputDir);
  const realOutputDir = maybeRealpathSync(resolvedOutputDir) ?? resolvedOutputDir;
  try {
    ensureDirectory(realOutputDir);
    fs.accessSync(realOutputDir, fs.constants.W_OK);
  } catch (error: any) {
    throw new CommandError(
      'BAD_ARGS',
      `Could not write to the output directory ${realOutputDir} (${error.code}).`
    );
  }
  return realOutputDir;
}

function resolveOutputType({
  platform,
  mode,
  device,
  outputType,
}: {
  platform: Platform;
  mode: EnvironmentMode;
  device?: string;
  outputType?: string;
}): OutputType {
  const { installable, store } = platforms[platform];
  if (!outputType) {
    return mode === 'production' && !device ? store : installable;
  }
  if (outputType === installable || outputType === store) {
    return outputType;
  }
  throw new CommandError(
    'BAD_ARGS',
    `Invalid option: --output-type ${outputType}. Valid options are: ${installable}, ${store}`
  );
}
