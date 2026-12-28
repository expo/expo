import type { Module } from '@expo/metro/metro/DeltaBundler/types';

export type ChunkingStrategy = 'granular' | 'legacy';
export type AsyncModulePath = string | readonly string[];
export type AsyncModulePaths = Record<string, AsyncModulePath>;

export type SerialAsset = {
  // 'styles.css'
  originFilename: string;
  // '_expo/static/css/bc6aa0a69dcebf8e8cac1faa76705756.css'
  filename: string;
  // '\ndiv {\n    background: cyan;\n}\n\n'
  source: string;
  type: 'css-external' | 'css' | 'js' | 'map' | 'json';

  metadata: {
    chunkingStrategy?: ChunkingStrategy;
    /** Absolute entry module paths represented by this file. Empty for runtime, shared, and worker chunks. */
    entryPaths?: string[];
    /**
     * Entry module paths to required JS filenames, stored on the initial asset.
     * Excludes the initial chunk, but includes files an importer may already have loaded.
     * Runtime dependencies are recorded separately in asset `requires` lists.
     */
    entryChunks?: Record<string, string[]>;
    hmrId?: string;
    /** Media query for a `css-external` stylesheet (e.g. `screen and (min-width: 900px)`). */
    media?: string;
    isAsync?: boolean;
    modulePaths?: string[];
    paths?: Record<string, AsyncModulePaths>;
    // React server action reference from the static babel pass of client modules.
    reactServerReferences?: string[];
    // Export names that the React Server compiler registered, keyed by `reactServerReferences` entry.
    reactServerExportNames?: Record<string, string[]>;
    // React client reference from the static babel pass.
    reactClientReferences?: string[];
    // DOM Component references from the static babel pass.
    expoDomComponentReferences?: string[];
    // File paths of route modules that have loader exports.
    loaderReferences?: string[];
    requires?: string[];
  };
};

export type ModuleReferences = {
  expoDomComponentReferences: string[];
  reactServerReferences: string[];
  loaderReferences: string[];
  /** Server bundles only. */
  reactClientReferences?: string[];
  /** Server bundles only. */
  reactServerExportNames?: Record<string, string[]>;
};

export function getModuleReferences(
  modules: Iterable<Module>,
  isServer: boolean
): ModuleReferences {
  const dependencies = [...modules];
  const { reactServerReferences, reactServerExportNames } = collectServerReferences(dependencies);
  const references = {
    expoDomComponentReferences: collectOutputReferences(dependencies, 'expoDomComponentReference'),
    reactServerReferences,
    loaderReferences: [...getLoaderPaths(dependencies)],
  };
  if (!isServer) return references;
  return {
    ...references,
    reactClientReferences: collectOutputReferences(dependencies, 'reactClientReference'),
    reactServerExportNames,
  };
}

export function getLoaderPaths(modules: Iterable<Module>): Set<string> {
  const paths = new Set<string>();
  for (const module of modules) {
    for (const output of module.output) {
      const data = output.data as { loaderReference?: unknown };
      // A cached transform can contain an absolute path from a different checkout.
      if (typeof data.loaderReference === 'string') {
        paths.add(module.path);
        break;
      }
    }
  }
  return paths;
}

function collectOutputReferences(modules: readonly Module[], key: string): string[] {
  const references = new Set<string>();
  for (const module of modules) {
    for (const output of module.output) {
      // TODO: This is a mess. This needs to be properly typed
      const data = output.data as Record<string, unknown>;
      if (typeof data[key] === 'string') references.add(data[key]);
    }
  }
  return [...references];
}

type ServerReferenceOutputData = {
  reactServerReference?: unknown;
  reactServerExportNames?: string[];
};

type ServerReferences = {
  reactServerReferences: string[];
  reactServerExportNames: Record<string, string[]>;
};

function collectServerReferences(modules: readonly Module[]): ServerReferences {
  const references = new Set<string>();
  const exportNames: Record<string, string[]> = {};
  for (const module of modules) {
    for (const output of module.output) {
      const { reactServerReference, reactServerExportNames } =
        output.data as ServerReferenceOutputData;
      if (typeof reactServerReference !== 'string') {
        continue;
      }
      references.add(reactServerReference);
      if (reactServerExportNames) {
        exportNames[reactServerReference] = reactServerExportNames;
      }
    }
  }
  return { reactServerReferences: [...references], reactServerExportNames: exportNames };
}
