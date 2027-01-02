/**
 * Copyright © 2026 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {
  BabelDecodedMap,
  BasicSourceMap,
  FBSourceFunctionMap,
  HermesFunctionOffsets,
  MetroSourceMapSegmentTuple,
  MixedSourceMap,
  VlqMap,
} from '@expo/metro/metro-source-map';
// Central indirection for sourcemap operations in `@expo/metro-config`
// and `@expo/cli`. Implementations are loaded lazily — `metro-source-map`
// (and its transitive `@babel/traverse`) at top level adds ~100ms to
// `@expo/cli` startup.
import type { SourceMapGeneratorOptions } from '@expo/metro/metro/DeltaBundler/Serializers/sourceMapGenerator';
import type { Module } from '@expo/metro/metro/DeltaBundler/types';
import path from 'path';

import { toPosixPath } from '../utils/filePath';
import type { ExpoSerializerOptions } from './fork/baseJSBundle';

export function getSourceMapOptions(
  options: ExpoSerializerOptions,
  isServer: boolean
): ExpoSourceMapOptions {
  return {
    ...options,
    excludeSource: options.serializerOptions?.excludeSource ?? !!options.excludeSource,
    flatten: isServer,
    getSourceUrl:
      options.getSourceUrl ??
      (options.serializerOptions?.output === 'static'
        ? (module) => getExportSourceUrl(module.path, options.serverRoot ?? options.projectRoot)
        : undefined),
  };
}

function getExportSourceUrl(modulePath: string, serverRoot: string): string {
  if (!path.isAbsolute(modulePath)) return modulePath;
  const relativePath = toPosixPath(path.relative(serverRoot, modulePath));
  // A leading slash would discard parent traversal when the map is flattened.
  return relativePath.startsWith('../') ? relativePath : '/' + relativePath;
}

export type {
  BabelDecodedMap,
  BasicSourceMap,
  FBSourceFunctionMap,
  HermesFunctionOffsets,
  MetroSourceMapSegmentTuple,
  MixedSourceMap,
  SourceMapGeneratorOptions,
  VlqMap,
};

// Metro's `BasicSourceMap` has no `debugId` or standard `ignoreList`, so we
// define our own shape covering what this module reads and writes.
export interface ComposableSourceMap {
  version: number;
  debugId?: string;
  file?: string;
  mappings: string;
  names: string[];
  sources: (string | null)[];
  sourcesContent?: (string | null)[];
  sourceRoot?: string;
  ignoreList?: number[];
  x_google_ignoreList?: number[];
  x_hermes_function_offsets?: HermesFunctionOffsets;
}

let _sourcemapCodec: typeof import('@jridgewell/sourcemap-codec') | undefined;
function loadSourcemapCodec(): typeof import('@jridgewell/sourcemap-codec') {
  if (!_sourcemapCodec) {
    _sourcemapCodec = require('@jridgewell/sourcemap-codec');
  }
  return _sourcemapCodec!;
}

type MetroSourceMapModule = typeof import('@expo/metro/metro-source-map');

let _metroSourceMap: MetroSourceMapModule | undefined;
function loadMetroSourceMap(): MetroSourceMapModule {
  if (!_metroSourceMap) {
    _metroSourceMap = require('@expo/metro/metro-source-map');
  }
  return _metroSourceMap!;
}

type MetroSourceMapStringModule =
  typeof import('@expo/metro/metro/DeltaBundler/Serializers/sourceMapString');

let _metroSourceMapString: MetroSourceMapStringModule | undefined;
function loadMetroSourceMapString(): MetroSourceMapStringModule {
  if (!_metroSourceMapString) {
    _metroSourceMapString = require('@expo/metro/metro/DeltaBundler/Serializers/sourceMapString');
  }
  return _metroSourceMapString!;
}

type TraceMappingModule = typeof import('@jridgewell/trace-mapping');

let _traceMapping: TraceMappingModule | undefined;
function loadTraceMapping(): TraceMappingModule {
  if (!_traceMapping) {
    _traceMapping = require('@jridgewell/trace-mapping');
  }
  return _traceMapping!;
}

/** An indexed source map, as Metro emits for bundles */
export interface IndexedSourceMap {
  version: number;
  debugId?: string;
  file?: string;
  sections: {
    offset: { line: number; column: number };
    map: ComposableSourceMap | IndexedSourceMap;
  }[];
}

/**
 * Flattens an indexed source map into a single `mappings` string, and returns a flat map unchanged.
 * Metro emits indexed bundle maps, but some consumers (like Node) only accept flat ones.
 */
export function flattenSourceMap(map: ComposableSourceMap | IndexedSourceMap): ComposableSourceMap {
  if (!('sections' in map)) {
    return map;
  }
  const { FlattenMap, encodedMap } = loadTraceMapping();
  const flat = encodedMap(
    new FlattenMap(map as unknown as ConstructorParameters<typeof FlattenMap>[0])
  );
  const result: ComposableSourceMap = {
    version: flat.version,
    mappings: flat.mappings,
    names: flat.names,
    sources: flat.sources,
  };
  if (map.debugId != null) result.debugId = map.debugId;
  if (flat.file != null) {
    result.file = flat.file;
  }
  if (flat.sourcesContent) {
    result.sourcesContent = flat.sourcesContent;
  }
  if (flat.ignoreList && flat.ignoreList.length > 0) {
    result.ignoreList = flat.ignoreList;
    result.x_google_ignoreList = flat.ignoreList;
  }
  return result;
}

export function normalizeExportSourceMapPaths(
  map: ComposableSourceMap | IndexedSourceMap,
  serverRoot: string
): ComposableSourceMap {
  const flat = flattenSourceMap(map);
  const filesystemRoot =
    flat.sourceRoot && path.isAbsolute(flat.sourceRoot) ? flat.sourceRoot : null;
  return {
    ...flat,
    sourceRoot: filesystemRoot ? undefined : flat.sourceRoot,
    sources: flat.sources.map((source) => {
      if (source != null && filesystemRoot && !URL.canParse(source)) {
        source = path.resolve(filesystemRoot, source);
      }
      if (source == null || !path.isAbsolute(source)) return source;
      const relative = path.relative(serverRoot, source);
      return relative !== '..' &&
        !relative.startsWith('..' + path.sep) &&
        !path.isAbsolute(relative)
        ? getExportSourceUrl(source, serverRoot)
        : source;
    }),
  };
}

/** An encoded source map's `mappings` and `names`, such as a minifier's output */
export interface EncodedMappings {
  mappings: string;
  names: readonly string[];
}

const NEWLINE = /\r\n?|\n|\u2028|\u2029/g;

function countLinesAndLastLineColumn(code: string): { lineCount: number; lastLineColumn: number } {
  let lineCount = 1;
  let lastLineStart = 0;
  for (const match of code.matchAll(NEWLINE)) {
    lineCount++;
    lastLineStart = match.index! + match[0].length;
  }
  return { lineCount, lastLineColumn: code.length - lastLineStart };
}

/**
 * Encodes a module's compact `VlqMap` from Babel's `decodedMap`. Like Metro's transform worker,
 * a generated-only mapping terminates the map one past the last column of `code`, so
 * out-of-bounds lookups resolve to nothing rather than aliasing the last real mapping.
 */
export function vlqMapFromDecodedMap(
  decodedMap: BabelDecodedMap | null | undefined,
  code: string
): { lineCount: number; map: VlqMap } {
  const { lineCount, lastLineColumn } = countLinesAndLastLineColumn(code);
  const map = loadMetroSourceMap().vlqMapFromBabelDecodedMap(
    decodedMap ?? { mappings: [], names: [] },
    [lineCount, lastLineColumn]
  );
  return { lineCount, map };
}

/** Encodes a module's compact `VlqMap` from an encoded source map, such as a minifier's output. */
export function vlqMapFromEncodedMap(
  encoded: EncodedMappings,
  code: string
): { lineCount: number; map: VlqMap } {
  const mappings = loadSourcemapCodec().decode(encoded.mappings) as BabelDecodedMap['mappings'];
  return vlqMapFromDecodedMap({ mappings, names: encoded.names }, code);
}

// Adds `debugId`, which is spliced into the serialized map so callers
// don't pay for a parse + re-stringify roundtrip on a freshly-built
// sourcemap.
export interface ExpoSourceMapOptions extends SourceMapGeneratorOptions {
  flatten?: boolean;
  debugId?: string;
}

// Splice `,"debugId":"..."` in front of the trailing `}` of an already
// JSON-encoded sourcemap. Also used for Hermes output where we don't control
// the JSON producer.
export function appendDebugIdToSourceMap(sourceMap: string, debugId: string): string {
  return sourceMap.slice(0, -1) + `,"debugId":${JSON.stringify(debugId)}}`;
}

export function sourceMapString(modules: readonly Module[], options: ExpoSourceMapOptions): string {
  const { debugId: _debugId, flatten: _flatten, ...generatorOptions } = options;
  const json = loadMetroSourceMapString().sourceMapString(modules, generatorOptions);
  return normalizeSourceMapString(json, options);
}

export async function sourceMapStringNonBlocking(
  modules: readonly Module[],
  options: ExpoSourceMapOptions
): Promise<string> {
  const { debugId: _debugId, flatten: _flatten, ...generatorOptions } = options;
  const json = await loadMetroSourceMapString().sourceMapStringNonBlocking(
    modules,
    generatorOptions
  );
  return normalizeSourceMapString(json, options);
}

export function normalizeSourceMapString(
  json: string | ComposableSourceMap | IndexedSourceMap,
  {
    debugId,
    flatten,
    excludeSource,
  }: Partial<Pick<ExpoSourceMapOptions, 'debugId' | 'flatten' | 'excludeSource'>>
): string {
  if (flatten) {
    const map = { ...flattenSourceMap(typeof json === 'string' ? JSON.parse(json) : json) };
    if (excludeSource) delete map.sourcesContent;
    return JSON.stringify(debugId ? { ...map, debugId } : map);
  }
  if (typeof json !== 'string') {
    return JSON.stringify(debugId ? { ...json, debugId } : json);
  }
  return debugId ? appendDebugIdToSourceMap(json, debugId) : json;
}

function unmapInvalidPositions(map: ComposableSourceMap | IndexedSourceMap): ComposableSourceMap {
  const { decode, encode } = loadSourcemapCodec();
  const flat = flattenSourceMap(map);
  const mappings = decode(flat.mappings).map((line) =>
    line.map((segment): typeof segment =>
      segment.some((value) => value < 0) ? [segment[0]] : segment
    )
  );
  return { ...flat, mappings: encode(mappings) };
}

/**
 * Composes source maps with Metro's `composeSourceMaps`. `maps[0]` is the original-most transform,
 * and the last map is the most recent.
 */
export function composeSourceMaps(
  maps: readonly (ComposableSourceMap | IndexedSourceMap)[]
): ComposableSourceMap {
  const compose = loadMetroSourceMap().composeSourceMaps as (
    maps: readonly (ComposableSourceMap | IndexedSourceMap)[]
  ) => ComposableSourceMap & { x_facebook_sources?: unknown };

  let composed: ReturnType<typeof compose>;
  try {
    composed = compose(maps);
  } catch {
    // NOTE(@robhogan): Metro throws on a mapping to a negative original line or column, which Babel
    // plugins can cause with invalid node locations. This can be removed once Metro ignores them.
    composed = compose(maps.map(unmapInvalidPositions));
  }

  // Expo doesn't ship to FB symbolicators
  delete composed.x_facebook_sources;
  // NOTE(@robhogan): This can be removed once Metro writes the standard field as well.
  // See: https://github.com/react/metro/pull/2454
  if (composed.x_google_ignoreList) {
    composed.ignoreList = composed.x_google_ignoreList;
  }
  return composed;
}
