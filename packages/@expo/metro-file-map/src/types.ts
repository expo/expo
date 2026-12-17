/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { HType, HTypeValue } from './constants';

export type { HType, HTypeValue };

// Structural mirrors of `metro-config`'s perf logger types, so the file map can take Metro's
// `unstable_perfLoggerFactory` without depending on Metro.
type PerfAnnotations = Partial<{
  string: Readonly<{ [key: string]: string }>;
  int: Readonly<{ [key: string]: number }>;
  double: Readonly<{ [key: string]: number }>;
  bool: Readonly<{ [key: string]: boolean }>;
  string_array: Readonly<{ [key: string]: readonly string[] }>;
  int_array: Readonly<{ [key: string]: readonly number[] }>;
  double_array: Readonly<{ [key: string]: readonly number[] }>;
  bool_array: Readonly<{ [key: string]: readonly boolean[] }>;
}>;

type PerfLoggerPointOptions = Readonly<{ timestamp?: number }>;

export interface PerfLogger {
  point(name: string, opts?: PerfLoggerPointOptions): void;
  annotate(annotations: PerfAnnotations): void;
  subSpan(label: string): PerfLogger;
}

export interface RootPerfLogger extends PerfLogger {
  start(opts?: PerfLoggerPointOptions): void;
  end(status: 'SUCCESS' | 'FAIL' | 'CANCEL', opts?: PerfLoggerPointOptions): void;
}

export type PerfLoggerFactory = (
  type: 'START_UP' | 'BUNDLING_REQUEST' | 'HMR',
  opts?: Readonly<{ key?: number }>
) => RootPerfLogger;

// These inputs affect the internal data collected for a given filesystem
// state, and changes may invalidate a cache.
export interface BuildParameters {
  readonly additionalFiles: readonly string[];
  readonly computeSha1: boolean;
  readonly enableSymlinks: boolean;
  readonly extensions: readonly string[];
  readonly ignorePattern: RegExp | null;
  readonly plugins: readonly InputFileMapPlugin[];
  readonly retainAllFiles: boolean;
  readonly rootDir: string;
  readonly roots: readonly string[];
  readonly cacheBreaker: string;
}

export interface BuildResult {
  fileSystem: FileSystem;
}

export interface CacheData {
  readonly clocks: WatchmanClocks;
  readonly fileSystemData: unknown;
  readonly plugins: ReadonlyMap<string, void | V8Serializable>;
}

export interface CacheManager {
  /**
   * Called during startup to load initial state, if available. Provided to
   * a crawler, which will return the delta between the initial state and the
   * current file system state.
   */
  read(): Promise<CacheData | undefined | null>;

  /**
   * Called when metro-file-map `build()` has applied changes returned by the
   * crawler - i.e. internal state reflects the current file system state.
   *
   * getSnapshot may be retained and called at any time before end(), such as
   * in response to eventSource 'change' events. What it returns is the file
   * map's own state, not a copy, and may change at the next `await`.
   * Serialize it synchronously, or copy it to keep it.
   */
  write(getSnapshot: () => CacheData, opts: CacheManagerWriteOptions): Promise<void>;

  /**
   * The last call that will be made to this CacheManager. Any handles should
   * be closed by the time this settles.
   */
  end(): Promise<void>;
}

export interface CacheManagerEventSource {
  onChange(listener: () => void): () => void /* unsubscribe */;
}

export type CacheManagerFactory = (options: CacheManagerFactoryOptions) => CacheManager;

export interface CacheManagerFactoryOptions {
  readonly buildParameters: BuildParameters;
}

export interface CacheManagerWriteOptions {
  readonly changedSinceCacheRead: boolean;
  readonly eventSource: CacheManagerEventSource;
  readonly onWriteError: (error: Error) => void;
}

// A path that is
//  - Relative to the contextual `rootDir`
//  - Normalised (no extraneous '.' or '..')
//  - Real (no symlinks in path, though the path itself may be a symlink)
export type CanonicalPath = string;

/**
 * A directory whose files a file map holds.
 */
export interface FileMapRoot {
  readonly absolutePath: string;
  // Relative to `rootDir`, in the form of other paths relative to it, which
  // reaches a root on another Windows drive as if the drive were a top-level
  // directory, e.g. `..\..\D:\foo`. Empty for `rootDir` itself.
  readonly rootRelativePath: string;
  // Whether the root was added after construction, rather than given in
  // `roots`.
  readonly dynamic: boolean;
}

export interface ChangedFileMetadata {
  readonly isSymlink: boolean;
  readonly modifiedTime?: number | undefined | null;
}

export interface ChangeEvent {
  readonly logger: RootPerfLogger | undefined | null;
  readonly changes: ReadonlyFileSystemChanges<ChangedFileMetadata>;
  readonly rootDir: string;
}

export interface ChangeEventMetadata {
  modifiedTime: number | undefined | null; // Epoch ms
  size: number | undefined | null; // Bytes
  type: 'f' | 'd' | 'l'; // Regular file / Directory / Symlink
}

export type Console = typeof globalThis.console;

interface CrawlerPreviousState {
  readonly clocks: ReadonlyMap<CanonicalPath, WatchmanClockSpec>;
  readonly fileSystem: FileSystem;
}

export interface CrawlerOptions {
  abortSignal: AbortSignal | undefined | null;
  // Absolute paths of regular files to include whatever their extension, when
  // they are under one of `roots`.
  additionalFiles?: readonly string[];
  computeSha1: boolean;
  console: Console;
  extensions: readonly string[];
  ignore: IgnoreMatcher;
  includeSymlinks: boolean;
  perfLogger?: PerfLogger | null | undefined;
  previousState: CrawlerPreviousState;
  rootDir: string;
  roots: readonly string[];
  onStatus: (status: WatcherStatus) => void;
  // Only consider files under this normalized subdirectory when computing
  // removedFiles. If not provided, all files in the file system are considered.
  subpath?: string;
}

export type CrawlResult =
  | {
      changedFiles: FileData;
      removedFiles: Set<Path>;
      clocks: WatchmanClocks;
    }
  | {
      changedFiles: FileData;
      removedFiles: Set<Path>;
    };

export type DependencyExtractor = {
  extract: (
    content: string,
    absoluteFilePath: string,
    defaultExtractor?: DependencyExtractor['extract']
  ) => Set<string>;
  getCacheKey: () => string;
};

export type WatcherStatus =
  | {
      type: 'watchman_slow_command';
      timeElapsed: number;
      command: 'watch-project' | 'query';
    }
  | {
      type: 'watchman_slow_command_complete';
      timeElapsed: number;
      command: 'watch-project' | 'query';
    }
  | {
      type: 'watchman_warning';
      warning: unknown;
      command: 'watch-project' | 'query';
    };

export type DuplicatesSet = Map<string, /* type */ number>;
export type DuplicatesIndex = Map<string, Map<string, DuplicatesSet>>;

interface FileMapPluginInitOptionsFiles<PerFileData = undefined> {
  fileIterator(
    opts: Readonly<{
      includeNodeModules: boolean;
      includeSymlinks: boolean;
    }>
  ): Iterable<{
    baseName: string;
    canonicalPath: string;
    readonly pluginData: PerFileData | null | undefined;
  }>;
  lookup(
    mixedPath: string
  ):
    | { exists: false }
    | { exists: true; type: 'f'; readonly pluginData: PerFileData }
    | { exists: true; type: 'd' };
}

export interface FileMapPluginInitOptions<SerializableState, PerFileData = undefined> {
  readonly files: FileMapPluginInitOptionsFiles<PerFileData>;
  readonly pluginState: SerializableState | undefined | null;
}

interface FileMapPluginWorkerOptions {
  readonly modulePath: string;
  readonly setupArgs: JsonData;
}

export interface FileMapPluginWorker {
  readonly worker: FileMapPluginWorkerOptions;
  readonly filter: (input: { normalPath: string; isNodeModules: boolean }) => boolean;
}

export type V8Serializable =
  | string
  | number
  | boolean
  | null
  | readonly V8Serializable[]
  | ReadonlySet<V8Serializable>
  | ReadonlyMap<string, V8Serializable>
  | Readonly<{ [key: string]: V8Serializable }>;

export interface FileMapPlugin<
  SerializableState extends undefined | V8Serializable = undefined | V8Serializable,
  PerFileData extends undefined | V8Serializable = undefined | V8Serializable,
> {
  readonly name: string;
  initialize(initOptions: FileMapPluginInitOptions<SerializableState, PerFileData>): Promise<void>;
  assertValid(): void;
  onChanged(changes: ReadonlyFileSystemChanges<PerFileData | undefined | null>): void;
  getSerializableSnapshot(): void | V8Serializable;
  getCacheKey(): string;
  getWorker(): FileMapPluginWorker | undefined | null;
}

export type InputFileMapPlugin = FileMapPlugin<never, never>;

export interface MetadataWorkerParams {
  getContent(): Buffer;
}

export interface MetadataWorker {
  processFile(message: WorkerMessage, params: MetadataWorkerParams): V8Serializable;
}

export type IgnoreMatcher = (item: string) => boolean;

export type FileData = Map<CanonicalPath, FileMetadata>;

export type FileMetadata = [
  // `mtime` and `size` are null for a regular file that hasn't been stat'd,
  // as the node crawler lists regular files without a stat. Such a file has
  // no derived data: its mtime and size are recorded, from a stat taken before
  // it's read, when a SHA-1 or plugin data is first derived from it. So a file
  // without an mtime has nothing that could be stale.
  mtime: number | null,
  size: number | null,
  visited: 0 | 1,
  sha1: string | null,
  symlink: 0 | 1 | string, // string specifies target, if known
  /* plugindata */
  ...any[],
];

export interface FileStats {
  readonly fileType: 'f' | 'l';
  readonly modifiedTime: number | undefined | null;
  readonly size: number | undefined | null;
}

export interface FileSystem {
  exists(file: Path): boolean;
  getAllFiles(): Path[];

  /**
   * Whether a canonical path is within a mapped root: one whose every retained
   * file this file system holds, such as a root from `addRoot` once its crawl
   * is applied. If not, its absence here says nothing about the disk. For a
   * missing lookup, test the path looked for (`canonicalMissingPath` followed
   * by `remainingPath`): `canonicalMissingPath` may be above a mapped root.
   */
  isMapped(canonicalPath: CanonicalPath): boolean;

  /**
   * Given a map of files, determine which of them are new or modified
   * (changedFiles), and which of them are missing from the input
   * (removedFiles), vs the current state of this instance of FileSystem.
   * Regular files given without a modified time, that were regular files with
   * one here, may be unmodified. They are included in changedFiles, and also
   * in filesToStat with the modified time they had here.
   */
  getDifference(
    files: FileData,
    options?: Readonly<{
      /**
       * Only consider files under this subpath (which should be a directory)
       * when computing removedFiles. If not provided, all files in the file
       * system are considered.
       */
      subpath?: string;
    }>
  ): {
    changedFiles: FileData;
    removedFiles: Set<string>;
    filesToStat: Map<string, number>;
  };

  // A copy of the file system's data, which later changes don't affect.
  getSerializableSnapshot(): CacheData['fileSystemData'];
  getSha1(file: Path): string | undefined | null;
  getOrComputeSha1(file: Path): Promise<{ sha1: string; content?: Buffer } | undefined | null>;

  /**
   * Given a start path (which need not exist), a subpath and type, and
   * optionally a 'breakOnSegment', performs the following:
   *
   * X = mixedStartPath
   * do
   *   if X + subpath exists and has type opts.subpathType
   *     return {
   *       absolutePath: realpath(X + subpath)
   *       containerRelativePath: relative(mixedStartPath, X)
   *     }
   *   X = dirname(X)
   *   if basename(X) === opts.breakOnSegment
   *     return null
   * while X !== dirname(X)
   *
   * As in Node.js's LOOKUP_PACKAGE_SCOPE, a parent named `breakOnSegment` stops
   * the walk whether or not it exists.
   *
   * If `observations` is given, records the paths this result depends upon.
   *
   * Useful for finding the closest package scope (subpath: package.json,
   * type f, breakOnSegment: node_modules) or closest potential package root
   * (subpath: node_modules/pkg, type: d) in Node.js resolution.
   */
  hierarchicalLookup(
    mixedStartPath: string,
    subpath: string,
    opts: {
      breakOnSegment?: string | undefined | null;
      subpathType: 'f' | 'd';
    },
    observations?: Observations | undefined | null
  ):
    | {
        absolutePath: string;
        containerRelativePath: string;
      }
    | undefined
    | null;

  /**
   * Analogous to posix lstat. If the file at `file` is a symlink, return
   * information about the symlink without following it.
   *
   * `modifiedTime` and `size` are null for a regular file that hasn't been
   * stat'd (see `FileMetadata`).
   */
  linkStats(file: Path): FileStats | undefined | null;

  /**
   * Return information about the given path, whether a directory or file.
   * Always follow symlinks, and return a real path if it exists.
   *
   * If `observations` is given, records the paths this result depends upon:
   * any symlink traversed, and either the real path found or the first path
   * segment that did not exist.
   */
  lookup(mixedPath: Path, observations?: Observations | undefined | null): LookupResult;

  /**
   * Enumerate the files under `rootDir` that match `filter`.
   *
   * If `observations` is given, records the paths the result depends upon as
   * it is iterated: every directory enumerated, any symlink traversed or
   * enumerated and what it resolved to, and either `rootDir` or the first
   * segment of it that did not exist.
   */
  matchFiles(
    opts: {
      /* Filter relative paths against a pattern. */
      filter?: RegExp | null | undefined;
      /* `filter` is applied against absolute paths, vs rootDir-relative. (default: false) */
      filterCompareAbsolute?: boolean | undefined;
      /* `filter` is applied against posix-delimited paths, even on Windows. (default: false) */
      filterComparePosix?: boolean | undefined;
      /* Follow symlinks when enumerating paths. (default: false) */
      follow?: boolean | undefined;
      /* Should search for files recursively. (default: true) */
      recursive?: boolean | undefined;
      /* Match files under a given root, or null for all files */
      rootDir?: Path | null | undefined;
    },
    observations?: Observations | undefined | null
  ): Iterable<Path>;
}

export type JsonData = string | number | boolean | null | JsonData[] | { [key: string]: JsonData };

export type LookupResult =
  | {
      // The node is missing from the FileSystem implementation: absent from
      // the disk, a directory containing no watched files, or outside every
      // mapped root (see `isMapped`).
      exists: false;
      // Where the lookup stopped, relative to the root, with symlinks
      // resolved: the topmost missing path, or a file where a directory was
      // needed.
      canonicalMissingPath: CanonicalPath;
      // The normal path following canonicalMissingPath, or '' if none.
      remainingPath: string;
    }
  | {
      exists: true;
      // The directory's path relative to the root, with symlinks resolved.
      canonicalPath: CanonicalPath;
      // The real, normal, absolute path of the directory.
      realPath: string;
      // Currently lookup always follows symlinks, so can only return
      // directories or regular files, but this may be extended.
      type: 'd';
    }
  | {
      exists: true;
      // The file's path relative to the root, with symlinks resolved.
      canonicalPath: CanonicalPath;
      // The real, normal, absolute path of the file.
      realPath: string;
      // Currently lookup always follows symlinks, so can only return
      // directories or regular files, but this may be extended.
      type: 'f';
      // The file's metadata tuple. Must only be mutated via FileProcessor.
      metadata: FileMetadata;
    };

/**
 * A mutable record of what a query observed of the file system, sufficient to
 * decide later whether its answer may have changed.
 *
 * The parameter is optional and may be omitted for performance.
 */
export interface Observations {
  /**
   * Paths that were observed to exist, or not to exist. Invalidated by added or
   * removed files or directories.
   *
   * Non-existence is always recorded against the *topmost* missing path, not
   * the path asked for, so an absent directory collapses every query beneath
   * it to one entry: a missing `node_modules` is one path invalidating every
   * package resolution under it, rather than one per package.
   */
  readonly existence: Set<CanonicalPath>;

  /**
   * Files whose content was observed (including traversed symlinks, whose
   * content is their target) and directories whose immediate entries were
   * enumerated. Invalidated by modification, as well as by addition or
   * removal, so a path here may also be in `existence` (eg, after a `lookup`
   * and a content read of the same file) without changing what invalidates
   * the result.
   */
  readonly content: Set<CanonicalPath>;

  /**
   * Paths that `lookup` and `hierarchicalLookup` looked for and found missing
   * outside every mapped root (see `isMapped`), in full rather than where the
   * lookup stopped (as in `existence`). A query that observed one may have a
   * different answer once the path is mapped, e.g. by `addRoot`. Recorded only
   * if the record has this bucket.
   */
  readonly unmapped?: Set<CanonicalPath> | undefined | null;
}

export interface MockMap {
  getMockModule(name: string): Path | undefined | null;
}

export interface HasteConflict {
  id: string;
  platform: string | null;
  absolutePaths: string[];
  type: 'duplicate' | 'shadowing';
}

export interface HasteMap {
  getModule(
    name: string,
    platform?: string | undefined | null,
    supportsNativePlatform?: boolean | undefined | null,
    type?: HTypeValue | undefined | null
  ): Path | undefined | null;

  getModuleNameByPath(file: Path): string | undefined | null;

  getPackage(
    name: string,
    platform: string | undefined | null,
    _supportsNativePlatform: boolean | undefined | null
  ): Path | undefined | null;

  computeConflicts(): HasteConflict[];
}

export type HasteMapData = Map<string, HasteMapItem>;

// In the Flow source, this type includes `__proto__: null` to indicate that
// instances are created via `Object.create(null)` and have no prototype.
// TypeScript has no equivalent syntax, but this contract is maintained at
// runtime in HastePlugin.ts via `Object.create(null)`.
export type HasteMapItem = {
  [platform: string]: HasteMapItemMetadata;
};

export type HasteMapItemMetadata = [/* path */ string, /* type */ number];

export interface FileSystemListener {
  directoryAdded(canonicalPath: CanonicalPath): void;
  directoryRemoved(canonicalPath: CanonicalPath): void;

  fileAdded(canonicalPath: CanonicalPath, data: FileMetadata): void;
  fileModified(canonicalPath: CanonicalPath, oldData: FileMetadata, newData: FileMetadata): void;
  fileRemoved(canonicalPath: CanonicalPath, data: FileMetadata): void;
}

export interface ReadonlyFileSystemChanges<T = FileMetadata> {
  readonly addedDirectories: Iterable<CanonicalPath>;
  readonly removedDirectories: Iterable<CanonicalPath>;

  readonly addedFiles: Iterable<Readonly<[CanonicalPath, T]>>;
  readonly modifiedFiles: Iterable<Readonly<[CanonicalPath, T]>>;
  readonly removedFiles: Iterable<Readonly<[CanonicalPath, T]>>;
}

export interface MutableFileSystem extends FileSystem {
  /**
   * The file system's own data, not a copy, so it changes with the file
   * system. Serialize it synchronously (see `CacheManager.write`), or use
   * `getSerializableSnapshot()` for a copy.
   */
  getSerializableState(): CacheData['fileSystemData'];
  remove(filePath: Path, listener?: FileSystemListener | undefined): void;
  addOrModify(
    filePath: Path,
    fileMetadata: FileMetadata,
    listener?: FileSystemListener | undefined
  ): void;
  bulkAddOrModify(addedOrModifiedFiles: FileData, listener?: FileSystemListener | undefined): void;
}

export type Path = string;

type DirectoryNode = Map<string, MixedNode | null>;
type MixedNode = FileMetadata | DirectoryNode;

export interface FallbackFilesystem {
  lookup(
    normalPath: Path,
    absolutePath: string,
    prevNode: MixedNode | null | undefined
  ): MixedNode | null;
  readdir(
    normalPath: Path,
    absolutePath: string,
    dirNode: DirectoryNode | null | undefined
  ): DirectoryNode | null;
}

export type ProcessFileFunction = (
  normalPath: string,
  metadata: FileMetadata,
  request: Readonly<{ computeSha1: boolean }>
) => Buffer | undefined | null;

export type RawMockMap = {
  /** posix-separated mock name to posix-separated project-relative paths */
  readonly duplicates: Map<string, Set<string>>;
  /** posix-separated mock name to posix-separated project-relative path */
  readonly mocks: Map<string, Path>;
  readonly version: number;
};

export interface ReadOnlyRawMockMap {
  readonly duplicates: ReadonlyMap<string, ReadonlySet<string>>;
  readonly mocks: ReadonlyMap<string, Path>;
  readonly version: number;
}

export interface WatcherBackend {
  getPauseReason(): string | undefined | null;
  onError(listener: (error: Error) => void): () => void;
  onFileEvent(listener: (event: WatcherBackendChangeEvent) => void): () => void;
  startWatching(): Promise<void>;
  stopWatching(): Promise<void>;
}

export type ChangeEventClock = [absoluteWatchRoot: string, opaqueClock: string];

export type WatcherBackendChangeEvent =
  | {
      readonly event: 'touch';
      readonly clock?: ChangeEventClock | undefined;
      readonly relativePath: string;
      readonly root: string;
      readonly metadata: ChangeEventMetadata;
    }
  | {
      readonly event: 'delete';
      readonly clock?: ChangeEventClock | undefined;
      readonly relativePath: string;
      readonly root: string;
      readonly metadata?: undefined;
    }
  | {
      readonly event: 'recrawl';
      readonly clock?: ChangeEventClock | undefined;
      readonly relativePath: string;
      readonly root: string;
    };

export interface WatcherBackendOptions {
  readonly ignored: RegExp | undefined | null;
  readonly included: WatcherIncludedFiles | null | undefined;
}

/**
 * Regular files a watcher reports changes to: those matching any of the
 * extensions (without a leading dot), basenames, basename prefixes, or paths
 * relative to the watcher's root.
 */
export interface WatcherIncludedFiles {
  readonly extensions: ReadonlySet<string>;
  readonly basenames: ReadonlySet<string>;
  readonly basenamePrefixes: readonly string[];
  readonly paths: ReadonlySet<string>;
}

export type WatchmanClockSpec = string | { readonly scm: { readonly 'mergebase-with': string } };

export type WatchmanClocks = Map<Path, WatchmanClockSpec>;

export interface WorkerMessage {
  readonly computeSha1: boolean;
  readonly filePath: string;
  readonly maybeReturnContent: boolean;
  readonly pluginsToRun: readonly number[];
  // Whether to stat the file before reading it, and return the result as
  // `stats`. Set for a file that hasn't been stat'd (see `FileMetadata`).
  readonly returnStats: boolean;
}

export interface WorkerMetadata {
  readonly sha1?: string | undefined | null;
  readonly content?: Buffer | undefined | null;
  readonly stats?: Readonly<{ mtime: number; size: number }> | undefined | null;
  readonly pluginData?: readonly V8Serializable[];
}

export interface WorkerSetupArgs {
  readonly plugins?: readonly FileMapPluginWorker['worker'][];
}
