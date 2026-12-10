/**
 * Copyright © 2022 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import type { ExpoConfig, Platform } from '@expo/config';
import { getPlatformsFromConfig } from '@expo/config';
import { getPlatformExtensions } from '@expo/config/paths';
import type { ConfigT } from '@expo/metro/metro-config';
import type {
  Resolution,
  ResolutionContext,
  CustomResolutionContext,
} from '@expo/metro/metro-resolver';
import { resolve as resolver } from '@expo/metro/metro-resolver';
import type { SourceFileResolution } from '@expo/metro/metro-resolver/types';
import type Bundler from '@expo/metro/metro/Bundler';
import { resolveFrom } from '@expo/require-utils';
import fs from 'fs';
import path from 'path';

import { Log } from '../../../log';
import { isPathInside } from '../../../utils/dir';
import { env } from '../../../utils/env';
import { isServerEnvironment } from '../middleware/metroOptions';
import type { PlatformBundlers } from '../platformBundlers';
import type { ExpoMetroConfig } from './ExpoMetroConfig';
import { getBrowserSlotImport, getCompiledRouteGraphModuleId } from './compiledRouteGraph';
import type { AutolinkingModuleResolverInput } from './createExpoAutolinkingResolver';
import {
  createAutolinkingModuleResolverInput,
  createAutolinkingModuleResolver,
} from './createExpoAutolinkingResolver';
import { createFallbackModuleResolver } from './createExpoFallbackResolver';
import { createTypescriptResolver } from './createTypescriptResolver';
import { FailedToResolveNativeOnlyModuleError } from './errors/FailedToResolveNativeOnlyModuleError';
import { isNodeExternal, shouldCreateVirtualShim } from './externals';
import {
  isFailedToResolveNameError,
  isFailedToResolvePathError,
  isFailedToResolveUnsupportedError,
} from './metroErrors';
import { getMetroBundlerWithVirtualModules } from './metroVirtualModules';
import { withMetroErrorReportingResolver } from './withMetroErrorReportingResolver';
import { withMetroMutatedResolverContext, withMetroResolvers } from './withMetroResolvers';
import { withMetroSupervisingTransformWorker } from './withMetroSupervisingTransformWorker';

export type StrictResolver = (moduleName: string) => Resolution;
export type StrictResolverFactory = (
  context: ResolutionContext,
  platform: string | null
) => StrictResolver;

interface PlatformExtensions {
  sourceExts: string[];
  unstable_conditionNames: string[];
}

function constructPlatformExtensions(
  config: ConfigT
): Record<string, PlatformExtensions | undefined> {
  const platformExtensions: Record<string, PlatformExtensions | undefined> = Object.create(null);
  // TODO(@kitten): Temporary internal override config for per-platform extensions
  let unstable_platformExtensions: Record<string, string[] | undefined> | undefined;
  if (
    config.resolver &&
    'unstable_platformExtensions' in config.resolver &&
    config.resolver.unstable_platformExtensions &&
    typeof config.resolver.unstable_platformExtensions === 'object'
  ) {
    unstable_platformExtensions = config.resolver.unstable_platformExtensions as any;
  }
  for (const platform of config.resolver?.platforms ?? []) {
    const customPlatformExtensions = unstable_platformExtensions?.[platform];
    const sourceExts = getPlatformExtensions(
      platform,
      config.resolver.sourceExts,
      customPlatformExtensions
    );
    // Platform-less resolution drops the platform's package-exports conditions, so fold them in.
    const unstable_conditionNames = [
      ...config.resolver.unstable_conditionNames,
      ...(config.resolver.unstable_conditionsByPlatform[platform] ?? []),
    ];
    if (sourceExts) {
      platformExtensions[platform as Platform] = { sourceExts, unstable_conditionNames };
    }
  }
  return platformExtensions;
}

function resolveWithPlatformExtensions(
  platformExtensions: PlatformExtensions,
  context: ResolutionContext,
  moduleName: string
): Resolution {
  const platformContext = asWritable(context);
  platformContext.preferNativePlatform = false;
  platformContext.sourceExts = platformExtensions.sourceExts;
  platformContext.unstable_conditionNames = platformExtensions.unstable_conditionNames;
  return resolver(platformContext, moduleName, null);
}

function asWritable<T>(input: T): { -readonly [K in keyof T]: T[K] } {
  return input;
}

const _reactNativeHostPackages = new Map<string, string | null>();
const _reactNativeHostPathPatterns = new Map<string, RegExp | null>();

function getReactNativeHostPackage(platform: string | null): string | null {
  if (!platform) {
    return null;
  }
  let supportPackage = _reactNativeHostPackages.get(platform);
  if (supportPackage === undefined) {
    const { getSupportPackageForPlatform } =
      require('expo/internal/unstable-autolinking-exports') as typeof import('expo-modules-autolinking/exports');
    supportPackage = getSupportPackageForPlatform(platform);
    _reactNativeHostPackages.set(platform, supportPackage);
  }
  return supportPackage;
}

function getReactNativeHostPathPattern(platform: string | null): RegExp | null {
  if (!platform) {
    return null;
  }
  let pattern = _reactNativeHostPathPatterns.get(platform);
  if (pattern === undefined) {
    const supportPackage = getReactNativeHostPackage(platform);
    pattern = supportPackage
      ? new RegExp(`[\\\\/]node_modules[\\\\/]${supportPackage}[\\\\/]`)
      : null;
    _reactNativeHostPathPatterns.set(platform, pattern);
  }
  return pattern;
}

function withWebPolyfills(
  config: ConfigT,
  {
    getMetroBundler,
  }: {
    getMetroBundler: () => Bundler;
  }
): ConfigT {
  const originalGetPolyfills = config.serializer.getPolyfills
    ? config.serializer.getPolyfills.bind(config.serializer)
    : () => [];

  const getPolyfills: typeof originalGetPolyfills = (ctx) => {
    const virtualEnvVarId = `\0polyfill:environment-variables`;

    getMetroBundlerWithVirtualModules(getMetroBundler()).setVirtualModule(
      virtualEnvVarId,
      (() => {
        return `//`;
      })()
    );

    const virtualModuleId = `\0polyfill:external-require`;

    getMetroBundlerWithVirtualModules(getMetroBundler()).setVirtualModule(
      virtualModuleId,
      (() => {
        if (ctx.platform === 'web') {
          // NOTE(@hassankhan): We need to wrap require in an arrow function rather than assigning
          // it directly because `workerd` loses its `this` context when `require` is dereferenced
          // and called later.
          return `global.$$require_external = typeof require !== "undefined" ? (m) => require(m) : () => null;`;
        } else {
          // Wrap in try/catch to support Android.
          return 'try { global.$$require_external = typeof expo === "undefined" ? require : (moduleId) => { throw new Error(`Node.js standard library module ${moduleId} is not available in this JavaScript environment`);} } catch { global.$$require_external = (moduleId) => { throw new Error(`Node.js standard library module ${moduleId} is not available in this JavaScript environment`);} }';
        }
      })()
    );

    const virtualModulesPolyfills = [virtualModuleId, virtualEnvVarId];

    if (ctx.platform === 'web') {
      try {
        // TODO(@kitten): Vendor these polyfills. React Native 0.87 removed the public
        // `react-native/rn-get-polyfills` API, so we now reach directly into
        // `@react-native/js-polyfills` (matching `@expo/metro-config`) — the opposite of what we
        // want long-term.
        const rnGetPolyfills: () => string[] = require('@react-native/js-polyfills');
        return [
          ...virtualModulesPolyfills,
          // Ensure that the error-guard polyfill is included in the web polyfills to
          // make metro-runtime work correctly.
          // TODO: This module is pretty big for a function that simply re-throws an error that doesn't need to be caught.
          ...rnGetPolyfills().filter((x: string) => !x.includes('/console')),
        ];
      } catch (error: any) {
        if ('code' in error && error.code === 'MODULE_NOT_FOUND') {
          // If the polyfills aren't installed, because we're targeting web, we still continue
          // This should be rare, but we add it so we don't unnecessarily have a fixed peer dependency on react-native
          return virtualModulesPolyfills;
        } else {
          throw error;
        }
      }
    }

    // Generally uses `@expo/metro-config`'s `getPolyfills` function, unless overridden
    const polyfills = originalGetPolyfills(ctx);
    return [
      ...polyfills,
      ...virtualModulesPolyfills,
      // Removed on server platforms during the transform.
      require.resolve('expo/virtual/streams.js'),
    ];
  };

  return {
    ...config,
    serializer: {
      ...config.serializer,
      getPolyfills,
    },
  };
}

function normalizeSlashes(p: string) {
  return p.replace(/\\/g, '/');
}

export function getNodejsExtensions(srcExts: readonly string[]): string[] {
  const mjsExts = srcExts.filter((ext) => /mjs$/.test(ext));
  const nodejsSourceExtensions = srcExts.filter((ext) => !/mjs$/.test(ext));
  // find index of last `*.js` extension
  const jsIndex = nodejsSourceExtensions.reduce((index, ext, i) => {
    return /jsx?$/.test(ext) ? i : index;
  }, -1);

  // insert `*.mjs` extensions after `*.js` extensions
  nodejsSourceExtensions.splice(jsIndex + 1, 0, ...mjsExts);

  return nodejsSourceExtensions;
}

const HMR_CLIENT_PROD_SHIM_ID = '\0shim:HMRClientProdShim.js';
const HMR_CLIENT_PROD_SHIM = `
const HMRClientProdShim = {
  setup() {},
  enable() {
    console.error(
      'Fast Refresh is disabled in JavaScript bundles built in production mode. Did you forget to run Metro?'
    );
  },
  disable() {},
  registerBundle() {},
  log() {},
};
export default HMRClientProdShim;
`;

/**
 * Apply custom resolvers to do the following:
 * - Disable `.native.js` extensions on web.
 * - Alias `react-native` to `react-native-web` on web.
 * - Add support for `tsconfig.json`/`jsconfig.json` aliases via `compilerOptions.paths`.
 * - Redirect legacy AssetRegistry imports to new public RN API (to remove in Expo SDK 59)
 *   - `react-native/Libraries/Image/AssetRegistry` -> `react-native/asset-registry`
 *   - `@react-native/assets-registry/registry` -> `react-native/asset-registry`
 */
export function withExtendedResolver(
  config: ConfigT,
  {
    autolinkingModuleResolverInput,
    isTsconfigPathsEnabled,
    isExporting,
    isReactServerComponentsEnabled,
    getMetroBundler,
  }: {
    autolinkingModuleResolverInput?: AutolinkingModuleResolverInput;
    isTsconfigPathsEnabled?: boolean;
    isExporting?: boolean;
    isReactServerComponentsEnabled?: boolean;
    getMetroBundler: () => Bundler;
  }
) {
  if (isReactServerComponentsEnabled) {
    Log.warn(`Experimental React Server Components (RSC) are enabled.`);
  }

  if (isExporting && !isReactServerComponentsEnabled) {
    config = {
      ...config,
      resolver: { ...config.resolver, unstable_allowVirtualModules: true },
    };
  }

  const aliases: { [key: string]: Record<string, string> } = {
    web: {
      'react-native': 'react-native-web',
      'react-native/index': 'react-native-web',
      'react-native/asset-registry': 'react-native-web/asset-registry',
      'react-native/Libraries/Image/resolveAssetSource': 'expo-asset/build/resolveAssetSource',
    },
  };

  let _universalAliases: [RegExp, string][] | null;

  function getUniversalAliases() {
    if (_universalAliases) {
      return _universalAliases;
    }

    _universalAliases = [];

    // This package is currently always installed as it is included in the `expo` package.
    if (resolveFrom(config.projectRoot, '@expo/vector-icons/package.json')) {
      _universalAliases.push([/^react-native-vector-icons(\/.*)?/, '@expo/vector-icons$1']);
    }
    if (isReactServerComponentsEnabled) {
      if (resolveFrom(config.projectRoot, 'expo-router/rsc')) {
        _universalAliases.push([/^expo-router$/, 'expo-router/rsc']);
        // Bridge the internal entry point which is a standalone import to ensure package.json resolution works as expected.
        _universalAliases.push([/^expo-router\/entry-classic$/, 'expo-router/rsc/entry']);
      }
    }
    return _universalAliases;
  }

  // used to resolve externals in `requestCustomExternals` from the project root
  const projectRootOriginPath = path.join(config.projectRoot, 'package.json');

  const preferredMainFields: { [key: string]: string[] } = {
    // Defaults from Expo Webpack. Most packages using `react-native` don't support web
    // in the `react-native` field, so we should prefer the `browser` field.
    // https://github.com/expo/router/issues/37
    web: ['browser', 'module', 'main'],
  };

  let nodejsSourceExtensions: string[] | null = null;

  const platformExtensions = constructPlatformExtensions(config);

  const getStrictResolver: StrictResolverFactory = (
    { resolveRequest, ...context },
    platform
  ): StrictResolver => {
    return function doResolve(moduleName: string): Resolution {
      if (platform != null && platformExtensions[platform]) {
        return resolveWithPlatformExtensions(platformExtensions[platform], context, moduleName);
      } else {
        return resolver(context, moduleName, platform);
      }
    };
  };

  function getOptionalResolver(context: ResolutionContext, platform: string | null) {
    const doResolve = getStrictResolver(context, platform);
    return function optionalResolve(moduleName: string): Resolution | null {
      try {
        return doResolve(moduleName);
      } catch (error) {
        // If the error is directly related to a resolver not being able to resolve a module, then
        // we can ignore the error and try the next resolver. Otherwise, we should throw the error.
        const isResolutionError =
          isFailedToResolveNameError(error) ||
          isFailedToResolvePathError(error) ||
          isFailedToResolveUnsupportedError(error);
        if (!isResolutionError) {
          throw error;
        }
      }
      return null;
    };
  }

  // TODO: This is a hack to get resolveWeak working.
  const idFactory = (config.serializer?.createModuleIdFactory?.() ??
    ((id: number | string, context: { platform: string; environment?: string }): number | string =>
      id)) as (
    id: number | string,
    context: { platform: string; environment?: string }
  ) => number | string;

  // We're manually resolving the `asyncRequireModulePath` since it's a module request
  // However, in isolated installations it might not resolve from all paths, so we're resolving
  // it from the project root manually
  let _asyncRequireModuleResolvedPath: string | null | undefined;
  const getAsyncRequireModule = () => {
    if (_asyncRequireModuleResolvedPath === undefined) {
      _asyncRequireModuleResolvedPath =
        resolveFrom(config.projectRoot, config.transformer.asyncRequireModulePath) ?? null;
    }
    return _asyncRequireModuleResolvedPath
      ? ({ type: 'sourceFile', filePath: _asyncRequireModuleResolvedPath } as const)
      : null;
  };

  // If Node.js pass-through, then remap to a module like `module.exports = $$require_external(<module>)`.
  // If module should be shimmed, remap to an empty module.
  const externals: {
    match: (context: ResolutionContext, moduleName: string, platform: string | null) => boolean;
    replace: 'empty' | 'node' | 'weak';
  }[] = [
    {
      match: (context: ResolutionContext, moduleName: string) => {
        if (
          // Disable internal externals when exporting for production.
          context.customResolverOptions.exporting ||
          // These externals are only for Node.js environments.
          !isServerEnvironment(context.customResolverOptions?.environment)
        ) {
          return false;
        }

        if (context.customResolverOptions?.environment === 'react-server') {
          // Ensure these non-react-server modules are excluded when bundling for React Server Components in development.
          return /^(@babel\/runtime\/.+|debug|metro-runtime\/src\/modules\/HMRClient|metro|acorn-loose|acorn|chalk|ws|ansi-styles|supports-color|color-convert|has-flag|utf-8-validate|color-name|react-refresh\/runtime|@remix-run\/node\/.+)$/.test(
            moduleName
          );
        }

        // TODO: Windows doesn't support externals somehow.
        if (process.platform === 'win32') {
          return false;
        }

        // Extern these modules in standard Node.js environments in development to prevent API routes side-effects
        // from leaking into the dev server process.
        return /^(react|@radix-ui\/.+|@babel\/runtime\/.+|react-dom(\/.+)?|debug|acorn-loose|acorn|css-in-js-utils\/lib\/.+|hyphenate-style-name|color|color-string|color-convert|color-name|fontfaceobserver|fast-deep-equal|query-string|escape-string-regexp|invariant|postcss-value-parser|memoize-one|nullthrows|strict-uri-encode|decode-uri-component|split-on-first|filter-obj|warn-once|simple-swizzle|is-arrayish|inline-style-prefixer\/.+)$/.test(
          moduleName
        );
      },
      replace: 'node',
    },
    // Externals to speed up async split chunks by extern-ing common packages that appear in the root client chunk.
    {
      match: (context: ResolutionContext, moduleName: string, platform: string | null) => {
        if (
          // Disable internal externals when exporting for production.
          context.customResolverOptions.exporting ||
          // These externals are only for client environments.
          isServerEnvironment(context.customResolverOptions?.environment) ||
          // Only enable for client boundaries
          !context.customResolverOptions.clientboundary
        ) {
          return false;
        }

        // We don't support this in the resolver at the moment.
        if (moduleName.endsWith('/package.json')) {
          return false;
        }

        const isExternal = // Extern these modules in standard Node.js environments.
          /^(deprecated-react-native-prop-types|react|react\/jsx-dev-runtime|scheduler|react-native|react-dom(\/.+)?|metro-runtime(\/.+)?)$/.test(
            moduleName
          ) ||
          // TODO: Add more
          /^@babel\/runtime\/helpers\/(wrapNativeSuper)$/.test(moduleName);

        return isExternal;
      },
      replace: 'weak',
    },
  ];

  const skipMetroMainFieldOverride = env.EXPO_METRO_NO_MAIN_FIELD_OVERRIDE;
  const useExpoUnstableLogBox = env.EXPO_UNSTABLE_LOG_BOX;
  const metroConfigWithCustomResolver = withMetroResolvers(config, [
    // Mock out production react imports in development.
    function requestDevMockProdReact(
      context: ResolutionContext,
      moduleName: string,
      platform: string | null
    ) {
      // This resolution is dev-only to prevent bundling the production React packages in development.
      if (!context.dev) return null;

      if (
        // Match react-native renderers (in the platform's react-native host package).
        (platform !== 'web' &&
          getReactNativeHostPathPattern(platform)?.test(context.originModulePath) &&
          moduleName.match(/([\\/]ReactFabric|ReactNativeRenderer)-prod/)) ||
        // Match react production imports.
        (moduleName.match(/\.production(\.min)?\.js$/) &&
          // Match if the import originated from a react package.
          context.originModulePath.match(/[\\/]node_modules[\\/](react[-\\/]|scheduler[\\/])/))
      ) {
        // /Users/path/to/expo/node_modules/react/index.js ./cjs/react.production.min.js
        // /Users/path/to/expo/node_modules/react/jsx-dev-runtime.js ./cjs/react-jsx-dev-runtime.production.min.js
        // /Users/path/to/expo/node_modules/react-is/index.js ./cjs/react-is.production.min.js
        // /Users/path/to/expo/node_modules/react-refresh/runtime.js ./cjs/react-refresh-runtime.production.min.js
        // /Users/path/to/expo/node_modules/react-native/node_modules/scheduler/index.native.js ./cjs/scheduler.native.production.min.js
        // /Users/path/to/expo/node_modules/react-native/node_modules/react-is/index.js ./cjs/react-is.production.min.js
        return {
          type: 'empty',
        };
      }
      return null;
    },

    isTsconfigPathsEnabled
      ? createTypescriptResolver({
          getStrictResolver,
          projectRoot: config.projectRoot,
          getMetroBundler,
          watch: !isExporting && !env.CI,
        })
      : undefined,

    // Node.js externals support
    function requestNodeExternals(
      context: ResolutionContext,
      moduleName: string,
      platform: string | null
    ) {
      const isServer =
        context.customResolverOptions?.environment === 'node' ||
        context.customResolverOptions?.environment === 'react-server';

      const moduleId = isNodeExternal(moduleName);
      if (!moduleId) {
        return null;
      }

      if (
        // In browser runtimes, we want to either resolve a local node module by the same name, or shim the module to
        // prevent crashing when Node.js built-ins are imported.
        !isServer
      ) {
        // Perform optional resolve first. If the module doesn't exist (no module in the node_modules)
        // then we can mock the file to use an empty module.
        const result = getOptionalResolver(context, platform)(moduleName);

        if (!result && platform !== 'web') {
          // Preserve previous behavior where native throws an error on node.js internals.
          return null;
        }

        return (
          result ?? {
            // In this case, mock the file to use an empty module.
            type: 'empty',
          }
        );
      }
      const contents = `module.exports=$$require_external('node:${moduleId}');`;
      const virtualModuleId = `\0node:${moduleId}`;
      getMetroBundlerWithVirtualModules(getMetroBundler()).setVirtualModule(
        virtualModuleId,
        contents
      );
      return {
        type: 'sourceFile',
        filePath: virtualModuleId,
      };
    },

    // Custom externals support
    function requestCustomExternals(
      context: ResolutionContext,
      moduleName: string,
      platform: string | null
    ) {
      // We don't support this in the resolver at the moment.
      if (moduleName.endsWith('/package.json')) {
        return null;
      }
      // Skip applying JS externals for CSS files.
      if (/\.(s?css|sass)$/.test(context.originModulePath)) {
        return null;
      }

      for (const external of externals) {
        if (external.match(context, moduleName, platform)) {
          if (external.replace === 'empty') {
            return {
              type: external.replace,
            };
          } else if (external.replace === 'weak') {
            // TODO: Make this use require.resolveWeak again. Previously this was just resolving to the same path.
            const realModule = getStrictResolver(context, platform)(moduleName);
            const realPath = realModule.type === 'sourceFile' ? realModule.filePath : moduleName;
            const opaqueId = idFactory(realPath, {
              platform: platform!,
              environment:
                typeof context.customResolverOptions?.environment === 'string'
                  ? context.customResolverOptions.environment
                  : undefined,
            });
            const metroRequire = `${config.transformer.globalPrefix}__r`;
            const contents =
              typeof opaqueId === 'number'
                ? `module.exports=/*${moduleName}*/${metroRequire}(${opaqueId})`
                : `module.exports=/*${moduleName}*/${metroRequire}(${JSON.stringify(opaqueId)})`;
            // const contents = `module.exports=/*${moduleName}*/__r(require.resolveWeak('${moduleName}'))`;
            // const generatedModuleId = fastHashMemoized(contents);
            const virtualModuleId = `\0weak:${opaqueId}`;
            getMetroBundlerWithVirtualModules(getMetroBundler()).setVirtualModule(
              virtualModuleId,
              contents
            );
            return {
              type: 'sourceFile',
              filePath: virtualModuleId,
            };
          } else if (external.replace === 'node') {
            // TODO(@kitten): Temporary workaround. Our externals logic here isn't generic and only works
            // for development and not exports. We never intend to use it in exported production bundles,
            // however, this is still a dangerous implementation. To protect us from externalizing modules
            // that aren't available to the app, we force any resolution to happen via the project root
            const projectRootContext: ResolutionContext = {
              ...context,
              nodeModulesPaths: [],
              originModulePath: projectRootOriginPath,
              disableHierarchicalLookup: false,
            };
            const externModule = getStrictResolver(projectRootContext, platform)(moduleName);
            if (externModule.type !== 'sourceFile') {
              return null;
            }
            const contents = `module.exports=$$require_external('${moduleName}')`;
            const virtualModuleId = `\0node:${moduleName}`;
            getMetroBundlerWithVirtualModules(getMetroBundler()).setVirtualModule(
              virtualModuleId,
              contents
            );
            return {
              type: 'sourceFile',
              filePath: virtualModuleId,
            };
          } else {
            external.replace satisfies never;
          }
        }
      }
      return null;
    },

    function requestCompiledRouteGraph(
      context: ResolutionContext,
      moduleName: string,
      platform: string | null
    ): Resolution | null {
      const environment = context.customResolverOptions?.environment;
      const isClient = !isServerEnvironment(environment);
      const isRenderExport =
        environment === 'node' && context.customResolverOptions?.compiledRouteGraph != null;
      if (
        platform === 'web' &&
        !context.dev &&
        (isClient || isRenderExport) &&
        moduleName === 'expo-router'
      ) {
        const entry = getBrowserSlotImport(getMetroBundler(), context.originModulePath);
        if (entry) {
          const resolution = getStrictResolver(context, platform)(entry);
          if (resolution.type === 'sourceFile') {
            // Metro caches physical source resolutions by directory. Use virtual resolutions for
            // both entries in these directories so one route cannot change a sibling's imports.
            return {
              type: 'virtualModule',
              virtualPath: resolution.filePath + '.expo-slot-entry.js',
              source: `export * from ${JSON.stringify(resolution.filePath)};`,
            };
          }
        }
      }
      if (
        platform === 'web' &&
        !context.dev &&
        (isClient || isRenderExport) &&
        (moduleName === 'expo-router/internal/compiled-route-data' ||
          moduleName === 'expo-router/internal/browser-root' ||
          (isClient &&
            (moduleName === 'expo-router/internal/runtime-route-graph' ||
              moduleName === 'expo-router/internal/root-launcher')))
      ) {
        const filePath = getCompiledRouteGraphModuleId(getMetroBundler(), moduleName);
        if (filePath) {
          return { type: 'sourceFile', filePath };
        }
      }
      return null;
    },

    // Basic moduleId aliases
    function requestAlias(context: ResolutionContext, moduleName: string, platform: string | null) {
      // Conditionally remap `react-native` to `react-native-web` on web in
      // a way that doesn't require Babel to resolve the alias.
      if (platform && platform in aliases && aliases[platform]![moduleName]) {
        const redirectedModuleName = aliases[platform]![moduleName];
        return getStrictResolver(context, platform)(redirectedModuleName);
      }

      for (const [matcher, alias] of getUniversalAliases()) {
        const match = moduleName.match(matcher);
        if (match) {
          const aliasedModule = alias.replace(
            /\$(\d+)/g,
            (_, index) => match[parseInt(index, 10)] ?? ''
          );
          const doResolve = getStrictResolver(context, platform);
          return doResolve(aliasedModule);
        }
      }

      return null;
    },

    // Polyfill for asset registry (assetRegistryPath) and async require module (asyncRequireModulePath)
    function requestStableConfigModules(
      context: ResolutionContext,
      moduleName: string,
      platform: string | null
    ) {
      if (moduleName === config.transformer.asyncRequireModulePath) {
        return getAsyncRequireModule();
      }

      // TODO(@bycedric): React Native 0.87+ drops `react-native/Libraries/Image/AssetRegistry.js`,
      // in favor of the public API alternative `import { AssetRegistry } from 'react-native'`.
      // Some libraries have not moved over to `@react-native/assets-registry/registry` or the
      // new public API, causing resolution or registry issues. This forces usage of the new API.
      // `react-native-web@>=0.21.4` contains the `react-native-web/asset-registry` export too.
      // TODO(@bycedric): Drop this in Expo SDK 59
      if (
        /^@react-native\/assets-registry\/registry(\.js)?$/.test(moduleName) ||
        /^react-native\/Libraries\/Image\/AssetRegistry(\.js)?$/.test(moduleName)
      ) {
        return getStrictResolver(
          context,
          platform
        )(platform === 'web' ? 'react-native-web/asset-registry' : 'react-native/asset-registry');
      }

      return null;
    },

    createAutolinkingModuleResolver(autolinkingModuleResolverInput, {
      getStrictResolver,
    }),

    // TODO: Reduce these as much as possible in the future.
    // Complex post-resolution rewrites.
    function requestPostRewrites(
      context: ResolutionContext,
      moduleName: string,
      platform: string | null
    ) {
      // TODO(@kitten): replace and abstract doResolve logic, since it's unsafe and inefficient
      function doResolve(moduleName: string) {
        const projectRootContext: ResolutionContext = {
          ...context,
          nodeModulesPaths: [],
          originModulePath: projectRootOriginPath,
          disableHierarchicalLookup: false,
        };
        return getStrictResolver(projectRootContext, platform)(moduleName);
      }

      const result = getStrictResolver(context, platform)(moduleName);
      if (result.type !== 'sourceFile') {
        return result;
      }

      const normalizedPath = normalizeSlashes(result.filePath);

      const doReplace = (from: string, to: string | undefined, options?: { throws?: boolean }) =>
        doReplaceHelper(from, to, {
          normalizedPath,
          doResolve,
          ...options,
        });
      const doReplaceStrict = (from: string, to: string | undefined) =>
        doReplace(from, to, { throws: true });

      if (platform === 'web') {
        if (result.filePath.includes('node_modules')) {
          // Disallow importing confusing native modules on web
          if (
            [
              'react-native/Libraries/ReactPrivate/ReactNativePrivateInitializeCore',
              'react-native/Libraries/Utilities/codegenNativeCommands',
              'react-native/Libraries/Utilities/codegenNativeComponent',
            ].some((matcher) =>
              // Support absolute and modules with .js extensions.
              moduleName.includes(matcher)
            )
          ) {
            throw new FailedToResolveNativeOnlyModuleError(
              moduleName,
              path.relative(config.projectRoot, context.originModulePath)
            );
          }

          // Replace with static shims

          // Drop everything up until the `node_modules` folder.
          const normalName = normalizedPath.replace(/.*node_modules\//, '');

          const shimFile = shouldCreateVirtualShim(normalName);
          if (shimFile) {
            const virtualId = `\0shim:${normalName}`;
            const bundler = getMetroBundlerWithVirtualModules(getMetroBundler());
            if (!bundler.hasVirtualModule(virtualId)) {
              bundler.setVirtualModule(virtualId, fs.readFileSync(shimFile, 'utf8'));
            }
            return {
              ...result,
              filePath: virtualId,
            };
          }
        }
      } else {
        const isServer =
          context.customResolverOptions?.environment === 'node' ||
          context.customResolverOptions?.environment === 'react-server';
        const hostPackage = getReactNativeHostPackage(platform) ?? 'react-native';

        // Shim out React Native native runtime globals in server mode for native.
        if (isServer) {
          const emptyInitializeCore = doReplace(
            `${hostPackage}/Libraries/Core/InitializeCore.js`,
            undefined
          );
          if (emptyInitializeCore) {
            return emptyInitializeCore;
          }
          const emptySetupEnv = doReplace(`${hostPackage}/src/setup-env.js`, undefined);
          if (emptySetupEnv) {
            return emptySetupEnv;
          }
        }

        const hmrClientPath = `${hostPackage}/Libraries/Utilities/HMRClient.js`;
        if (!context.dev && normalizedPath.endsWith(hmrClientPath)) {
          const bundler = getMetroBundlerWithVirtualModules(getMetroBundler());
          if (!bundler.hasVirtualModule(HMR_CLIENT_PROD_SHIM_ID)) {
            bundler.setVirtualModule(HMR_CLIENT_PROD_SHIM_ID, HMR_CLIENT_PROD_SHIM);
          }
          return { ...result, filePath: HMR_CLIENT_PROD_SHIM_ID };
        }

        const hmrModule = doReplaceStrict(hmrClientPath, 'expo/src/async-require/hmr.ts');
        if (hmrModule) return hmrModule;

        if (useExpoUnstableLogBox) {
          // TODO(@kitten): This can never resolve with isolated dependencies
          const logBoxModule = doReplace(
            `${hostPackage}/Libraries/LogBox/LogBoxInspectorContainer.js`,
            '@expo/log-box/swap-rn-logbox.js'
          );
          if (logBoxModule) return logBoxModule;

          const logBoxParserModule = doReplace(
            `${hostPackage}/Libraries/LogBox/Data/parseLogBoxLog.js`,
            '@expo/log-box/swap-rn-logbox-parser.js'
          );
          if (logBoxParserModule) return logBoxParserModule;
        }
      }

      return result;
    },

    // If at this point, we haven't resolved a module yet, if it's a module specifier for a known dependency
    // of either `expo` or `expo-router`, attempt to resolve it from these origin modules instead
    createFallbackModuleResolver({
      projectRoot: config.projectRoot,
      originModuleNames: ['expo', 'expo-router'],
      getStrictResolver,
    }),
  ]);

  // Ensure we mutate the resolution context to include the custom resolver options for server and web.
  const metroConfigWithCustomContext = withMetroMutatedResolverContext(
    metroConfigWithCustomResolver,
    (
      immutableContext: CustomResolutionContext,
      moduleName: string,
      platform: string | null
    ): CustomResolutionContext => {
      const context = asWritable({
        ...immutableContext,
        preferNativePlatform: platform !== 'web',
      });

      if (isServerEnvironment(context.customResolverOptions?.environment)) {
        // Adjust nodejs source extensions to sort mjs after js, including platform variants.
        if (nodejsSourceExtensions === null) {
          nodejsSourceExtensions = getNodejsExtensions(context.sourceExts);
        }
        context.sourceExts = nodejsSourceExtensions;

        context.unstable_enablePackageExports = true;
        context.unstable_conditionsByPlatform = {};

        const isReactServerComponents =
          context.customResolverOptions?.environment === 'react-server';

        if (isReactServerComponents) {
          // NOTE: Align the behavior across server and client. This is a breaking change so we'll just roll it out with React Server Components.
          // This ensures that react-server and client code both resolve `module` and `main` in the same order.
          if (platform === 'web') {
            // Node.js runtimes should only be importing main at the moment.
            // This is a temporary fix until we can support the package.json exports.
            context.mainFields = ['module', 'main'];
          } else {
            // In Node.js + native, use the standard main fields.
            context.mainFields = ['react-native', 'module', 'main'];
          }
        } else {
          if (platform === 'web') {
            // Node.js runtimes should only be importing main at the moment.
            // This is a temporary fix until we can support the package.json exports.
            context.mainFields = ['main', 'module'];
          } else {
            // In Node.js + native, use the standard main fields.
            context.mainFields = ['react-native', 'main', 'module'];
          }
        }

        // Enable react-server import conditions.
        if (context.customResolverOptions?.environment === 'react-server') {
          context.unstable_conditionNames = ['node', 'react-server', 'workerd'];
        } else {
          context.unstable_conditionNames = ['node'];
        }
      } else {
        // Non-server changes

        if (!skipMetroMainFieldOverride && platform && platform in preferredMainFields) {
          context.mainFields = preferredMainFields[platform]!;
        }
      }

      return context;
    }
  );

  return withMetroErrorReportingResolver(
    withMetroSupervisingTransformWorker(metroConfigWithCustomContext)
  );
}

function doReplaceHelper(
  from: string,
  to: string | undefined,
  {
    throws = false,
    normalizedPath,
    doResolve,
  }: {
    throws?: boolean;
    normalizedPath: string;
    doResolve: StrictResolver;
  }
): SourceFileResolution | { type: 'empty' } | undefined {
  if (!normalizedPath.endsWith(from)) {
    return undefined;
  }

  if (to === undefined) {
    return {
      type: 'empty',
    };
  }

  try {
    const hmrModule = doResolve(to);
    if (hmrModule.type === 'sourceFile') {
      return hmrModule;
    }
  } catch (resolutionError) {
    if (throws) {
      throw new Error(`Failed to replace ${from} with ${to}. Resolution of ${to} failed.`, {
        cause: resolutionError,
      });
    }
  }
  return undefined;
}

/** @returns `true` if the incoming resolution should be swapped. */
export function shouldAliasModule(
  input: {
    platform: string | null;
    result: Resolution;
  },
  alias: { platform: string; output: string }
): boolean {
  return (
    input.platform === alias.platform &&
    input.result?.type === 'sourceFile' &&
    typeof input.result?.filePath === 'string' &&
    normalizeSlashes(input.result.filePath).endsWith(alias.output)
  );
}

/** Add support for `react-native-web` and the Web platform. */
export async function withMetroMultiPlatformAsync(
  projectRoot: string,
  {
    config,
    exp,
    platformBundlers,
    serverRoot,

    isTsconfigPathsEnabled,
    isAutolinkingResolverEnabled,
    isExporting,
    isReactServerComponentsEnabled,

    getMetroBundler,
  }: {
    config: ExpoMetroConfig;
    exp: ExpoConfig;
    isTsconfigPathsEnabled: boolean;
    platformBundlers: PlatformBundlers;
    serverRoot?: string | undefined;

    isAutolinkingResolverEnabled?: boolean;
    isExporting?: boolean;
    isReactServerComponentsEnabled: boolean;
    isNamedRequiresEnabled: boolean;

    getMetroBundler: () => Bundler;
  }
) {
  const watchFolders = (config.watchFolders as string[]) || [];
  asWritable(config).watchFolders = watchFolders;

  // NOTE(@kitten): If the on-demand filesystem is enabled, we can aggressively cut down the `watchFolders`
  // to a minimum, since the files will be read lazily. This almost always speeds up exports
  if (isExporting && !!config.resolver.unstable_onDemandFilesystem) {
    // Preserve additional watchFolders the user added outside of serverRoot explicitly
    // TODO(@kitten): In the future we can instead use the `onDemandFilesystem: 'UNSTABLE_ALLOW_ALL'` mode while issuing a warning
    const internalRoot = serverRoot ?? projectRoot;
    const externalWatchFolders = watchFolders.filter((dir) => !isPathInside(dir, internalRoot));
    watchFolders.length = 0;
    watchFolders.push(projectRoot, ...externalWatchFolders);
  }

  // Change the default metro-runtime to a custom one that supports bundle splitting.
  // NOTE(@kitten): This is now always active and EXPO_USE_METRO_REQUIRE / isNamedRequiresEnabled is disregarded
  const metroDefaults: typeof import('@expo/metro/metro-config/defaults/defaults') = require('@expo/metro/metro-config/defaults/defaults');
  const metroRequirePolyfill = require.resolve('@expo/cli/build/metro-require/require');
  asWritable(metroDefaults).moduleSystem = metroRequirePolyfill;
  watchFolders.push(path.dirname(metroRequirePolyfill));

  // Required for @expo/metro-runtime to format paths in the web LogBox.
  process.env.EXPO_PUBLIC_PROJECT_ROOT = process.env.EXPO_PUBLIC_PROJECT_ROOT ?? projectRoot;

  const configPlatforms = getPlatformsFromConfig(projectRoot, exp);
  let expoConfigPlatforms = Object.entries(platformBundlers)
    .filter(
      ([platform, bundler]) => bundler === 'metro' && configPlatforms.includes(platform as Platform)
    )
    .map(([platform]) => platform);

  if (Array.isArray(config.resolver.platforms)) {
    expoConfigPlatforms = [...new Set(expoConfigPlatforms.concat(config.resolver.platforms))];
  }

  asWritable(config.resolver).platforms = expoConfigPlatforms;

  config = withWebPolyfills(config, { getMetroBundler });

  let autolinkingModuleResolverInput: AutolinkingModuleResolverInput | undefined;
  if (isAutolinkingResolverEnabled) {
    autolinkingModuleResolverInput = await createAutolinkingModuleResolverInput({
      platforms: expoConfigPlatforms,
      projectRoot,
    });
  }

  return withExtendedResolver(config, {
    autolinkingModuleResolverInput,
    isTsconfigPathsEnabled,
    isExporting,
    isReactServerComponentsEnabled,
    getMetroBundler,
  });
}
