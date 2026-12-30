import metroConfigDefaults from '@expo/metro/metro-config/defaults';
import type {
  Dependency as MetroDependency,
  MixedOutput,
  Module,
  ReadOnlyGraph,
  SerializerOptions,
} from '@expo/metro/metro/DeltaBundler/types';
import CountingSet from '@expo/metro/metro/lib/CountingSet';
import * as path from 'path';

import type { Dependency as ExpoTransformDependency } from '../../../transform-worker/collect-dependencies';
import type { JsTransformOptions } from '../../../transform-worker/metro-transform-worker';
import * as expoMetroTransformWorker from '../../../transform-worker/transform-worker';
import type { ChunkingStrategy } from '../../serializerAssets';

export const projectRoot = '/app';

const METRO_CONFIG_DEFAULTS = metroConfigDefaults.getDefaultValues();

type ExpoResolvedDependency = Omit<MetroDependency, 'data'> & {
  data: ExpoTransformDependency;
};

function toDependencyMap(...deps: ExpoResolvedDependency[]): Map<string, MetroDependency> {
  const map = new Map();

  for (const dep of deps) {
    map.set(dep.data.data.key ?? ('absolutePath' in dep ? dep.absolutePath : undefined), dep);
  }

  return map;
}

export async function microBundle({
  fs,
  entry,
  resolve = (from, id) => {
    const fullFs = {
      ...preModulesFs,
      ...fs,
    };
    for (const index of ['index', '']) {
      for (const ext of ['', '.js', '.ts', '.tsx']) {
        let next = path.join(path.dirname(from), id);
        if (index) {
          next = path.join(next, index);
        }
        next += ext;
        if (fullFs[next] != null) {
          return next;
        }
      }
    }

    for (const mid of [
      'expo-mock/async-require',
      'react-server-dom-webpack/server',
      'react-server-dom-webpack/client',
      'expo-router/rsc/internal',
      'react/compiler-runtime',
    ]) {
      if (id === mid && !fullFs[mid]) {
        fullFs[mid] = `
                module.exports = () => 'MOCK'
            `;
        return mid;
      }
    }

    // Handle node_modules subpath imports like 'react/compiler-runtime'
    if (!id.startsWith('.') && !id.startsWith('/')) {
      const nodeModulePath = 'node_modules/' + id + '.js';
      if (fullFs[nodeModulePath] != null) {
        return nodeModulePath;
      }
      const nodeModuleIndexPath = 'node_modules/' + id + '/index.js';
      if (fullFs[nodeModuleIndexPath] != null) {
        return nodeModuleIndexPath;
      }
    }

    throw new Error(
      `Cannot resolve ${id} from ${from}. Available files: ${Object.keys(fullFs).join(', ')}`
    );
  },
  options = {},
  preModulesFs = {},
}: {
  fs: Record<string, string>;
  entry?: string;
  resolve?: (from: string, id: string) => string;
  options?: {
    dev?: boolean;
    lazy?: boolean;
    /** Include weak-only modules to preserve older test fixtures. */
    legacyTraverseWeakDependencies?: boolean;
    platform?: string;
    baseUrl?: string;
    output?: 'static';
    hermes?: boolean;
    sourceMaps?: boolean;
    sourceUrl?: string;
    isServer?: boolean;
    isReactServer?: boolean;
    inlineSourceMaps?: boolean;
    minify?: boolean;
    splitChunks?: boolean;
    chunkingStrategy?: ChunkingStrategy;
    treeshake?: boolean;
    optimize?: boolean;
    inlineRequires?: boolean;
    reactCompiler?: boolean;
    dependencyMapReservedName?: string;
  };
  preModulesFs?: Record<string, string>;
}): Promise<
  [string, readonly Module<MixedOutput>[], ReadOnlyGraph<MixedOutput>, SerializerOptions]
> {
  const fullFs: Record<string, string> = {
    'expo-router/rsc/internal': ``,
    'react-server-dom-webpack/server': ``,
    'react-server-dom-webpack/client': ``,
    'react/compiler-runtime': `
    module.exports.c = function c(size) { return new Array(size); };
`,

    'expo-mock/async-require': `
    module.exports = () => 'MOCK'
`,
    ...preModulesFs,
    ...fs,
  };
  if (!entry) {
    entry = Object.keys(fullFs).find((key) => key.match(/(\.\/)?index\.[tj]sx?/));
    if (!entry) {
      throw new Error(
        'No entrypoint found and cannot infer one from the mock fs: ' +
          Object.keys(fullFs).join(', ')
      );
    }
  }

  const absEntry = path.join(projectRoot, entry);
  const dev = options.dev ?? true;
  const transformOptions: PickPartial<JsTransformOptions, 'inlinePlatform' | 'inlineRequires'> = {
    minify: options.minify ?? false,
    dev,
    type: 'module',
    unstable_transformProfile: options.hermes ? 'hermes-stable' : 'default',
    platform: options.platform ?? 'web',
    inlineRequires: options.inlineRequires ?? false,
    customTransformOptions: {
      __proto__: null,
      bytecode: options.hermes ? '1' : undefined,
      baseUrl: options.baseUrl,
      engine: options.hermes ? 'hermes' : undefined,
      environment: options.isReactServer ? 'react-server' : options.isServer ? 'node' : undefined,
      optimize: options.optimize ?? options.treeshake,
      reactCompiler: options.reactCompiler ? 'true' : undefined,
    },
    // NOTE: This is non-standard but it provides a cleaner output
    experimentalImportSupport: true,
  };

  const modules = new Map<string, Module>();
  const visited = new Set<string>();

  const parsedPreModules = await Promise.all(
    Object.entries(preModulesFs).map(
      async ([id, code]) => await parseModule(id, code, transformOptions)
    )
  );

  async function recurseWith(queue: string[], parent?: Module, onResolve?: (fp: string) => void) {
    while (queue.length) {
      const id = queue.shift()!;
      const absPath = path.join(projectRoot, id);
      // Resolve every edge, even if its target was already visited.
      onResolve?.(absPath);
      if (visited.has(absPath)) {
        const mod = modules.get(absPath);
        if (mod && parent?.path) mod.inverseDependencies.add(parent.path);
        continue;
      }
      visited.add(absPath);
      const code = fullFs[id];
      if (code == null) {
        throw new Error(`File not found: ${id}`);
      }
      const module = await parseModule(id, code, transformOptions, {
        unstable_dependencyMapReservedName: options.dependencyMapReservedName,
      });
      modules.set(absPath, module);

      if (parent?.path) {
        module.inverseDependencies.add(parent.path);
      }

      // @ts-ignore
      for (const dep of module.dependencies.values()) {
        if (dep.data.data.contextParams) {
          throw new Error(`mini-metro runner doesn't support require context (yet)`);
        }

        try {
          const resolved = resolve(id, dep.data.name);
          if (
            (dep.data.data.asyncType === 'weak' && !options.legacyTraverseWeakDependencies) ||
            (options.lazy && dep.data.data.asyncType != null)
          ) {
            // @ts-expect-error
            dep.absolutePath = path.join(projectRoot, resolved);
            continue;
          }
          await recurseWith([resolved], module, (fp) => {
            // @ts-expect-error
            dep.absolutePath = fp;
          });
        } catch (error) {
          if (dep.data.data.isOptional) {
            // Skip optional modules that cannot be found.
            continue;
          }
          throw error;
        }
      }
    }
  }

  function moduleExists(id: string) {
    if (fullFs[id] != null) {
      return id;
    }
    const p = id.replace(/^\/+/, '');
    if (fullFs[p] != null) {
      return p;
    }
    return null;
  }

  const findUpPackageJsonPath = (projectRoot: string, dir: string): string | null => {
    if (dir === path.sep || dir.length < projectRoot.length) {
      return null;
    }
    const packageJsonPath = path.relative(projectRoot, path.join(dir, 'package.json'));
    const exists = moduleExists(packageJsonPath);
    if (exists != null) {
      return exists;
    }
    return findUpPackageJsonPath(projectRoot, path.dirname(dir));
  };
  await recurseWith([entry]);

  return [
    // entryPoint: string,
    absEntry,
    // preModules: readonly Module<MixedOutput>[],
    parsedPreModules,
    // graph: ReadOnlyGraph<MixedOutput>,
    {
      dependencies: modules,
      entryPoints: new Set([absEntry]),
      transformOptions,
    },
    // options: SerializerOptions<MixedOutput>
    {
      // @ts-ignore
      serializerOptions:
        options.output ||
        options.hermes ||
        options.sourceMaps ||
        options.splitChunks ||
        options.treeshake
          ? {
              usedExports: options.treeshake,
              output: options.output,
              includeSourceMaps: options.sourceMaps,
              splitChunks: options.splitChunks,
              chunkingStrategy: options.chunkingStrategy,
              // NOTE(cedric): exporting mode should always be provided explicitly, but we can't easily do that in the tests
              exporting: !dev,
            }
          : undefined,

      inlineSourceMap: options.inlineSourceMaps,
      sourceMapUrl: options.sourceMaps
        ? 'https://localhost:8081/indedx.bundle?dev=false'
        : undefined,
      asyncRequireModulePath: 'expo-mock/async-require',

      sourceUrl: options.sourceUrl,
      createModuleId(filePath: string) {
        return filePath as unknown as number;
      },
      dev,
      getRunModuleStatement(moduleId: number | string) {
        return `__r(${JSON.stringify(moduleId)});`;
      },
      includeAsyncPaths: options.lazy ?? dev,
      shouldAddToIgnoreList(_module: Module) {
        return false;
      },
      modulesOnly: false,
      processModuleFilter(_module: Module) {
        return true;
      },
      projectRoot,
      runBeforeMainModule: [],
      runModule: true,
      serverRoot: projectRoot,

      // For testing only since we do extra FS work in the serializer
      _test_getPackageJson(dir: string) {
        const packageJsonPath = findUpPackageJsonPath(projectRoot, dir);
        if (packageJsonPath) {
          return [JSON.parse(fullFs[packageJsonPath]!), packageJsonPath];
        }
        return [null, null];
      },
    },
  ];
}

type PickPartial<T, K extends keyof T> = Partial<Pick<T, K>> & Omit<T, K>;

// A small version of the Metro transformer to easily create dependency mocks from a string of code.
export async function parseModule(
  relativeFilePath: string,
  code: string,
  transformOptions: PickPartial<JsTransformOptions, 'inlinePlatform' | 'inlineRequires'>,
  transformConfig: any = {}
): Promise<Module<{ type: string; data: { lineCount: number; code: string } }>> {
  const absoluteFilePath = path.join(projectRoot, relativeFilePath);
  const codeBuffer = Buffer.from(code);

  const { output, dependencies } = await expoMetroTransformWorker.transform(
    // TODO: Maybe just pull from expo/metro-config to ensure correctness over time.
    {
      ...METRO_CONFIG_DEFAULTS.transformer,
      asyncRequireModulePath: 'expo-mock/async-require',
      unstable_allowRequireContext: true,
      allowOptionalDependencies: true,
      assetPlugins: [],
      babelTransformerPath: '@expo/metro-config/build/babel-transformer',
      ...transformConfig,
    },
    projectRoot,
    absoluteFilePath,
    codeBuffer,
    {
      inlineRequires: false,
      ...transformOptions,
      inlinePlatform: true,
    }
  );

  return {
    getSource() {
      return codeBuffer;
    },
    path: absoluteFilePath,
    dependencies: toDependencyMap(
      ...dependencies.map((dep) => ({
        absolutePath: mockAbsolutePath(dep.name),
        data: dep,
      }))
    ),
    inverseDependencies: new CountingSet(),
    output,
  };
}

function mockAbsolutePath(name: string, fp: string = name) {
  if (name.match(/^(\.|\/)/)) {
    return path.join(projectRoot, name.replace(/\.[tj]sx?/, '')) + '.js';
  }
  return path.join(projectRoot, 'node_modules', name, 'index.js');
}
