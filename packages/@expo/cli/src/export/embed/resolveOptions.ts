import { resolveEntryPoint } from '@expo/config/paths';
import canonicalize from '@expo/metro/metro-core/canonicalize';
import type { OutputOptions } from '@expo/metro/metro/shared/types';
import type arg from 'arg';
import os from 'os';
import path from 'path';

import { env } from '../../utils/env';
import { CommandError } from '../../utils/errors';
import type { resolveCustomBooleanArgsAsync } from '../../utils/resolveArgs';
import { isAndroidUsingHermes, isIosUsingHermes } from '../exportHermes';

export interface Options {
  assetsDest?: string;
  assetCatalogDest?: string;
  assetsJsonOutput?: string;
  entryFile: string;
  resetCache: boolean;
  transformer?: string;
  minify?: boolean;
  config?: string;
  platform: string;
  dev: boolean;
  bundleOutput: string;
  bundleEncoding?: OutputOptions['bundleEncoding'];
  maxWorkers?: number;
  sourcemapOutput?: string;
  sourcemapSourcesRoot?: string;
  sourcemapUseAbsolutePath: boolean;
  verbose: boolean;
  unstableTransformProfile?: string;
  eager?: boolean;
  bytecode?: boolean;
  skipServer?: boolean;
}

function assertIsBoolean(val: any): asserts val is boolean {
  if (typeof val !== 'boolean') {
    throw new CommandError(`Expected boolean, got ${typeof val}`);
  }
}

function getBundleEncoding(encoding: string | undefined): OutputOptions['bundleEncoding'] {
  return encoding === 'utf8' || encoding === 'utf16le' || encoding === 'ascii'
    ? encoding
    : undefined;
}

function assertValidAssetsJsonOutput(bundleOutput: string, assetsJsonOutput: string | undefined) {
  if (assetsJsonOutput && path.resolve(assetsJsonOutput) === path.resolve(bundleOutput)) {
    throw new CommandError(
      `--unstable-assets-json-output cannot be the same path as --bundle-output`
    );
  }
}

export function resolveOptions(
  projectRoot: string,
  args: arg.Result<arg.Spec>,
  parsed: Awaited<ReturnType<typeof resolveCustomBooleanArgsAsync>>
): Options {
  const dev = parsed.args['--dev'] ?? true;
  assertIsBoolean(dev);

  const platform = args['--platform'];
  if (!platform) {
    throw new CommandError(`Missing required argument: --platform`);
  }

  const bundleOutput = args['--bundle-output'];

  const commonOptions = {
    entryFile: args['--entry-file'] ?? resolveEntryPoint(projectRoot, { platform }),
    assetCatalogDest: args['--asset-catalog-dest'],
    platform,
    transformer: args['--transformer'],
    // TODO: Support `--dev false`
    //   dev: false,
    bundleOutput,
    bundleEncoding: getBundleEncoding(args['--bundle-encoding']) ?? 'utf8',
    maxWorkers: args['--max-workers'],
    sourcemapOutput: args['--sourcemap-output'],
    sourcemapSourcesRoot: args['--sourcemap-sources-root'],
    sourcemapUseAbsolutePath: !!parsed.args['--sourcemap-use-absolute-path'],
    assetsDest: args['--assets-dest'],
    assetsJsonOutput: args['--unstable-assets-json-output'] || undefined,
    unstableTransformProfile: args['--unstable-transform-profile'],
    resetCache: !!parsed.args['--reset-cache'],
    verbose: args['--verbose'] ?? env.EXPO_DEBUG,
    config: args['--config'] ? path.resolve(args['--config']) : undefined,
    dev,
    minify: parsed.args['--minify'] as boolean | undefined,
    eager: !!parsed.args['--eager'],
    bytecode: parsed.args['--bytecode'] as boolean | undefined,
    skipServer: !!parsed.args['--skip-server'],
  };

  if (commonOptions.eager) {
    const eagerOptions = resolveEagerOptionsAsync(projectRoot, commonOptions);
    assertValidAssetsJsonOutput(eagerOptions.bundleOutput, eagerOptions.assetsJsonOutput);
    return eagerOptions;
  }

  // Perform extra assertions after the eager options are resolved.

  if (!bundleOutput) {
    throw new CommandError(`Missing required argument: --bundle-output`);
  }

  assertValidAssetsJsonOutput(bundleOutput, commonOptions.assetsJsonOutput);

  const minify = parsed.args['--minify'] ?? !dev;
  assertIsBoolean(minify);

  return { ...commonOptions, minify, bundleOutput };
}

function getTemporaryPath() {
  return path.join(os.tmpdir(), Math.random().toString(36).substring(2));
}

/** Best effort guess of which options will be used for the export:embed invocation that is called from the native build scripts. */
export function resolveEagerOptionsAsync(
  projectRoot: string,
  {
    dev,
    platform,
    assetsDest,
    assetsJsonOutput,
    bundleOutput,
    minify,
    ...options
  }: Partial<Omit<Options, 'platform' | 'dev'>> & {
    platform: string;
    dev: boolean;
  }
): Options {
  // If the minify prop is undefined, then check if the project is using hermes.
  minify ??= !(platform === 'android'
    ? isAndroidUsingHermes(projectRoot)
    : isIosUsingHermes(projectRoot));

  let destination: string | undefined;

  if (!assetsDest) {
    destination ??= getTemporaryPath();
    assetsDest = path.join(destination, 'assets');
  }

  if (!assetsJsonOutput) {
    destination ??= getTemporaryPath();
    assetsJsonOutput = path.join(destination, 'assets.json');
  }

  if (!bundleOutput) {
    destination ??= getTemporaryPath();
    // Apple platforms (ios/tvos/macos) use `main.jsbundle`; Android uses `index.js`.
    bundleOutput =
      platform === 'android'
        ? path.join(destination, 'index.js')
        : path.join(destination, 'main.jsbundle');
  }

  return {
    ...options,
    eager: options.eager ?? true,
    bundleOutput,
    assetsDest,
    assetsJsonOutput,
    entryFile: options.entryFile ?? resolveEntryPoint(projectRoot, { platform }),
    resetCache: !!options.resetCache,
    platform,
    minify,
    dev,
    bundleEncoding: 'utf8',
    sourcemapUseAbsolutePath: false,
    verbose: env.EXPO_DEBUG,
  };
}

export function getExportEmbedOptionsKey({
  // Extract all values that won't change the Metro results.
  resetCache,
  assetsDest,
  assetsJsonOutput,
  bundleOutput,
  verbose,
  maxWorkers,
  eager,
  ...options
}: Options) {
  // Create a sorted key for the options, removing values that won't change the Metro results.
  return JSON.stringify(options, canonicalize);
}

export function deserializeEagerKey(key: string) {
  return JSON.parse(key) as { options: Options; key: string };
}
