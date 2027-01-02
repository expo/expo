import { events } from '2g';
import { type ExpoConfig, getConfig, getPlatformsFromConfig } from '@expo/config';
import { getMetroServerRoot } from '@expo/config/paths';
import type { createStableModuleIdFactory, ExpoCustomTransformOptions } from '@expo/metro-config';
import { loadUserConfig } from '@expo/metro-config';
import type { Reporter } from '@expo/metro/metro';
import getMaxWorkers from '@expo/metro/metro-config/defaults/getMaxWorkers';
import type Bundler from '@expo/metro/metro/Bundler';
import type { ReadOnlyGraph } from '@expo/metro/metro/DeltaBundler';
import type { TransformOptions } from '@expo/metro/metro/DeltaBundler/Worker';
import type { Client as MetroHmrClient } from '@expo/metro/metro/HmrServer';
import type MetroHmrServer from '@expo/metro/metro/HmrServer';
import RevisionNotFoundError from '@expo/metro/metro/IncrementalBundler/RevisionNotFoundError';
import type MetroServer from '@expo/metro/metro/Server';
import formatBundlingError from '@expo/metro/metro/lib/formatBundlingError';
import { isOutOfTreePlatform } from '@expo/platforms';
import chalk from 'chalk';
import type http from 'http';
import path from 'path';

import { Log } from '../../../log';
import { env } from '../../../utils/env';
import { CommandError } from '../../../utils/errors';
import { shouldReduceLogs } from '../../../utils/interactive';
import { createWebSocketOriginValidator } from '../devServerOrigins';
import type DevToolsPluginManager from '../devtools/DevToolsPluginManager';
import { DevToolsPluginEndpoint } from '../devtools/DevToolsPluginManager';
import { createDevToolsPluginUpgradeHandler } from '../devtools/DevToolsPluginUpgradeHandler';
import { createCorsMiddleware } from '../middleware/CorsMiddleware';
import { getPlatformBundlers } from '../platformBundlers';
import { createDevToolsPluginWebsocketEndpoint } from './DevToolsPluginWebsocketEndpoint';
import type { ExpoMetroConfig } from './ExpoMetroConfig';
import { LiveLineTerminal } from './LiveLineTerminal';
import type { MetroBundlerDevServer } from './MetroBundlerDevServer';
import { MetroTerminalReporter } from './MetroTerminalReporter';
import { replaceMetroFileMap } from './createFileMap-fork';
import { attachAtlasAsync } from './debugging/attachAtlas';
import { createDebugMiddleware } from './debugging/createDebugMiddleware';
import { createMetroMiddleware } from './dev-server/createMetroMiddleware';
import {
  runServer,
  type ServerAddressInfo,
  type SecureServerOptions,
  type WebsocketUpgradeHandler,
} from './runServer-fork';
import { serializeMetroGraphUpdates } from './serializeMetroGraphUpdates';
import {
  patchGetDeltaForCacheVary,
  patchTransformFileForCacheVary,
  withMetroCacheVary,
} from './withMetroCacheVary';
import { withMetroMultiPlatformAsync } from './withMetroMultiPlatform';

declare module '2g' {
  interface EventRegistry {
    'metro:config': {
      serverRoot: string;
      projectRoot: string;
      exporting: boolean;
      flags: {
        autolinkingModuleResolution: boolean;
        serverActions: boolean;
        serverComponents: boolean;
        reactCompiler: boolean;
        optimizeGraph?: boolean;
        treeshaking?: boolean;
        logbox?: boolean;
      };
    };
    'metro:instantiate': {
      atlas: boolean;
      workers: number | null;
      host: string | null;
      port: number | null;
    };
    'metro:prewarm': { workers: number };
  }
}

export const event = events('metro');

// NOTE(@kitten): We pass a custom createStableModuleIdFactory function into the Metro module ID factory sometimes
interface MetroServerWithModuleIdMod extends MetroServer {
  _createModuleId: ReturnType<typeof createStableModuleIdFactory> & ((path: string) => number);
}
interface MetroHmrServerWithModuleIdMod extends MetroHmrServer<MetroHmrClient> {
  _createModuleId: ReturnType<typeof createStableModuleIdFactory> & ((path: string) => number);
}
type MetroHmrClientGroups = MetroHmrServer<MetroHmrClient>['_clientGroups'];
type MetroHmrClientGroup = Parameters<MetroHmrServer<MetroHmrClient>['_prepareMessage']>[0];

// From expo/dev-server but with ability to use custom logger.
type MessageSocket = {
  broadcast: (method: string, params?: Record<string, any> | undefined) => void;
};

// TODO(@kitten): We assign this here to run server-side code bundled by metro
// It's not isolated into a worker thread yet
// Check `metro-require/require.ts` for how this setting is used
declare namespace globalThis {
  let __requireCycleIgnorePatterns: readonly RegExp[] | undefined;
}

function asWritable<T>(input: T): { -readonly [K in keyof T]: T[K] } {
  return input;
}

/**
 * Extends Metro's Terminal to intercept all console methods so they don't
 * corrupt the progress bar status lines.
 *
 * console.log/info are routed through terminal.log() (stdout, managed).
 * console.warn/error are routed through logStderr() which clears the
 * status from stdout before writing to stderr, then restores it.
 * Without this, unmanaged stderr writes shift the cursor and cause
 * progress bars to get stuck as permanent output.
 */
export class LogRespectingTerminal extends LiveLineTerminal {
  #stderrQueue: string[] = [];
  #drainingStderr = false;
  #writeStderr = (text: string) => process.stderr.write(text);

  constructor(stream: import('node:net').Socket | import('node:stream').Writable) {
    super(stream);

    const sendLog = (...msg: any[]) => {
      if (!msg.length) {
        this.log('');
      } else {
        const [format, ...args] = msg;
        this.log(format, ...args);
      }
    };

    const sendStderr = (level: 'warn' | 'error', ...msg: any[]) => {
      if (!msg.length) {
        this.logStderr('');
      } else {
        event('server_log', {
          level,
          data: msg.map((value) => (value instanceof Error ? event.error(value) : value)),
        });
        const [format, ...args] = msg;
        this.logStderr(require('util').format(format, ...args));
      }
    };

    console.log = sendLog;
    console.info = sendLog;
    console.warn = (...msg) => sendStderr('warn', ...msg);
    console.error = (...msg) => sendStderr('error', ...msg);

    if ((process.stdout as any).isTTY) {
      this.#routeStderrLines();
    }

    // NOTE(@kitten): We flush the stderr queue immediately when we're about to exit
    process.on('exit', () => {
      if (!this.#drainingStderr && this.#stderrQueue.length) {
        this.#drainingStderr = true;
        this.status('');
        const lines = this.#stderrQueue.splice(0);
        this.#writeStderr(lines.join('\n') + '\n');
      }
    });
  }

  // `2g` writes `LOG_DEBUG` events straight to stderr, which moves the cursor under a status.
  #routeStderrLines(): void {
    const write = process.stderr.write;
    this.#writeStderr = (text) => Reflect.apply(write, process.stderr, [text]);
    process.stderr.write = ((chunk: unknown, ...rest: unknown[]) => {
      if (typeof chunk !== 'string' || !chunk.endsWith('\n')) {
        return Reflect.apply(write, process.stderr, [chunk, ...rest]);
      }
      this.logStderr(chunk.slice(0, -1));
      const callback = rest.find((arg) => typeof arg === 'function') as (() => void) | undefined;
      callback?.();
      return true;
    }) as typeof process.stderr.write;
  }

  /** Write to stderr without corrupting Terminal's cursor tracking. */
  logStderr(line: string): void {
    this.commitLiveLine();
    if (!(process.stdout as any).isTTY) {
      this.#writeStderr(line + '\n');
      return;
    }
    this.#stderrQueue.push(line);
    this.#drainStderr();
  }

  async #drainStderr(): Promise<void> {
    if (this.#drainingStderr) return;
    this.#drainingStderr = true;

    while (this.#stderrQueue.length > 0) {
      // Clear status, flush to ensure it's removed from screen
      const prev = this.status('');
      do {
        this.commitLiveLine();
        await this.flush();
      } while (this.hasLiveLine);

      // Write to stderr while status is cleared
      const lines = this.#stderrQueue.splice(0);
      this.#writeStderr(lines.join('\n') + '\n');

      // Restore status
      this.status(prev);
    }

    this.#drainingStderr = false;
  }
}

// Share one instance of Terminal for all instances of Metro.
const terminal = new LogRespectingTerminal(process.stdout);

interface LoadMetroConfigOptions {
  maxWorkers?: number;
  port?: number;
  reporter?: Reporter;
  resetCache?: boolean;
}

export async function loadMetroConfigAsync(
  projectRoot: string,
  options: LoadMetroConfigOptions,
  {
    exp,
    isExporting,
    getMetroBundler,
  }: { exp: ExpoConfig; isExporting: boolean; getMetroBundler: () => Bundler }
) {
  let reportEvent: ((event: any) => void) | undefined;

  // We're resolving a monorepo root, higher up than the `projectRoot`. If this
  // folder is different (presumably a parent) we're in a monorepo
  const serverRoot = getMetroServerRoot(projectRoot);
  const isWorkspace = serverRoot !== projectRoot;

  // Out-of-tree platforms (tvos/macos) rely on the autolinking module resolver to remap the
  // react-native package to their support package, and require autolinking module resolution
  const targetsOutOfTreePlatform = getPlatformsFromConfig(projectRoot, exp).some((platform) =>
    isOutOfTreePlatform(platform)
  );

  // Autolinking Module Resolution is enabled by default in a monorepo or for out-of-tree platforms.
  const autolinkingModuleResolutionEnabled =
    exp.experiments?.autolinkingModuleResolution ?? (isWorkspace || targetsOutOfTreePlatform);

  const serverActionsEnabled =
    exp.experiments?.reactServerFunctions ?? env.EXPO_UNSTABLE_SERVER_FUNCTIONS;
  const serverComponentsEnabled = !!exp.experiments?.reactServerComponentRoutes;
  if (serverActionsEnabled) {
    process.env.EXPO_UNSTABLE_SERVER_FUNCTIONS = '1';
  }

  // NOTE: Enable all the experimental Metro flags when RSC is enabled.
  if (serverComponentsEnabled || serverActionsEnabled) {
    process.env.EXPO_USE_METRO_REQUIRE = '1';
  }

  if (exp.experiments?.reactCanary) {
    Log.warn(`React 19 is enabled by default. Remove unused experiments.reactCanary flag.`);
  }

  const terminalReporter = new MetroTerminalReporter(serverRoot, terminal, isExporting);

  let config: ExpoMetroConfig = await loadUserConfig({
    projectRoot,
    serverRoot,
    // NOTE: Allow external tools to override the metro config. This is considered internal and unstable
    overrideConfigPath: env.EXPO_OVERRIDE_METRO_CONFIG ?? undefined,
  });

  config = {
    ...config,
    // See: `overrideConfigWithArguments` https://github.com/facebook/metro/blob/5059e26/packages/metro-config/src/loadConfig.js#L274-L339
    // Compare to `LoadOptions` type (disregard `reporter` as we don't expose this)
    resetCache: !!options.resetCache,
    maxWorkers: options.maxWorkers ?? config.maxWorkers,
    resolver: {
      ...config.resolver,
      // Expo CLI uses the Node crawler and watcher unless Watchman is explicitly enabled
      useWatchman: config.resolver.useWatchman ?? false,
    },
    server: {
      ...config.server,
      port: options.port ?? config.server.port,
    },
    // Force-override the reporter
    reporter: {
      update(event) {
        terminalReporter.update(event);
        if (reportEvent) {
          reportEvent(event);
        }
      },
    },
  };

  // TODO(@kitten): Add type once we stabilise this
  const enableNativeTransformWorker: boolean = !!(exp.experiments as any)
    ?.noxcturnalTransformWorker;
  asWritable(config.transformer as any).unstable_noxcturnalTransformWorker =
    enableNativeTransformWorker;

  // On-Demand Filesystem is enabled by default
  // TODO(@kitten): Add to config-types JSON schema
  const onDemandFilesystem = exp.experiments?.onDemandFilesystem ?? true;
  asWritable(config.resolver).unstable_onDemandFilesystem = onDemandFilesystem;

  globalThis.__requireCycleIgnorePatterns = config.resolver?.requireCycleIgnorePatterns;

  if (isExporting) {
    // This token will be used in the asset plugin to ensure the path is correct for writing locally.
    asWritable(config.transformer).publicPath = `/assets?export_path=${
      (exp.experiments?.baseUrl ?? '') + '/assets'
    }`;
  } else {
    asWritable(config.transformer).publicPath = '/assets/?unstable_path=.';
  }

  const platformBundlers = getPlatformBundlers(projectRoot, exp);
  const reduceLogs = shouldReduceLogs();

  const reactCompilerEnabled = !!exp.experiments?.reactCompiler;
  if (!reduceLogs && reactCompilerEnabled) {
    Log.log(chalk.gray`React Compiler enabled`);
  }

  if (!reduceLogs && autolinkingModuleResolutionEnabled) {
    Log.log(chalk.gray`Expo Autolinking module resolution enabled`);
  }

  if (env.EXPO_UNSTABLE_TREE_SHAKING && !env.EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH) {
    throw new CommandError(
      'EXPO_UNSTABLE_TREE_SHAKING requires EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH to be enabled.'
    );
  }

  if (!reduceLogs && env.EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH) {
    Log.warn(`Experimental bundle optimization is enabled.`);
  }
  if (!reduceLogs && env.EXPO_UNSTABLE_TREE_SHAKING) {
    Log.warn(`Experimental tree shaking is enabled.`);
  }
  if (!reduceLogs && env.EXPO_UNSTABLE_LOG_BOX) {
    Log.warn(`Experimental Expo LogBox is enabled.`);
  }
  const workletsBundleModeEnabled = config.serializer?.polyfillModuleNames?.some((modulePath) =>
    modulePath.includes('react-native-worklets')
  );
  if (!reduceLogs && workletsBundleModeEnabled) {
    Log.warn(
      `Experimental react-native-worklets Bundle Mode is enabled.\nBundle mode is currently unstable, not recommended for production use, and may cause unexpected behavior.`
    );
  }

  if (!reduceLogs && serverActionsEnabled) {
    Log.warn(
      `Experimental React Server Functions are enabled. Route rendering mode: ${exp.experiments?.reactServerComponentRoutes ? 'server' : 'client'}`
    );
  }

  config = await withMetroMultiPlatformAsync(projectRoot, {
    config,
    exp,
    platformBundlers,
    serverRoot,
    isTsconfigPathsEnabled: exp.experiments?.tsconfigPaths ?? true,
    isAutolinkingResolverEnabled: autolinkingModuleResolutionEnabled,
    isExporting,
    isNamedRequiresEnabled: env.EXPO_USE_METRO_REQUIRE,
    isReactServerComponentsEnabled: serverComponentsEnabled,
    getMetroBundler,
  });

  // Post-resolution: `loadUserConfig` has already resolved function-form `cacheStores` to an array.
  config = withMetroCacheVary(config);

  event('config', {
    serverRoot: event.path(serverRoot),
    projectRoot: event.path(projectRoot),
    exporting: isExporting,
    flags: {
      autolinkingModuleResolution: autolinkingModuleResolutionEnabled,
      serverActions: serverActionsEnabled,
      serverComponents: serverComponentsEnabled,
      reactCompiler: reactCompilerEnabled,
      optimizeGraph: env.EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH,
      treeshaking: env.EXPO_UNSTABLE_TREE_SHAKING,
      logbox: env.EXPO_UNSTABLE_LOG_BOX,
    },
  });

  return {
    config,
    setEventReporter: (logger: (event: any) => void) => (reportEvent = logger),
    reporter: terminalReporter,
  };
}

interface InstantiateMetroConfigOptions extends LoadMetroConfigOptions {
  host?: string;
}

/** The most generic possible setup for Metro bundler. */
export async function instantiateMetroAsync(
  metroBundler: MetroBundlerDevServer,
  options: InstantiateMetroConfigOptions,
  {
    isExporting,
    exp = getConfig(metroBundler.projectRoot, {
      skipSDKVersionRequirement: true,
    }).exp,
    devToolsPluginManager,
  }: {
    isExporting: boolean;
    exp?: ExpoConfig;
    devToolsPluginManager: DevToolsPluginManager;
  }
): Promise<{
  metro: MetroServer;
  hmrServer: MetroHmrServer<MetroHmrClient> | null;
  server: http.Server;
  address: ServerAddressInfo | null;
  middleware: any;
  messageSocket: MessageSocket;
  reporter: MetroTerminalReporter;
}> {
  const projectRoot = metroBundler.projectRoot;
  const getMetroBundler = () => metro.getBundler().getBundler();

  const doneInstantiate = event.span();

  const {
    config: metroConfig,
    setEventReporter,
    reporter,
  } = await loadMetroConfigAsync(projectRoot, options, {
    exp,
    isExporting,
    getMetroBundler,
  });

  // Get local URL to Metro bundler server (typically configured as 127.0.0.1:8081)
  const serverBaseUrl = metroBundler
    .getUrlCreator()
    .constructUrl({ scheme: 'http', hostType: 'localhost' });
  const isAllowedOrigin = isExporting ? () => false : createWebSocketOriginValidator(exp);

  // Create the core middleware stack for Metro, including websocket listeners
  const { middleware, messagesSocket, eventsSocket, websocketEndpoints } = createMetroMiddleware(
    metroConfig,
    { getMetroBundler, isAllowedOrigin, serverBaseUrl }
  );

  let websocketUpgradeHandler: WebsocketUpgradeHandler | undefined;
  let closeDebugMiddleware: (() => void) | undefined;
  let expectReloads: (() => void) | undefined;

  if (!isExporting) {
    // Metro runs `server.unstable_priorityMiddleware` before `enhanceMiddleware`,
    // so the CORS check must come first in it to cover all middleware.
    asWritable(metroConfig.server).unstable_priorityMiddleware = [
      createCorsMiddleware(exp),
      ...metroConfig.server.unstable_priorityMiddleware,
    ];

    // Enable debug middleware for CDP-related debugging
    const {
      debugMiddleware,
      debugWebsocketEndpoints,
      close: closeDebug,
      expectReloads: expectDebugReloads,
    } = createDebugMiddleware({
      serverBaseUrl,
      reporter,
    });
    closeDebugMiddleware = closeDebug;
    expectReloads = expectDebugReloads;
    Object.assign(websocketEndpoints, debugWebsocketEndpoints);
    middleware.use(debugMiddleware);

    // TODO(cedric): `enhanceMiddleware` is deprecated, but is currently used to unify the middleware stacks
    // See: https://github.com/facebook/metro/commit/22e85fde85ec454792a1b70eba4253747a2587a9
    // See: https://github.com/facebook/metro/commit/d0d554381f119bb80ab09dbd6a1d310b54737e52
    const customEnhanceMiddleware = metroConfig.server.enhanceMiddleware;
    asWritable(metroConfig.server).enhanceMiddleware = (
      metroMiddleware: any,
      server: MetroServer
    ) => {
      if (customEnhanceMiddleware) {
        metroMiddleware = customEnhanceMiddleware(metroMiddleware, server);
      }
      return middleware.use(metroMiddleware);
    };

    const devtoolsWebsocketEndpoints = createDevToolsPluginWebsocketEndpoint({ isAllowedOrigin });
    Object.assign(websocketEndpoints, devtoolsWebsocketEndpoints);

    const pluginUpgradeHandler = createDevToolsPluginUpgradeHandler(devToolsPluginManager, {
      isAllowedOrigin,
    });
    websocketUpgradeHandler = pluginUpgradeHandler.upgradeHandler;
    Object.assign(websocketEndpoints, pluginUpgradeHandler.dummyUpgradeEndpoint);

    // Register WebSocket endpoints contributed by DevTools plugins. A plugin's `serverEntryPoint`
    // exports a `webSocketHandlers` map (route -> connection handler); each becomes a `ws` server
    // mounted at `/_expo/plugins/<name>/<route>`, reusing Metro's exact-path upgrade dispatch (and
    // its shutdown cleanup). Endpoints must be known before the server starts, so unlike the
    // fetch-based request handler, plugin server modules are loaded eagerly here.
    for (const plugin of await devToolsPluginManager.queryPluginsAsync()) {
      try {
        for (const [route, server] of Object.entries(
          await plugin.getWebSocketServersAsync(isAllowedOrigin)
        )) {
          Object.assign(websocketEndpoints, {
            [`${DevToolsPluginEndpoint}/${plugin.packageName}${route}`]: server,
          });
        }
      } catch (error: any) {
        Log.warn(
          `Skipping WebSocket endpoints for DevTools plugin "${plugin.packageName}": ${error.message ?? error}`
        );
      }
    }
  }

  // Attach Expo Atlas if enabled
  await attachAtlasAsync({
    isExporting,
    exp,
    projectRoot,
    middleware,
    metroConfig,
    // NOTE(cedric): reset the Atlas file once, and reuse it for static exports
    resetAtlasFile: isExporting,
  });

  // Support HTTPS based on the metro's tls server config
  // TODO(@kitten): Remove cast once `@expo/metro` is updated to a Metro version that supports the tls config
  const tls = (metroConfig.server as typeof metroConfig.server & { tls?: SecureServerOptions })
    ?.tls;
  const secureServerOptions = tls
    ? {
        key: tls.key,
        cert: tls.cert,
        ca: tls.ca,
        requestCert: tls.requestCert,
      }
    : undefined;

  const watch = !isExporting && isWatchEnabled();

  const { address, server, hmrServer, metro } = await replaceMetroFileMap(() => {
    return runServer(
      metroBundler,
      metroConfig,
      {
        host: options.host,
        websocketEndpoints,
        websocketUpgradeHandler,
        watch,
        secureServerOptions,
      },
      {
        mockServer: isExporting,
      }
    );
  });

  if (closeDebugMiddleware) {
    server.once('close', closeDebugMiddleware);
  }

  doneInstantiate('instantiate', {
    atlas: env.EXPO_ATLAS,
    workers: metroConfig.maxWorkers ?? null,
    host: address?.address ?? null,
    port: address?.port ?? null,
  });

  // Patch transform file to remove inconvenient customTransformOptions which are only used in single well-known files.
  const originalTransformFile = metro
    .getBundler()
    .getBundler()
    .transformFile.bind(metro.getBundler().getBundler());

  metro.getBundler().getBundler().transformFile = async function (
    filePath: string,
    transformOptions: TransformOptions,
    fileBuffer?: Buffer
  ) {
    return originalTransformFile(
      filePath,
      pruneCustomTransformOptions(
        projectRoot,
        filePath,
        // Clone the options so we don't mutate the original.
        {
          ...transformOptions,
          customTransformOptions: {
            __proto__: null,
            ...transformOptions.customTransformOptions,
          },
        }
      ),
      fileBuffer
    );
  };

  // Make ambient-value (cache-vary) staleness visible to the graph and delta layers.
  patchTransformFileForCacheVary(metro.getBundler().getBundler());
  patchGetDeltaForCacheVary();
  serializeMetroGraphUpdates(metro.getBundler());

  // Warm the transform worker pool during the idle window before the first bundle request
  if (!isExporting) {
    prewarmTransformPool(metro.getBundler().getBundler(), metroConfig.maxWorkers);
  }

  setEventReporter(eventsSocket.reportMetroEvent);

  // This function ensures that modules in source maps are sorted in the same
  // order as in a plain JS bundle.
  metro._getSortedModules = function (this: MetroServerWithModuleIdMod, graph: ReadOnlyGraph) {
    const modules = [...graph.dependencies.values()];

    const ctx = {
      // TODO(@kitten): Increase type-safety here
      platform: graph.transformOptions.platform!,
      environment: (
        graph.transformOptions.customTransformOptions as ExpoCustomTransformOptions | undefined
      )?.environment,
    };
    // Assign IDs to modules in a consistent order
    for (const module of modules) {
      this._createModuleId(module.path, ctx);
    }
    // Sort by IDs
    return modules.sort(
      (a, b) => this._createModuleId(a.path, ctx) - this._createModuleId(b.path, ctx)
    );
  };

  if (hmrServer) {
    let hmrJSBundle:
      | typeof import('@expo/metro-config/build/serializer/fork/hmrJSBundle').default
      | typeof import('@expo/metro/metro/DeltaBundler/Serializers/hmrJSBundle').default;

    try {
      hmrJSBundle = require('@expo/metro-config/build/serializer/fork/hmrJSBundle').default;
    } catch {
      // TODO: Add fallback for monorepo tests up until the fork is merged.
      Log.warn('Failed to load HMR serializer from @expo/metro-config, using fallback version.');
      hmrJSBundle = require('@expo/metro/metro/DeltaBundler/Serializers/hmrJSBundle');
    }

    // Patch HMR Server to send more info to the `_createModuleId` function for deterministic module IDs and add support for serializing HMR updates the same as all other bundles.
    hmrServer._prepareMessage = async function (
      this: MetroHmrServerWithModuleIdMod,
      group,
      options,
      changeEvent
    ) {
      // Fork of https://github.com/facebook/metro/blob/3b3e0aaf725cfa6907bf2c8b5fbc0da352d29efe/packages/metro/src/HmrServer.js#L327-L393
      // with patch for `_createModuleId`.
      const logger = !options.isInitialUpdate ? changeEvent?.logger : null;
      try {
        const revPromise = this._bundler.getRevision(group.revisionId);
        if (!revPromise) {
          return {
            type: 'error',
            body: formatBundlingError(new RevisionNotFoundError(group.revisionId)),
          };
        }
        logger?.point('updateGraph_start');
        const { revision, delta } = await this._bundler.updateGraph(await revPromise, false);
        logger?.point('updateGraph_end');
        moveHmrClientGroupToRevision(this._clientGroups, group, revision.id);
        logger?.point('serialize_start');
        // NOTE(EvanBacon): This is the patch
        const moduleIdContext = {
          // TODO(@kitten): Increase type-safety here
          platform: revision.graph.transformOptions.platform!,
          environment: (
            revision.graph.transformOptions.customTransformOptions as ExpoCustomTransformOptions
          )?.environment,
        };
        const hmrUpdate = hmrJSBundle(delta, revision.graph, {
          clientUrl: group.clientUrl,
          // NOTE(EvanBacon): This is also the patch
          createModuleId: (moduleId: string) => {
            return this._createModuleId(moduleId, moduleIdContext);
          },
          includeAsyncPaths: group.graphOptions.lazy,
          projectRoot: this._config.projectRoot,
          serverRoot: this._config.server.unstable_serverRoot ?? this._config.projectRoot,
        });
        logger?.point('serialize_end');
        return {
          type: 'update',
          body: {
            revisionId: revision.id,
            isInitialUpdate: options.isInitialUpdate,
            ...hmrUpdate,
          },
        };
      } catch (error: any) {
        const formattedError = formatBundlingError(error);
        this._config.reporter.update({
          type: 'bundling_error',
          error,
        });
        return {
          type: 'error',
          body: { ...formattedError, revisionId: group.revisionId },
        };
      }
    };
  }

  return {
    metro,
    hmrServer,
    server,
    middleware,
    messageSocket: {
      ...messagesSocket,
      broadcast(...message: Parameters<typeof messagesSocket.broadcast>) {
        if (message[0] === 'reload' && messagesSocket.getClientCount() > 0) {
          expectReloads?.();
        }
        return messagesSocket.broadcast(...message);
      },
    },
    address,
    reporter,
  };
}

/**
 * Moves an HMR client group to the revision its update produced. A group whose last client
 * disconnected during the update has already been removed and stopped listening, so it isn't added back.
 */
export function moveHmrClientGroupToRevision(
  clientGroups: MetroHmrClientGroups,
  group: MetroHmrClientGroup,
  revisionId: MetroHmrClientGroup['revisionId']
): void {
  const previousRevisionId = group.revisionId;
  group.revisionId = revisionId;
  for (const client of group.clients) {
    client.revisionIds = client.revisionIds.filter(
      (clientRevisionId) => clientRevisionId !== previousRevisionId
    );
    client.revisionIds.push(revisionId);
  }
  if (clientGroups.get(previousRevisionId) === group) {
    clientGroups.delete(previousRevisionId);
    clientGroups.set(revisionId, group);
  }
}

export async function prewarmTransformPool(
  bundler: Bundler,
  maxWorkers: number | undefined
): Promise<void> {
  const workers = getMaxWorkers(maxWorkers);
  if (workers <= 1) {
    return;
  }

  const warmOptions: TransformOptions = {
    customTransformOptions: {
      prewarm: '1',
      bytecode: '1',
      engine: 'hermes',
    },
    dev: true,
    experimentalImportSupport: true,
    inlinePlatform: true,
    inlineRequires: false,
    minify: false,
    platform: 'ios',
    type: 'module',
    unstable_transformProfile: 'hermes-stable',
  };

  const done = event.span();
  const defaultSource = Buffer.from('export const a = 1; export function b(x) { return x + a; }');
  await Promise.allSettled(
    Array.from({ length: workers }, (_, i) =>
      // Defer each invocation so synchronous transform errors are settled as well. Prewarming is
      // opportunistic and must never prevent the dev server from starting.
      Promise.resolve().then(() =>
        bundler.transformFile(`/__prewarm__/${i}.js`, warmOptions, defaultSource)
      )
    )
  );
  done('prewarm', { workers });
}

// TODO: Fork the entire transform function so we can simply regex the file contents for keywords instead.
function pruneCustomTransformOptions(
  projectRoot: string,
  filePath: string,
  transformOptions: TransformOptions
): TransformOptions {
  // Normalize the filepath for cross platform checking.
  filePath = filePath.split(path.sep).join('/');

  if (
    transformOptions.customTransformOptions?.dom &&
    // The only generated file that needs the dom root is `expo/dom/entry.js`
    !filePath.match(/expo\/dom\/entry\.js$/)
  ) {
    // Clear the dom root option if we aren't transforming the magic entry file, this ensures
    // that cached artifacts from other DOM component bundles can be reused.
    transformOptions.customTransformOptions.dom = 'true';
  }

  const routerRoot = transformOptions.customTransformOptions?.routerRoot;
  if (typeof routerRoot === 'string') {
    const isRouterEntry = /\/expo-router\/_ctx/.test(filePath);
    // The router root is used all over expo-router (`process.env.EXPO_ROUTER_ABS_APP_ROOT`, `process.env.EXPO_ROUTER_APP_ROOT`) so we'll just ignore the entire package.
    const isRouterModule = /\/expo-router\/(?:build|src)\//.test(filePath);
    // Any page/router inside the expo-router app folder may access the `routerRoot` option to determine whether it's in the app folder
    const resolvedRouterRoot = path.resolve(projectRoot, routerRoot).split(path.sep).join('/');
    const isRouterRoute = path.isAbsolute(filePath) && filePath.startsWith(resolvedRouterRoot);

    // In any other file than the above, we enforce that we mustn't use `routerRoot`, and set it to an arbitrary value here (the default)
    // to ensure that the cache never invalidates when this value is changed
    if (!isRouterEntry && !isRouterModule && !isRouterRoute) {
      transformOptions.customTransformOptions!.routerRoot = 'app';
    }
  }

  if (
    transformOptions.customTransformOptions?.asyncRoutes &&
    // The async routes settings are also used in `expo-router/_ctx.ios.js` (and other platform variants) via `process.env.EXPO_ROUTER_IMPORT_MODE`
    !(filePath.match(/\/expo-router\/_ctx/) || filePath.match(/\/expo-router\/(?:build|src)\//))
  ) {
    delete transformOptions.customTransformOptions.asyncRoutes;
  }

  if (
    transformOptions.customTransformOptions?.clientBoundaries &&
    // The client boundaries are only used in `expo/virtual/rsc.js` for production RSC exports.
    !filePath.match(/\/expo\/virtual\/rsc\.js$/)
  ) {
    delete transformOptions.customTransformOptions.clientBoundaries;
  }

  return transformOptions;
}

/**
 * Simplify and communicate if Metro is running without watching file updates.
 * Exposed for testing.
 */
export function isWatchEnabled() {
  if (env.CI) {
    Log.log(
      chalk`Metro is running in CI mode, reloads are disabled. Remove {bold CI=true} to enable watch mode.`
    );
  }

  return !env.CI;
}
