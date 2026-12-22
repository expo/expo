/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @flow strict-local
 * @format
 */

import invariant from 'invariant';
import path from 'path';

import H from '../constants';
import { isFallbackDir, shouldFallbackCrawlDir } from '../crawlers/node/fallback';
import type {
  CacheData,
  CanonicalPath,
  FallbackFilesystem,
  FileData,
  FileMetadata,
  FileStats,
  FileSystemListener,
  LookupResult,
  MutableFileSystem,
  Observations,
  Path,
  ProcessFileFunction,
} from '../types';
import {
  RootPathUtils,
  getAncestorOfRootIdx,
  joinNormalPath,
  pathsToPattern,
} from './RootPathUtils';
import normalizePathSeparatorsToSystem from './normalizePathSeparatorsToSystem';

type DirectoryNode = Map<string, MixedNode | null>;
type FileNode = FileMetadata;
type MixedNode = FileNode | DirectoryNode;

function isDirectory(node: MixedNode | null | undefined): node is DirectoryNode {
  return node != null && !Array.isArray(node);
}

function isRegularFile(node: FileNode | null | undefined): boolean {
  return node != null && node[H.SYMLINK] === 0;
}

// The limit Linux applies when resolving a path (`MAXSYMLINKS`). A count rather
// than a set of visited targets because a symlink into itself (`a -> a/b`)
// gives a longer target on every follow, and so never repeats one.
const MAX_SYMLINK_FOLLOWS = 40;

type LookupOptions = Readonly<{
  collectAncestors:
    | {
        ancestorOfRootIdx: number | null | undefined;
        node: DirectoryNode;
        normalPath: string;
        segmentName: string;
      }[]
    | null
    | undefined;
  // Record into which the canonical paths of traversed symlinks will be
  // added, as `content`. Null for performance if not needed.
  observations: Observations | null | undefined;

  // Low-level callbacks called on mutations of TreeFS data.
  // Null for performance if not needed.
  changeListener: FileSystemListener | null | undefined;

  // Like lstat vs stat, whether to follow a symlink at the basename of
  // the given path, or return the details of the symlink itself.
  followLeaf: boolean;
  // Whether to (recursively) create missing directory nodes during
  // traversal, useful when adding files. Will throw if an expected
  // directory is already present as a file.
  makeDirectories: boolean;
  // Resume traversal from a known directory node, whose normal path is
  // the prefix of the requested path ending at pathIdx - 1.
  start:
    | {
        ancestorOfRootIdx: number | null | undefined;
        node: DirectoryNode;
        pathIdx: number;
      }
    | null
    | undefined;
}>;

// All fields of `LookupOptions` are required so that each lookup passes the same
// object shape, which keeps reading them monomorphic on the hottest path in
// resolution. Extend these rather than writing out new options.
const LOOKUP_OPTIONS: LookupOptions = {
  collectAncestors: null,
  observations: null,
  changeListener: null,
  followLeaf: true,
  makeDirectories: false,
  start: null,
};
const LOOKUP_OPTIONS_NO_FOLLOW_LEAF: LookupOptions = {
  ...LOOKUP_OPTIONS,
  followLeaf: false,
};

// Whether a normal path is within an ancestor ('' contains every path).
function isWithinNormal(normalPath: string, ancestorNormalPath: string): boolean {
  return (
    ancestorNormalPath === '' ||
    (normalPath.startsWith(ancestorNormalPath) &&
      (normalPath.length === ancestorNormalPath.length ||
        normalPath[ancestorNormalPath.length] === path.sep))
  );
}

// Where the deepest missing parent named `segment` of a hierarchical lookup's
// start path ends, as an index into the lookup's canonical missing path joined
// with its remaining path, or -1 if there is none. The start path's own name
// doesn't count, and nor do the ancestors of a symlink's target, which the
// lookup doesn't walk. `lookup` is #lookupByNormalPath's result for the
// missing start path.
function missingParentSegmentEnd(
  lookup: Readonly<{
    canonicalMissingPath: string;
    missingSegmentName: string;
    remainingPath: string;
    unseenPathFromIdx: number;
  }>,
  segment: string
): number {
  const { canonicalMissingPath, missingSegmentName, remainingPath, unseenPathFromIdx } = lookup;
  if (remainingPath === '') {
    return -1;
  }
  let segmentEnd =
    missingSegmentName === segment && canonicalMissingPath.length > unseenPathFromIdx
      ? canonicalMissingPath.length
      : -1;
  // Every segment of the remaining path but the last, which may be followed
  // by a trailing separator.
  const remainingFromIdx = canonicalMissingPath.length + 1;
  let start = Math.max(0, unseenPathFromIdx - remainingFromIdx);
  let end = remainingPath.indexOf(path.sep, start);
  while (end !== -1 && end !== remainingPath.length - 1) {
    if (end - start === segment.length && remainingPath.startsWith(segment, start)) {
      segmentEnd = remainingFromIdx + end;
    }
    start = end + 1;
    end = remainingPath.indexOf(path.sep, start);
  }
  return segmentEnd;
}

type DeserializedSnapshotInput = {
  rootDir: string;
  fileSystemData: DirectoryNode;
  processFile: ProcessFileFunction;
  fallbackFilesystem?: FallbackFilesystem | null | undefined;
  roots?: readonly string[];
  serverRoot?: string | null | undefined;
};

type TreeFSOptions = {
  rootDir: Path;
  files?: FileData;
  processFile: ProcessFileFunction;
  fallbackFilesystem?: FallbackFilesystem | null | undefined;
  roots?: readonly string[];
  serverRoot?: string | null | undefined;
};

type MatchFilesOptions = Readonly<{
  /* Filter relative paths against a pattern. */
  filter?: RegExp | null | undefined;
  /* `filter` is applied against absolute paths, vs rootDir-relative. (default: false) */
  filterCompareAbsolute?: boolean;
  /* `filter` is applied against posix-delimited paths, even on Windows. (default: false) */
  filterComparePosix?: boolean;
  /* Follow symlinks when enumerating paths. (default: false) */
  follow?: boolean;
  /* Should search for files recursively. (default: true) */
  recursive?: boolean;
  /* Match files under a given root, or null for all files */
  rootDir?: Path | null | undefined;
}>;

type MetadataIteratorOptions = Readonly<{
  includeSymlinks: boolean;
  includeNodeModules: boolean;
}>;
/**
 * OVERVIEW:
 *
 * TreeFS is Metro's in-memory representation of the file system. It is
 * structured as a tree of non-empty maps and leaves (tuples), with the root
 * node representing the given `rootDir`, typically Metro's _project root_
 * (not a filesystem root). Map keys are path segments, and branches outside
 * the project root are accessed via `'..'`.
 *
 * EXAMPLE:
 *
 * For a root dir '/data/project', the file '/data/other/app/index.js' would
 * have metadata at #rootNode.get('..').get('other').get('app').get('index.js')
 *
 * SERIALISATION:
 *
 * #rootNode is designed to be directly serialisable and directly portable (for
 * a given project) between different root directories and operating systems.
 *
 * SYMLINKS:
 *
 * Symlinks are represented as nodes whose metadata contains their target,
 * lexically resolved to a normal path with POSIX separators when the node was
 * populated. Lexical resolution only interprets the literal target relative to
 * the symlink's directory: it does not follow symlinks in the target, and the
 * target need not exist, so it is a normalPath, not a canonicalPath (see
 * TERMINOLOGY). The target is the only path stored inside the tree, so it must
 * not use system separators, or the snapshot would not be portable between
 * operating systems. If a symlink is encountered during traversal, we restart
 * traversal at the root node targeting join(normal symlink target, remaining
 * path suffix).
 *
 * NODE TYPES:
 *
 * - A directory (including a parent directory at '..') is represented by a
 *   `Map` of basenames to any other node type.
 * - A file is represented by an `Array`  (tuple) of metadata, of which:
 *   - A regular file has node[H.SYMLINK] === 0
 *   - A symlink has node[H.SYMLINK] === 1 or
 *     typeof node[H.SYMLINK] === 'string', where a string is the target
 *     lexically resolved to a normal path with POSIX separators, if known.
 *
 * TERMINOLOGY:
 *
 * - mixedPath
 *   A root-relative or absolute path
 * - relativePath
 *   A root-relative path
 * - normalPath
 *   A root-relative, normalised path (no extraneous '.' or '..'), may have a
 *   single trailing slash
 * - canonicalPath
 *   A root-relative, normalised, real path (no symlinks in dirname), never has
 *   a trailing slash
 */
export default class TreeFS implements MutableFileSystem {
  readonly #fallbackBoundaryDepth: number | null;
  readonly #fallbackFilesystem: FallbackFilesystem | null;
  readonly #pathUtils: RootPathUtils;
  readonly #processFile: ProcessFileFunction;
  readonly #rootDir: Path;
  #rootPattern: RegExp | null;
  #roots: readonly string[];
  #rootNode: DirectoryNode = new Map();
  // Normal paths of the mapped roots other than the root and its ancestors, or
  // null if every path is mapped.
  #normalRoots: readonly string[] | null = null;
  // The nearest of the root ('') and its ancestors ('..', '../..', ...) that is
  // not mapped. A normal path with fewer leading '..' segments than it has is
  // within a mapped ancestor.
  #unmappedAncestor: string = '';

  constructor(opts: TreeFSOptions) {
    const { rootDir, files, processFile, fallbackFilesystem, roots, serverRoot } = opts;
    this.#rootDir = rootDir;
    this.#pathUtils = new RootPathUtils(rootDir);
    this.#processFile = processFile;
    this.#fallbackFilesystem = fallbackFilesystem ?? null;
    if (serverRoot != null) {
      this.#fallbackBoundaryDepth = getAncestorOfRootIdx(
        this.#pathUtils.absoluteToNormal(serverRoot)
      );
    } else {
      this.#fallbackBoundaryDepth = null;
    }
    const normalRoots = (roots ?? []).map((r) => this.#pathUtils.absoluteToNormal(r));
    this.#roots = normalRoots;
    this.#rootPattern = pathsToPattern(roots ?? [], this.#pathUtils);
    if (files != null) {
      this.bulkAddOrModify(files);
    }
  }

  /**
   * Set the directories whose every retained file this file system holds. A
   * path outside all of them is unmapped. Until this is called, every path is
   * mapped.
   */
  setRoots(mixedRoots: readonly Path[]): void {
    this.#unmappedAncestor = '';
    const normalRoots = [];
    for (const root of mixedRoots) {
      let normalRoot = this.#normalizePath(root);
      // A root given with a trailing separator (always, for a filesystem root)
      // normalizes with one.
      if (normalRoot.endsWith(path.sep)) {
        normalRoot = normalRoot.slice(0, -1);
      }
      // The root or an ancestor of it.
      if (normalRoot === '' || normalRoot === '..' || normalRoot.endsWith(path.sep + '..')) {
        const parent = joinNormalPath(normalRoot, '..');
        if (parent.length > this.#unmappedAncestor.length) {
          this.#unmappedAncestor = parent;
        }
      } else {
        normalRoots.push(normalRoot);
      }
    }
    this.#normalRoots = normalRoots;
  }

  isMapped(canonicalPath: CanonicalPath): boolean {
    const roots = this.#normalRoots;
    // A normal path has '..' segments only at its start, so a path within a
    // root that has another segment starts with that root.
    if (roots == null || !isWithinNormal(canonicalPath, this.#unmappedAncestor)) {
      return true;
    }
    for (const root of roots) {
      if (isWithinNormal(canonicalPath, root)) {
        return true;
      }
    }
    return false;
  }

  // Record a lookup that went missing at canonicalMissingPath and, if the
  // record has an `unmapped` bucket and the path it looked for is unmapped,
  // that path. For a hierarchicalLookup whose start path is missing,
  // `candidates` also records the unmapped candidates of the start path's
  // missing ancestors, which are not checked because they are missing too.
  #observeMissing(
    observations: Observations,
    canonicalMissingPath: string,
    remainingPath: string,
    candidates?: Readonly<{
      // Where ancestors of the path looked for start to be candidates, i.e.
      // below the ancestors the lookup doesn't walk (see unseenPathFromIdx in
      // #lookupByNormalPath) and below a `breakOnSegment` it stops at.
      fromIdx: number;
      subpath: string;
    }>
  ): void {
    observations.existence.add(canonicalMissingPath);
    const unmapped = observations.unmapped;
    // Below a mapped path, everything is mapped.
    if (unmapped == null || this.isMapped(canonicalMissingPath)) {
      return;
    }
    let target = joinNormalPath(canonicalMissingPath, remainingPath);
    // A path looked up with a trailing separator keeps it.
    if (target.endsWith(path.sep)) {
      target = target.slice(0, -1);
    }
    if (!this.isMapped(target)) {
      unmapped.add(target);
    }
    if (candidates == null) {
      return;
    }
    let dir = target;
    while (dir.length > canonicalMissingPath.length) {
      dir = dir.slice(0, dir.lastIndexOf(path.sep));
      if (dir.length <= candidates.fromIdx) {
        return;
      }
      const candidate = joinNormalPath(dir, candidates.subpath);
      if (!this.isMapped(candidate)) {
        unmapped.add(candidate);
      }
    }
  }

  getSerializableSnapshot(): CacheData['fileSystemData'] {
    return this.#cloneTree(this.#treeUnderRoots(this.#rootNode));
  }

  getSerializableState(): CacheData['fileSystemData'] {
    return this.#treeUnderRoots(this.#rootNode);
  }

  static fromDeserializedSnapshot(args: DeserializedSnapshotInput): TreeFS {
    const { rootDir, fileSystemData, processFile, fallbackFilesystem, roots, serverRoot } = args;
    const tfs = new TreeFS({
      processFile,
      rootDir,
      fallbackFilesystem,
      roots,
      serverRoot,
    });
    tfs.#rootNode = fileSystemData;
    return tfs;
  }

  /**
   * Set the directories that are crawled and watched, which this file system
   * saves and does not fill on demand. Files that were filled on demand under
   * a new root are dropped without notifying listeners, which were never told
   * of them, so that the root's crawl reports them. Unlike `setRoots`, this
   * takes a root before its crawl is applied.
   */
  setCrawledRoots(roots: readonly Path[]): void {
    const previousRoots = this.#roots.map((root) => this.#pathUtils.normalToAbsolute(root));
    const newRootPrefixes = roots
      .filter((root) => !previousRoots.includes(root))
      .map((root) => this.#absoluteDirPrefix(this.#normalizePath(root)));
    if (this.#fallbackFilesystem != null && newRootPrefixes.length > 0) {
      const filledPaths = Array.from(this.pathsOutsideRoots(previousRoots)).filter((filePath) => {
        const absolutePath = this.#pathUtils.normalToAbsolute(filePath);
        return newRootPrefixes.some((prefix) => absolutePath.startsWith(prefix));
      });
      for (const filePath of filledPaths) {
        this.#removeNormalPath(filePath);
      }
    }
    this.#roots = roots.map((root) => this.#pathUtils.absoluteToNormal(root));
    this.#rootPattern = pathsToPattern(roots, this.#pathUtils);
  }

  /**
   * Canonical paths of all files and symlinks outside every given directory.
   * Does not visit the contents of any directory within one.
   */
  *pathsOutsideRoots(mixedRoots: readonly Path[]): Iterable<string> {
    const rootPrefixes = mixedRoots.map((root) =>
      this.#absoluteDirPrefix(this.#normalizePath(root))
    );
    yield* this.#pathsOutsideRoots(this.#rootNode, '', rootPrefixes);
  }

  /**
   * The absolute path of `mixedPath` with each symlink it passes through in
   * this file system resolved, whether or not the path itself exists here.
   * Segments beyond the first missing one are kept as given.
   */
  resolveSymlinks(mixedPath: Path): Path {
    const result = this.#lookupByNormalPath(this.#normalizePath(mixedPath), LOOKUP_OPTIONS);
    if (result.exists) {
      return this.#pathUtils.normalToAbsolute(result.canonicalPath);
    }
    return this.#pathUtils.normalToAbsolute(
      joinNormalPath(result.canonicalMissingPath, result.remainingPath)
    );
  }

  *#pathsOutsideRoots(
    node: DirectoryNode,
    prefix: string,
    rootPrefixes: readonly string[]
  ): Iterable<string> {
    for (const [name, child] of node) {
      if (child == null) {
        continue;
      }
      const childPath = joinNormalPath(prefix, name);
      if (name === '..' && isDirectory(child)) {
        // Past the top of a Windows drive, '..' holds the other drives, which
        // a root containing its own path does not contain.
        yield* this.#pathsOutsideRoots(child, childPath, rootPrefixes);
        continue;
      }
      const childPrefix = this.#absoluteDirPrefix(childPath);
      if (rootPrefixes.some((root) => childPrefix.startsWith(root))) {
        continue;
      }
      if (!isDirectory(child)) {
        yield childPath;
      } else if (rootPrefixes.some((root) => root.startsWith(childPrefix))) {
        yield* this.#pathsOutsideRoots(child, childPath, rootPrefixes);
      } else {
        for (const { canonicalPath } of this.#metadataIterator(
          child,
          { includeNodeModules: true, includeSymlinks: true },
          childPath
        )) {
          yield canonicalPath;
        }
      }
    }
  }

  // The absolute path of a normal path, with a trailing separator.
  #absoluteDirPrefix(normalPath: string): string {
    const absolutePath = this.#pathUtils.normalToAbsolute(normalPath);
    return absolutePath.endsWith(path.sep) ? absolutePath : absolutePath + path.sep;
  }

  getSize(mixedPath: Path): number | null | undefined {
    const fileMetadata = this.#getFileData(mixedPath);
    return (fileMetadata && fileMetadata[H.SIZE]) ?? null;
  }

  getDifference(
    files: FileData,
    options?: Readonly<{
      // Only consider files under this normal subdirectory when computing
      // removedFiles. If not provided, all files in the file system are
      // considered.
      subpath?: string;
    }>
  ): {
    changedFiles: FileData;
    removedFiles: Set<string>;
    filesToStat: Map<string, number>;
  } {
    const changedFiles: FileData = new Map(files);
    const removedFiles: Set<string> = new Set();
    const filesToStat: Map<string, number> = new Map();
    const subpath = options?.subpath;

    // If a subpath is specified, start iteration from that node
    let rootNode: DirectoryNode = this.#rootNode;
    let prefix: string = '';
    if (subpath === '') {
      // '..' holds files outside rootDir, which are not under this subpath
      rootNode = new Map([...this.#rootNode].filter(([name]) => name !== '..'));
    } else if (subpath != null) {
      const lookupResult = this.#lookupByNormalPath(subpath, LOOKUP_OPTIONS_NO_FOLLOW_LEAF);
      if (!lookupResult.exists) {
        // Directory doesn't exist, nothing to compare - all files are new
        return { changedFiles, removedFiles, filesToStat };
      }
      if (!isDirectory(lookupResult.node)) {
        // A file or symlink has been replaced by this directory, so it is
        // removed and everything under the directory is new.
        removedFiles.add(lookupResult.canonicalPath);
        return { changedFiles, removedFiles, filesToStat };
      }
      rootNode = lookupResult.node;
      prefix = lookupResult.canonicalPath;
    }

    for (const { canonicalPath, metadata } of this.#metadataIterator(
      rootNode,
      {
        includeNodeModules: true,
        includeSymlinks: true,
      },
      prefix
    )) {
      const newMetadata = files.get(canonicalPath);
      if (newMetadata) {
        if (isRegularFile(newMetadata) !== isRegularFile(metadata)) {
          // Types differ, file has changed
          continue;
        }
        if (
          newMetadata[H.MTIME] != null &&
          // TODO: Remove when mtime is null if not populated
          newMetadata[H.MTIME] !== 0 &&
          newMetadata[H.MTIME] === metadata[H.MTIME]
        ) {
          // Types and modified time match - not changed.
          changedFiles.delete(canonicalPath);
        } else if (
          isRegularFile(metadata) &&
          newMetadata[H.MTIME] == null &&
          metadata[H.MTIME] == null
        ) {
          // A regular file not stat'd before or now, so nothing could be
          // stale (see `FileMetadata`).
          changedFiles.delete(canonicalPath);
        } else if (
          newMetadata[H.SHA1] != null &&
          newMetadata[H.SHA1] === metadata[H.SHA1] &&
          metadata[H.VISITED] === 1
        ) {
          // Content matches - update modified time but don't revisit
          const updatedMetadata = [...metadata] as FileMetadata;
          updatedMetadata[H.MTIME] = newMetadata[H.MTIME];
          changedFiles.set(canonicalPath, updatedMetadata);
        } else if (
          isRegularFile(metadata) &&
          newMetadata[H.MTIME] == null &&
          metadata[H.MTIME] != null
        ) {
          // Stat'd before but not now, so it may be unmodified.
          filesToStat.set(canonicalPath, metadata[H.MTIME]!);
        }
      } else {
        removedFiles.add(canonicalPath);
      }
    }
    return {
      changedFiles,
      removedFiles,
      filesToStat,
    };
  }

  getSha1(mixedPath: Path): string | null | undefined {
    const fileMetadata = this.#getFileData(mixedPath);
    return (fileMetadata && fileMetadata[H.SHA1]) ?? null;
  }

  async getOrComputeSha1(
    mixedPath: Path
  ): Promise<{ sha1: string; content?: Buffer } | null | undefined> {
    const normalPath = this.#normalizePath(mixedPath);
    const result = this.#lookupByNormalPath(normalPath, LOOKUP_OPTIONS);
    if (!result.exists || isDirectory(result.node)) {
      return null;
    }
    const { canonicalPath, node: fileMetadata } = result;

    // Empty strings
    const existing = fileMetadata[H.SHA1];
    if (existing != null && existing.length > 0) {
      return { sha1: existing };
    }

    // Mutate the metadata we first retrieved. This may be orphaned or about
    // to be overwritten if the file changes while we are processing it -
    // by only mutating the original metadata, we don't risk caching a stale
    // SHA-1 after a change event.
    const maybeContent = await this.#processFile(canonicalPath, fileMetadata, {
      computeSha1: true,
    });
    const sha1 = fileMetadata[H.SHA1];
    invariant(
      sha1 != null && sha1.length > 0,
      "File processing didn't populate a SHA-1 hash for %s",
      canonicalPath
    );

    return maybeContent
      ? {
          content: maybeContent,
          sha1,
        }
      : { sha1 };
  }

  exists(mixedPath: Path): boolean {
    const result = this.#getFileData(mixedPath);
    return result != null;
  }

  lookup(mixedPath: Path, observations?: Observations | null | undefined): LookupResult {
    const normalPath = this.#normalizePath(mixedPath);
    const result = this.#lookupByNormalPath(
      normalPath,
      observations == null ? LOOKUP_OPTIONS : { ...LOOKUP_OPTIONS, observations }
    );
    if (!result.exists) {
      if (observations) {
        this.#observeMissing(observations, result.canonicalMissingPath, result.remainingPath);
      }
      return {
        exists: false,
        canonicalMissingPath: result.canonicalMissingPath,
        remainingPath: result.remainingPath,
      };
    }
    const { canonicalPath, node } = result;
    if (observations) {
      observations.existence.add(canonicalPath);
    }
    const realPath = this.#pathUtils.normalToAbsolute(canonicalPath);
    if (isDirectory(node)) {
      return { exists: true, canonicalPath, realPath, type: 'd' };
    }
    invariant(
      isRegularFile(node),
      'lookup follows symlinks, so should never return one (%s -> %s)',
      mixedPath,
      canonicalPath
    );
    return { exists: true, canonicalPath, realPath, type: 'f', metadata: node };
  }

  getAllFiles(): Path[] {
    return Array.from(
      this.metadataIterator({
        includeNodeModules: true,
        includeSymlinks: false,
      }),
      ({ canonicalPath }) => this.#pathUtils.normalToAbsolute(canonicalPath)
    );
  }

  linkStats(mixedPath: Path): FileStats | null | undefined {
    const fileMetadata = this.#getFileData(mixedPath, LOOKUP_OPTIONS_NO_FOLLOW_LEAF);
    if (fileMetadata == null) {
      return null;
    }
    const fileType = isRegularFile(fileMetadata) ? 'f' : 'l';
    return {
      fileType,
      modifiedTime: fileMetadata[H.MTIME],
      size: fileMetadata[H.SIZE],
    };
  }

  /**
   * Given a search context, return a list of file paths matching the query.
   * The query matches against normalized paths which start with `./`,
   * for example: `a/b.js` -> `./a/b.js`
   */
  *matchFiles(
    opts: MatchFilesOptions,
    observations?: Observations | null | undefined
  ): Iterable<Path> {
    const {
      filter = null,
      filterCompareAbsolute = false,
      filterComparePosix = false,
      follow = false,
      recursive = true,
      rootDir = null,
    } = opts;
    const normalRoot = rootDir == null ? '' : this.#normalizePath(rootDir);
    const contextRootResult = this.#lookupByNormalPath(
      normalRoot,
      observations == null ? LOOKUP_OPTIONS : { ...LOOKUP_OPTIONS, observations }
    );
    if (!contextRootResult.exists) {
      if (observations) {
        observations.existence.add(contextRootResult.canonicalMissingPath);
      }
      return;
    }
    const { ancestorOfRootIdx, canonicalPath: rootRealPath, node: contextRoot } = contextRootResult;
    if (!isDirectory(contextRoot)) {
      if (observations) {
        observations.existence.add(rootRealPath);
      }
      return;
    }
    const contextRootAbsolutePath =
      rootRealPath === '' ? this.#rootDir : path.join(this.#rootDir, rootRealPath);

    const prefix = filterComparePosix ? './' : '.' + path.sep;

    const contextRootAbsolutePathForComparison =
      filterComparePosix && path.sep !== '/'
        ? contextRootAbsolutePath.replaceAll(path.sep, '/')
        : contextRootAbsolutePath;

    for (const relativePathForComparison of this.#pathIterator(contextRoot, ancestorOfRootIdx, {
      alwaysYieldPosix: filterComparePosix,
      canonicalPathOfRoot: rootRealPath,
      follow,
      observations,
      recursive,
      subtreeOnly: rootDir != null,
    })) {
      if (
        filter == null ||
        filter.test(
          // NOTE(EvanBacon): Ensure files start with `./` for matching purposes
          // this ensures packages work across Metro and Webpack (ex: Storybook for React DOM / React Native).
          // `a/b.js` -> `./a/b.js`
          filterCompareAbsolute === true
            ? path.join(contextRootAbsolutePathForComparison, relativePathForComparison)
            : prefix + relativePathForComparison
        )
      ) {
        const relativePath =
          filterComparePosix === true && path.sep !== '/'
            ? relativePathForComparison.replaceAll('/', path.sep)
            : relativePathForComparison;

        yield path.join(contextRootAbsolutePath, relativePath);
      }
    }
  }

  addOrModify(mixedPath: Path, metadata: FileMetadata, changeListener?: FileSystemListener): void {
    const normalPath = this.#normalizePath(mixedPath);
    // path.dirname gives '.' for a file in the root, whose normal path is ''.
    const normalDirname = path.dirname(normalPath);
    // Walk the tree to find the *real* path of the parent node, creating
    // directories as we need.
    const parentDirNode = this.#lookupByNormalPath(normalDirname === '.' ? '' : normalDirname, {
      ...LOOKUP_OPTIONS,
      changeListener,
      makeDirectories: true,
    });
    if (!parentDirNode.exists) {
      throw new Error(`TreeFS: Failed to make parent directory entry for ${mixedPath}`);
    }
    const { normalPath: canonicalPath } = this.#pathUtils.joinNormalToRelative(
      parentDirNode.canonicalPath,
      path.basename(normalPath)
    );
    this.bulkAddOrModify(new Map([[canonicalPath, metadata]]), changeListener);
  }

  bulkAddOrModify(addedOrModifiedFiles: FileData, changeListener?: FileSystemListener): void {
    // Optimisation: Bulk FileData are typically clustered by directory, so we
    // optimise for that case by remembering the last directory we looked up.
    // Experiments with large result sets show this to be significantly (~30%)
    // faster than caching all lookups in a Map, and 70% faster than no cache.
    let lastDir: string | null | undefined;
    let directoryNode: DirectoryNode | undefined;

    const directoryOptions: LookupOptions = {
      ...LOOKUP_OPTIONS_NO_FOLLOW_LEAF,
      changeListener,
      makeDirectories: true,
    };

    for (const [normalPath, metadata] of addedOrModifiedFiles) {
      const lastSepIdx = normalPath.lastIndexOf(path.sep);
      const dirname = lastSepIdx === -1 ? '' : normalPath.slice(0, lastSepIdx);
      const basename = lastSepIdx === -1 ? normalPath : normalPath.slice(lastSepIdx + 1);

      if (directoryNode == null || dirname !== lastDir) {
        const lookup = this.#lookupByNormalPath(dirname, directoryOptions);
        if (!lookup.exists) {
          // This should only be possible if the input is non-real and
          // lookup hits a broken symlink.
          throw new Error(
            `TreeFS: Unexpected error adding ${normalPath}.\nMissing: ` +
              lookup.canonicalMissingPath
          );
        }
        if (!isDirectory(lookup.node)) {
          throw new Error(
            `TreeFS: Could not add directory ${dirname}, adding ${normalPath}. ` +
              `${dirname} already exists in the file map as a file.`
          );
        }
        lastDir = dirname;
        directoryNode = lookup.node;
      }
      if (changeListener != null) {
        const existingNode = directoryNode.get(basename);
        if (existingNode != null) {
          invariant(
            !isDirectory(existingNode),
            'Detected addition or modification of file %s, but it is tracked as a non-empty directory',
            normalPath
          );
          // File already exists - this is a modification
          changeListener.fileModified(normalPath, existingNode, metadata);
        } else {
          // New file
          changeListener.fileAdded(normalPath, metadata);
        }
      }
      directoryNode.set(basename, metadata);
    }
  }

  remove(mixedPath: Path, changeListener?: FileSystemListener): void {
    const normalPath = this.#normalizePath(mixedPath);
    this.#removeNormalPath(normalPath, changeListener);
  }

  #removeNormalPath(normalPath: string, changeListener?: FileSystemListener): void {
    const result = this.#lookupByNormalPath(normalPath, LOOKUP_OPTIONS_NO_FOLLOW_LEAF);
    if (!result.exists) {
      return;
    }
    const { parentNode, canonicalPath, node } = result;

    if (isDirectory(node) && node.size > 0) {
      for (const basename of node.keys()) {
        this.#removeNormalPath(canonicalPath + path.sep + basename, changeListener);
      }
      // Removing the last file will delete this directory
      return;
    }
    if (parentNode != null) {
      if (changeListener != null) {
        if (isDirectory(node)) {
          changeListener.directoryRemoved(canonicalPath);
        } else {
          changeListener.fileRemoved(canonicalPath, node);
        }
      }
      parentNode.delete(path.basename(canonicalPath));
      if (parentNode.size === 0 && parentNode !== this.#rootNode) {
        // NB: This isn't the most efficient algorithm - in the case of
        // removing the last file in a deep hierarchy it's O(depth^2), but
        // that's not expected to be a case common enough to justify
        // implementation complexity, or slowing down more common uses of
        // _lookupByNormalPath.
        this.#removeNormalPath(path.dirname(canonicalPath), changeListener);
      }
    }
  }

  /**
   * The core traversal algorithm of TreeFS - takes a normal path and traverses
   * through a tree of maps keyed on path segments, returning the node,
   * canonical path, and other metadata if successful, or the first missing
   * segment otherwise.
   *
   * When a symlink is encountered, we set a new target of the symlink's
   * normalised target path plus the remainder of the original target path. In
   * this way, the eventual target path in a successful lookup has all symlinks
   * resolved, and gives us the real path "for free". Similarly if a traversal
   * fails, we automatically have the real path of the first non-existent node.
   *
   * Note that this code is extremely hot during resolution, being the most
   * expensive part of a file existence check. Benchmark any modifications!
   */
  #lookupByNormalPath(
    requestedNormalPath: string,
    opts: LookupOptions
  ):
    | {
        ancestorOfRootIdx: number | null | undefined;
        canonicalPath: string;
        exists: true;
        node: MixedNode;
        parentNode: DirectoryNode;
      }
    | {
        ancestorOfRootIdx: number | null | undefined;
        canonicalPath: string;
        exists: true;
        node: DirectoryNode;
        parentNode: null;
      }
    | {
        canonicalMissingPath: string;
        missingSegmentName: string;
        // The normal path following the missing segment, or '' if none.
        remainingPath: string;
        // Where, in canonicalMissingPath followed by remainingPath, ancestors
        // start to be collected (see unseenPathFromIdx below).
        unseenPathFromIdx: number;
        exists: false;
      } {
    // We'll update the target if we hit a symlink.
    let targetNormalPath = requestedNormalPath;
    let followedSymlinks = 0;
    // Pointer to the first character of the current path segment in
    // targetNormalPath.
    let fromIdx = opts.start?.pathIdx ?? 0;
    // The parent of the current segment.
    let parentNode = opts.start?.node ?? this.#rootNode;
    // If a returned node is (an ancestor of) the root, this is the number of
    // levels below the root, i.e. '' is 0, '..' is 1, '../..' is 2, otherwise
    // null.
    let ancestorOfRootIdx: number | null | undefined = opts.start?.ancestorOfRootIdx ?? 0;

    const { collectAncestors, changeListener } = opts;

    // Used only when collecting ancestors, to avoid double-counting nodes and
    // paths when traversing a symlink takes us back to rootNode and out again.
    // This tracks the first character of the first segment not already
    // collected.
    let unseenPathFromIdx = 0;

    while (targetNormalPath.length > fromIdx) {
      const nextSepIdx = targetNormalPath.indexOf(path.sep, fromIdx);
      const isLastSegment = nextSepIdx === -1;
      const segmentName = isLastSegment
        ? targetNormalPath.slice(fromIdx)
        : targetNormalPath.slice(fromIdx, nextSepIdx);
      const isUnseen = fromIdx >= unseenPathFromIdx;
      fromIdx = !isLastSegment ? nextSepIdx + 1 : targetNormalPath.length;

      if (segmentName === '.') {
        continue;
      }

      let segmentNode: MixedNode | null | undefined = parentNode.get(segmentName);

      // In normal paths all indirections are at the prefix, so we are at the
      // nth ancestor of the root iff the path so far is n '..' segments.
      if (segmentName === '..' && ancestorOfRootIdx != null) {
        ancestorOfRootIdx++;
      } else if (segmentNode != null) {
        ancestorOfRootIdx = null;
      }

      if (segmentNode == null) {
        if (opts.makeDirectories !== true && segmentName !== '..') {
          if (this.#fallbackFilesystem != null) {
            const parentEnd = isLastSegment
              ? fromIdx - segmentName.length - 1
              : fromIdx - segmentName.length - 2;
            const parentCanonicalPath = parentEnd > 0 ? targetNormalPath.slice(0, parentEnd) : '';
            segmentNode = this.#populateFromFilesystem(
              parentNode,
              segmentName,
              parentCanonicalPath,
              followedSymlinks > 0
            );
            if (segmentNode != null) {
              ancestorOfRootIdx = null;
            }
          }

          if (segmentNode == null) {
            return {
              canonicalMissingPath: isLastSegment
                ? targetNormalPath
                : targetNormalPath.slice(0, fromIdx - 1),
              exists: false,
              missingSegmentName: segmentName,
              remainingPath: targetNormalPath.slice(fromIdx),
              unseenPathFromIdx,
            };
          }
        }
        if (segmentNode == null) {
          segmentNode = new Map();
          if (opts.makeDirectories === true) {
            if (changeListener != null) {
              const canonicalPath = isLastSegment
                ? targetNormalPath
                : targetNormalPath.slice(0, fromIdx - 1);
              changeListener.directoryAdded(canonicalPath);
            }
            parentNode.set(segmentName, segmentNode);
          } else if (this.#fallbackFilesystem != null) {
            parentNode.set(segmentName, segmentNode);
          }
        }
      }

      // We are done if...
      if (
        // ...at a directory node and the only subsequent character is `/`, or
        (nextSepIdx === targetNormalPath.length - 1 && isDirectory(segmentNode)) ||
        // there are no subsequent `/`, and this node is anything but a symlink
        // we're required to resolve due to followLeaf.
        (isLastSegment &&
          (isDirectory(segmentNode) || isRegularFile(segmentNode) || opts.followLeaf === false))
      ) {
        return {
          ancestorOfRootIdx,
          canonicalPath: isLastSegment ? targetNormalPath : targetNormalPath.slice(0, -1), // remove trailing `/`
          exists: true,
          node: segmentNode,
          parentNode,
        };
      }

      // If the next node is a directory, go into it
      if (isDirectory(segmentNode)) {
        parentNode = segmentNode;
        if (collectAncestors && isUnseen) {
          const currentPath = isLastSegment
            ? targetNormalPath
            : targetNormalPath.slice(0, fromIdx - 1);
          collectAncestors.push({
            ancestorOfRootIdx,
            node: segmentNode,
            normalPath: currentPath,
            segmentName,
          });
        }
      } else {
        const currentPath = isLastSegment
          ? targetNormalPath
          : targetNormalPath.slice(0, fromIdx - 1);

        if (isRegularFile(segmentNode)) {
          // Regular file in a directory path
          return {
            canonicalMissingPath: currentPath,
            exists: false,
            missingSegmentName: segmentName,
            remainingPath: targetNormalPath.slice(fromIdx),
            unseenPathFromIdx,
          };
        }

        // Symlink in a directory path. Targets are stored already lexically
        // resolved to a normal path, with POSIX separators so that the
        // snapshot is portable between operating systems.
        const normalSymlinkTarget = this.#resolveSymlinkTargetToNormalPath(segmentNode);
        if (normalSymlinkTarget == null) {
          return {
            canonicalMissingPath: currentPath,
            exists: false,
            missingSegmentName: segmentName,
            remainingPath: targetNormalPath.slice(fromIdx),
            unseenPathFromIdx,
          };
        }
        if (opts.observations) {
          opts.observations.content.add(currentPath);
        }

        const remainingTargetPath = isLastSegment ? '' : targetNormalPath.slice(fromIdx);
        const uncollectedTailLength = targetNormalPath.length - unseenPathFromIdx;

        // Append any subsequent path segments to the symlink target, and reset
        // with our new target.
        const joinedResult = this.#pathUtils.joinNormalToRelative(
          normalSymlinkTarget,
          remainingTargetPath
        );

        targetNormalPath = joinedResult.normalPath;

        // A symlink passed through on the way to an earlier symlink's target
        // is no segment of the input path, and nor are the segments after it
        // up to the uncollected tail, so the special cases below skip them.
        let skippedSegments = 0;
        if (!isUnseen) {
          skippedSegments = 1;
          if (joinedResult.collapsedSegments > 0) {
            const headLength = remainingTargetPath.length - uncollectedTailLength;
            for (
              let sepIdx = remainingTargetPath.indexOf(path.sep);
              sepIdx !== -1 && sepIdx < headLength;
              sepIdx = remainingTargetPath.indexOf(path.sep, sepIdx + 1)
            ) {
              skippedSegments++;
            }
          }
        }

        // Two special cases (covered by unit tests):
        //
        // If the symlink target is the root, the root should be a counted as
        // an ancestor. We'd otherwise miss counting it because we normally
        // push new ancestors only when entering a directory.
        //
        // If the symlink target is an ancestor of the root *and* joining it
        // with the remaining path results in collapsing segments, e.g:
        // '../..' + 'parentofroot/root/foo.js' = 'foo.js', then we must add
        // the target and each ancestor collapsed into, i.e. grandparentofroot,
        // parentofroot and root, as ancestors.
        if (
          collectAncestors &&
          !isLastSegment &&
          // No-op optimisation to bail out the common case of nothing to do.
          (normalSymlinkTarget === '' || joinedResult.collapsedSegments > 0)
        ) {
          // The target is '..' repeated this many times.
          const targetDepth = normalSymlinkTarget === '' ? 0 : (normalSymlinkTarget.length + 1) / 3;
          let node: MixedNode = this.#rootNode;
          let collapsedPath = '';
          const reverseAncestors = [];
          for (
            let i = 0;
            i <= targetDepth - skippedSegments && /* for Flow, always true: */ isDirectory(node);
            i++
          ) {
            if (i >= targetDepth - joinedResult.collapsedSegments) {
              reverseAncestors.push({
                ancestorOfRootIdx: i,
                node,
                normalPath: collapsedPath,
                segmentName: this.#pathUtils.getBasenameOfNthAncestor(i),
              });
            }
            node = node.get('..') ?? new Map();
            collapsedPath = collapsedPath === '' ? '..' : collapsedPath + path.sep + '..';
          }
          /* $FlowFixMe[incompatible-type] Natural Inference rollout. See
           * https://fburl.com/gdoc/y8dn025u */
          collectAncestors.push(...reverseAncestors.reverse());
        }

        // For the purpose of collecting ancestors: Ignore the traversal to
        // the symlink target, and start collecting ancestors only from the
        // target itself (i.e. the basename of the normal target path) onwards,
        // or, if segments collapsed, from the first that didn't. Each
        // collapsed segment beyond the first removed a '../' before that.
        // If this symlink was passed through and no segment of the
        // uncollected tail collapsed, continue from where the tail now starts.
        unseenPathFromIdx =
          joinedResult.collapsedSegments < skippedSegments
            ? targetNormalPath.length - uncollectedTailLength
            : normalSymlinkTarget.lastIndexOf(path.sep) +
              1 -
              3 * Math.max(0, joinedResult.collapsedSegments - 1);

        if (++followedSymlinks > MAX_SYMLINK_FOLLOWS) {
          return {
            canonicalMissingPath: targetNormalPath,
            exists: false,
            missingSegmentName: segmentName,
            remainingPath: '',
            unseenPathFromIdx,
          };
        }
        fromIdx = 0;
        parentNode = this.#rootNode;
        ancestorOfRootIdx = 0;
      }
    }
    invariant(parentNode === this.#rootNode, 'Unexpectedly escaped traversal');
    return {
      ancestorOfRootIdx: 0,
      canonicalPath: targetNormalPath,
      exists: true,
      node: this.#rootNode,
      parentNode: null,
    };
  }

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
   * Each candidate is checked from its own node: a subpath that is a single
   * path segment, such as `package.json`, with one map lookup, and a deeper
   * subpath by traversing only the subpath.
   *
   * If `observations` is given, records the canonical paths this result
   * depends upon.
   *
   * Useful for finding the closest package scope (subpath: package.json,
   * type f, breakOnSegment: node_modules) or closest potential package root
   * (subpath: node_modules/pkg, type: d) in Node.js resolution.
   */
  hierarchicalLookup(
    mixedStartPath: string,
    subpath: string,
    opts: {
      breakOnSegment: string | null | undefined;
      subpathType: 'f' | 'd';
    },
    observations?: Observations | null | undefined
  ):
    | {
        absolutePath: string;
        containerRelativePath: string;
      }
    | null
    | undefined {
    // Only a single path segment (e.g. `package.json`, but not
    // `node_modules/pkg`) can be looked up on a candidate's own node.
    const isBasename =
      subpath !== '' && subpath !== '.' && subpath !== '..' && !subpath.includes(path.sep);
    const ancestorsOfInput: {
      ancestorOfRootIdx: number | null | undefined;
      node: DirectoryNode;
      normalPath: string;
      segmentName: string;
    }[] = [];
    const normalPath = this.#normalizePath(mixedStartPath);
    const closestLookup = this.#lookupByNormalPath(normalPath, {
      ...LOOKUP_OPTIONS,
      collectAncestors: ancestorsOfInput,
      observations,
    });

    if (closestLookup.exists && isDirectory(closestLookup.node)) {
      const maybeAbsolutePathMatch = this.#checkCandidateHasSubpath(
        closestLookup.canonicalPath,
        subpath,
        opts.subpathType,
        observations,
        {
          ancestorOfRootIdx: closestLookup.ancestorOfRootIdx,
          node: closestLookup.node,
        },
        isBasename
      );
      if (maybeAbsolutePathMatch != null) {
        return {
          absolutePath: maybeAbsolutePathMatch,
          containerRelativePath: '',
        };
      }
    } else if (closestLookup.exists) {
      observations?.existence.add(closestLookup.canonicalPath);
    } else {
      const breakEnd =
        opts.breakOnSegment == null
          ? -1
          : missingParentSegmentEnd(closestLookup, opts.breakOnSegment);
      if (observations) {
        this.#observeMissing(
          observations,
          closestLookup.canonicalMissingPath,
          closestLookup.remainingPath,
          {
            fromIdx: Math.max(closestLookup.unseenPathFromIdx, breakEnd),
            subpath,
          }
        );
      }
      if (breakEnd !== -1) {
        return null;
      }
    }

    // Let the "common root" be the nearest common ancestor of this.rootDir
    // and the input path. We'll look for a match in two stages:
    // 1. Every collected ancestor of the input path, from nearest to furthest,
    //    that is a descendent of the common root
    // 2. The common root, and its ancestors.
    let commonRoot = this.#rootNode;
    let commonRootDepth = 0;
    // Collected ancestors start with any ancestors of the root, one for each
    // leading segment of the input path that resolves to one.
    let firstDescendantIdx = 0;

    // Collected ancestors do not include the lookup result itself, so go one
    // further if the input path is itself a root ancestor.
    let startIsCommonRoot = false;
    if (closestLookup.exists && closestLookup.ancestorOfRootIdx != null) {
      startIsCommonRoot = true;
      commonRootDepth = closestLookup.ancestorOfRootIdx;
      invariant(isDirectory(closestLookup.node), 'ancestors of the root must be directories');
      commonRoot = closestLookup.node;
      firstDescendantIdx = commonRootDepth;
    } else {
      // Establish the common root by counting the '..' segments at the start
      // of the collected ancestors.
      for (const ancestor of ancestorsOfInput) {
        if (ancestor.ancestorOfRootIdx == null) {
          break;
        }
        commonRootDepth = ancestor.ancestorOfRootIdx;
        commonRoot = ancestor.node;
        firstDescendantIdx++;
      }
    }

    // Ancestors of the root up to the filesystem root exist on disk. On
    // Windows, the '..' of a drive's root holds the other drives, which is not
    // a directory on disk.
    const filesystemRootDepth = this.#pathUtils.getDepth();

    // Phase 1: Consider descendenants of the common root, from deepest to
    // shallowest.
    for (
      let candidateIdx = ancestorsOfInput.length - 1;
      candidateIdx >= firstDescendantIdx;
      --candidateIdx
    ) {
      const candidate = ancestorsOfInput[candidateIdx]!;
      if (candidate.segmentName === opts.breakOnSegment) {
        return null;
      }
      if ((candidate.ancestorOfRootIdx ?? 0) > filesystemRootDepth) {
        continue;
      }
      const maybeAbsolutePathMatch = this.#checkCandidateHasSubpath(
        candidate.normalPath,
        subpath,
        opts.subpathType,
        observations,
        candidate,
        isBasename
      );
      if (maybeAbsolutePathMatch != null) {
        // Determine the input path relative to the current candidate. Note
        // that the candidate path will always be canonical (real), whereas the
        // input may contain symlinks, so the candidate is not necessarily a
        // prefix of the input. Use the fact that each remaining candidate
        // corresponds to a leading segment of the input normal path, and
        // discard the first candidateIdx + 1 segments of the input path.
        //
        // The next 5 lines are equivalent to (but faster than)
        // normalPath.split('/').slice(candidateIdx + 1).join('/').
        let prefixLength = -1;
        for (let i = 0; i <= candidateIdx; i++) {
          prefixLength = normalPath.indexOf(path.sep, prefixLength + 1);
        }
        const containerRelativePath = normalPath.slice(prefixLength + 1);
        return {
          absolutePath: maybeAbsolutePathMatch,
          containerRelativePath,
        };
      }
    }

    // Phase 2: Consider the common root and its ancestors

    // This will be '', '..', '../..', etc.
    let candidateNormalPath =
      commonRootDepth > 0 ? '..' + (path.sep + '..').repeat(commonRootDepth - 1) : '';
    // The input path below the common root, i.e. after the leading segments
    // that resolve to it and its ancestors, or '' if it is the common root.
    let remainingNormalPath = startIsCommonRoot ? '' : normalPath;
    if (!startIsCommonRoot && firstDescendantIdx > 0) {
      let prefixLength = -1;
      for (let i = 0; i < firstDescendantIdx; i++) {
        prefixLength = normalPath.indexOf(path.sep, prefixLength + 1);
      }
      remainingNormalPath = normalPath.slice(prefixLength + 1);
    }

    // An ancestor of the root with no node (no file beneath it is in the tree)
    // is checked as an empty directory, as in lookup.
    let nextNode: MixedNode | null | undefined = commonRoot;
    let depthBelowCommonRoot = 0;

    while (isDirectory(nextNode) && commonRootDepth + depthBelowCommonRoot <= filesystemRootDepth) {
      const maybeAbsolutePathMatch = this.#checkCandidateHasSubpath(
        candidateNormalPath,
        subpath,
        opts.subpathType,
        observations,
        {
          ancestorOfRootIdx: commonRootDepth + depthBelowCommonRoot,
          node: nextNode,
        },
        isBasename
      );
      if (maybeAbsolutePathMatch != null) {
        const rootDirParts = this.#pathUtils.getParts();
        const relativeParts =
          depthBelowCommonRoot > 0
            ? rootDirParts.slice(
                -(depthBelowCommonRoot + commonRootDepth),
                commonRootDepth > 0 ? -commonRootDepth : undefined
              )
            : [];
        if (remainingNormalPath !== '') {
          relativeParts.push(remainingNormalPath);
        }
        return {
          absolutePath: maybeAbsolutePathMatch,
          containerRelativePath: relativeParts.join(path.sep),
        };
      }
      depthBelowCommonRoot++;
      candidateNormalPath =
        candidateNormalPath === '' ? '..' : candidateNormalPath + path.sep + '..';
      let parentNode = nextNode.get('..');
      // NOTE(@robhogan): The on-demand filesystem holds only what has been
      // looked up, so a missing ancestor is added to the tree for the fallback
      // to fill and keep, as in lookups.
      if (
        parentNode == null &&
        this.#fallbackFilesystem != null &&
        commonRootDepth + depthBelowCommonRoot <= filesystemRootDepth
      ) {
        parentNode = new Map();
        nextNode.set('..', parentNode);
      }
      // Without a node, a subpath can match only by leading back down into the
      // tree, through a segment named as the root or one of its ancestors.
      // Otherwise, stop unless there are observations to record.
      if (
        parentNode == null &&
        observations == null &&
        !subpath.split(path.sep).some((segment) => this.#pathUtils.getParts().includes(segment))
      ) {
        return null;
      }
      nextNode = parentNode ?? new Map();
    }
    return null;
  }

  /**
   * Whether the real directory at `normalCandidatePath` has `subpath` of the
   * given type, returning the absolute real path of the match.
   *
   * `candidate` is the directory node at `normalCandidatePath`. When
   * `isBasename` and the candidate is the root or a descendant of it, the
   * child is checked with one map lookup. An ancestor of the root is
   * traversed instead, because its node does not hold the segment leading
   * back towards the root. Otherwise, traversal starts from the candidate.
   */
  #checkCandidateHasSubpath(
    normalCandidatePath: string,
    subpath: string,
    subpathType: 'f' | 'd',
    observations: Observations | null | undefined,
    candidate: {
      readonly ancestorOfRootIdx: number | null | undefined;
      readonly node: DirectoryNode;
    },
    isBasename: boolean
  ): string | null | undefined {
    if (isBasename && (candidate.ancestorOfRootIdx == null || candidate.ancestorOfRootIdx === 0)) {
      const childNode = candidate.node.get(subpath);
      // A symlink must be traversed to learn its type and real path, so only
      // a missing child, a directory or a regular file is answered here. An
      // unknown child may still be found by the fallback filesystem, but a
      // `null` one is known to be missing.
      if (
        childNode === null ||
        (childNode === undefined && this.#fallbackFilesystem == null) ||
        isDirectory(childNode) ||
        (childNode !== undefined && isRegularFile(childNode))
      ) {
        const isMatch = childNode != null && isDirectory(childNode) === (subpathType === 'd');
        if (!isMatch && observations == null) {
          return null;
        }
        const childNormalPath = joinNormalPath(normalCandidatePath, subpath);
        if (observations) {
          if (childNode != null) {
            observations.existence.add(childNormalPath);
          } else {
            this.#observeMissing(observations, childNormalPath, '');
          }
        }
        return isMatch ? this.#pathUtils.normalToAbsolute(childNormalPath) : null;
      }
    }
    const { normalPath: normalSubpath, collapsedSegments } = this.#pathUtils.joinNormalToRelative(
      normalCandidatePath,
      subpath
    );
    const lookupResult = this.#lookupByNormalPath(normalSubpath, {
      ...LOOKUP_OPTIONS,
      observations,
      // Traverse only the subpath, starting from the candidate node. If the
      // join collapsed segments (e.g. '..' + 'root/package.json'), the
      // candidate path is no longer a prefix, so start from the root.
      start:
        collapsedSegments === 0
          ? {
              ancestorOfRootIdx: candidate.ancestorOfRootIdx,
              node: candidate.node,
              pathIdx: normalCandidatePath === '' ? 0 : normalCandidatePath.length + 1,
            }
          : null,
    });
    if (
      lookupResult.exists &&
      // Should be a Map iff subpathType is directory
      isDirectory(lookupResult.node) === (subpathType === 'd')
    ) {
      if (observations) {
        observations.existence.add(lookupResult.canonicalPath);
      }
      return this.#pathUtils.normalToAbsolute(lookupResult.canonicalPath);
    } else if (observations) {
      if (lookupResult.exists) {
        observations.existence.add(lookupResult.canonicalPath);
      } else {
        this.#observeMissing(
          observations,
          lookupResult.canonicalMissingPath,
          lookupResult.remainingPath
        );
      }
    }
    return null;
  }

  *metadataIterator(opts: MetadataIteratorOptions): Generator<{
    baseName: string;
    canonicalPath: string;
    metadata: FileMetadata;
  }> {
    yield* this.#metadataIterator(this.#rootNode, opts);
  }

  // One generator with an explicit stack, because a generator per directory
  // level makes visiting every file several times slower.
  *#metadataIterator(
    rootNode: DirectoryNode,
    opts: Readonly<{ includeSymlinks: boolean; includeNodeModules: boolean }>,
    prefix: string = ''
  ): Iterable<{
    baseName: string;
    canonicalPath: string;
    metadata: FileMetadata;
  }> {
    const entriesStack = [rootNode.entries()];
    const prefixStack = [prefix];
    while (entriesStack.length > 0) {
      const next = entriesStack[entriesStack.length - 1]!.next();
      if (next.done === true) {
        entriesStack.pop();
        prefixStack.pop();
        continue;
      }
      const [name, node] = next.value;
      if (node == null) {
        continue;
      } else if (!opts.includeNodeModules && isDirectory(node) && name === 'node_modules') {
        continue;
      }
      const currentPrefix = prefixStack[prefixStack.length - 1];
      const prefixedName = currentPrefix === '' ? name : currentPrefix + path.sep + name;
      if (isDirectory(node)) {
        entriesStack.push(node.entries());
        prefixStack.push(prefixedName);
      } else if (isRegularFile(node) || opts.includeSymlinks) {
        yield { baseName: name, canonicalPath: prefixedName, metadata: node };
      }
    }
  }

  #normalizePath(relativeOrAbsolutePath: Path): string {
    return path.isAbsolute(relativeOrAbsolutePath)
      ? this.#pathUtils.absoluteToNormal(relativeOrAbsolutePath)
      : this.#pathUtils.relativeToNormal(relativeOrAbsolutePath);
  }

  // The nth ancestor of the root ('' is 0, '..' is 1, ...), reached through
  // the '..' entries that link each ancestor to the next. An ancestor with
  // nothing in the map has no entry, and is an empty directory, as in lookups.
  #getNthAncestorOfRoot(n: number): DirectoryNode {
    let node: MixedNode | null | undefined = this.#rootNode;
    for (let i = 0; i < n && isDirectory(node); i++) {
      node = node.get('..');
    }
    return isDirectory(node) ? node : new Map();
  }

  // An ancestor of the root does not hold the next ancestor down (or the root
  // itself) as an entry, so for the nth ancestor, the (n-1)th is yielded first,
  // under its basename.
  *#directoryNodeIterator(
    node: DirectoryNode,
    ancestorOfRootIdx: number | null | undefined,
    nextAncestorNode: DirectoryNode | null | undefined
  ): Generator<[string, MixedNode | null]> {
    if (ancestorOfRootIdx != null && ancestorOfRootIdx > 0 && nextAncestorNode != null) {
      yield [this.#pathUtils.getBasenameOfNthAncestor(ancestorOfRootIdx - 1), nextAncestorNode] as [
        string,
        MixedNode,
      ];
    }
    yield* node.entries();
  }

  /**
   * Enumerate paths under a given node, including symlinks and through
   * symlinks (if `follow` is enabled).
   */
  *#pathIterator(
    iterationRootNode: DirectoryNode,
    ancestorOfRootIdx: number | null | undefined,
    opts: Readonly<{
      alwaysYieldPosix: boolean;
      canonicalPathOfRoot: string;
      follow: boolean;
      // Records each directory enumerated as `content`, by canonical path,
      // and what each symlink resolved to.
      observations: Observations | null | undefined;
      recursive: boolean;
      subtreeOnly: boolean;
    }>,
    pathPrefix: string = '',
    followedLinks: ReadonlySet<FileMetadata> = new Set()
  ): Iterable<Path> {
    const pathSep = opts.alwaysYieldPosix ? '/' : path.sep;
    const { observations } = opts;
    const symlinkLookupOptions =
      observations == null ? LOOKUP_OPTIONS : { ...LOOKUP_OPTIONS, observations };
    // Symlinks are resolved from the canonical path of their directory. The
    // path where they were found differs when it passes through followed
    // symlinks, or re-enters the root from an ancestor ('..' + 'project/link').
    const makeFrame = (
      node: DirectoryNode,
      canonicalPath: string,
      nodeAncestorOfRootIdx: number | null | undefined,
      prefixWithSep: string,
      frameFollowedLinks: ReadonlySet<FileMetadata>
    ) => {
      // Optimization: We can attempt to eagerly populate directories we're visiting
      // if they're missing and not accessing a parent ('..'). A directory is read
      // from its canonical path, not the path where it was found, which may pass
      // through symlinks.
      if (
        this.#fallbackFilesystem != null &&
        node.size === 0 &&
        prefixWithSep !== '..' + pathSep &&
        !prefixWithSep.endsWith(pathSep + '..' + pathSep)
      ) {
        this.#populateDirFromFilesystem(node, canonicalPath, false, false);
      }
      if (observations) {
        observations.content.add(canonicalPath);
      }
      // Only the next ancestor down is itself an ancestor of the root. Every
      // other entry of an ancestor is not.
      const nextAncestorOfRootIdx =
        nodeAncestorOfRootIdx != null && nodeAncestorOfRootIdx > 0
          ? nodeAncestorOfRootIdx - 1
          : null;
      const nextAncestorNode =
        nextAncestorOfRootIdx != null ? this.#getNthAncestorOfRoot(nextAncestorOfRootIdx) : null;
      return {
        canonicalPath,
        entries: this.#directoryNodeIterator(node, nodeAncestorOfRootIdx, nextAncestorNode),
        nextAncestorNode,
        nextAncestorOfRootIdx,
        prefixWithSep,
        followedLinks: frameFollowedLinks,
      };
    };
    const stack = [
      makeFrame(
        iterationRootNode,
        opts.canonicalPathOfRoot,
        ancestorOfRootIdx,
        pathPrefix === '' ? '' : pathPrefix + pathSep,
        followedLinks
      ),
    ];
    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const next = frame.entries.next();
      if (next.done === true) {
        stack.pop();
        continue;
      }
      const [name, node] = next.value;
      if (node == null) {
        continue;
      }
      // With no rootDir, '..' entries list files outside the project root.
      // Inside a followed symlink they are skipped: those files are listed
      // anyway, and a path through one (e.g. 'link-to-root/..') can't be
      // joined lexically.
      if (name === '..' && (opts.subtreeOnly || frame.followedLinks.size > 0)) {
        continue;
      }

      const nodePath = frame.prefixWithSep + name;
      if (!isDirectory(node)) {
        if (isRegularFile(node)) {
          // regular file
          yield nodePath;
        } else {
          // symlink - look it up by its canonical path to resolve its target,
          // which may itself be a symlink.
          const resolved = this.#lookupByNormalPath(
            this.#pathUtils.joinNormalToRelative(frame.canonicalPath, name).normalPath,
            symlinkLookupOptions
          );
          if (!resolved.exists) {
            // Symlink goes nowhere, nothing to report.
            if (observations) {
              observations.existence.add(resolved.canonicalMissingPath);
            }
            continue;
          }
          if (observations) {
            observations.existence.add(resolved.canonicalPath);
          }
          const target = resolved.node;
          if (!isDirectory(target)) {
            // Symlink points to a file, just yield the path of the symlink.
            yield nodePath;
          } else if (opts.recursive && opts.follow && !frame.followedLinks.has(node)) {
            // Symlink points to a directory - iterate over its contents using
            // the path where we found the symlink as a prefix.
            stack.push(
              makeFrame(
                target,
                resolved.canonicalPath,
                resolved.ancestorOfRootIdx,
                nodePath + pathSep,
                new Set([...frame.followedLinks, node])
              )
            );
          }
        }
      } else if (opts.recursive) {
        // A '..' entry is always one level up, including past the top of a
        // Windows drive, where it holds the other drives and a join would stop.
        const canonicalPath =
          name !== '..'
            ? this.#pathUtils.joinNormalToRelative(frame.canonicalPath, name).normalPath
            : frame.canonicalPath === ''
              ? '..'
              : frame.canonicalPath + path.sep + '..';
        stack.push(
          makeFrame(
            node,
            canonicalPath,
            node === frame.nextAncestorNode ? frame.nextAncestorOfRootIdx : null,
            nodePath + pathSep,
            frame.followedLinks
          )
        );
      }
    }
  }

  #resolveSymlinkTargetToNormalPath(symlinkNode: FileMetadata): Path | null | undefined {
    const symlinkTarget = symlinkNode[H.SYMLINK];
    if (symlinkTarget === 0 || symlinkTarget == null) {
      // WARN: We shouldn't call this method on non-symlinks. Outside of tests
      // this condition shouldn't trigger. It's fine not to resolve a symlink if
      // it does trigger however
      return null;
    } else {
      invariant(typeof symlinkTarget === 'string', 'Expected symlink target to be populated.');
      return normalizePathSeparatorsToSystem(symlinkTarget);
    }
  }

  #getFileData(
    filePath: Path,
    opts: LookupOptions = LOOKUP_OPTIONS
  ): FileMetadata | null | undefined {
    const normalPath = this.#normalizePath(filePath);
    const result = this.#lookupByNormalPath(normalPath, opts);
    if (!result.exists || isDirectory(result.node)) {
      return null;
    }
    return result.node;
  }

  #cloneTree(root: DirectoryNode): DirectoryNode {
    const clone: DirectoryNode = new Map();
    for (const [name, node] of root) {
      if (isDirectory(node)) {
        clone.set(name, this.#cloneTree(node));
      } else {
        clone.set(name, node == null ? null : [...node]);
      }
    }
    return clone;
  }

  /**
   * Return a filtered view of the tree containing only content under watched
   * roots, sharing its nodes rather than copying them. The rest of the tree
   * was filled in by the fallback filesystem, including entries for paths it
   * found missing, and nothing watches it to keep it current between runs.
   *
   * Walk each root path from #rootNode, creating intermediate directory nodes
   * as needed, and reference the subtree at each root endpoint directly. Since
   * roots are non-overlapping, each contributes independently.
   */
  #treeUnderRoots(rootNode: DirectoryNode): DirectoryNode {
    function copyRootInto(normalRoot: string, source: DirectoryNode, clone: DirectoryNode): void {
      let currentSource = source;
      let currentClone = clone;
      let fromIdx = 0;

      while (fromIdx < normalRoot.length) {
        const nextSepIdx = normalRoot.indexOf(path.sep, fromIdx);
        const isLastSegment = nextSepIdx === -1;
        const seg = isLastSegment
          ? normalRoot.slice(fromIdx)
          : normalRoot.slice(fromIdx, nextSepIdx);
        fromIdx = isLastSegment ? normalRoot.length : nextSepIdx + 1;

        const sourceChild = currentSource.get(seg);
        if (sourceChild == null || !isDirectory(sourceChild)) {
          return;
        } else if (isLastSegment || fromIdx >= normalRoot.length) {
          currentClone.set(seg, sourceChild);
        } else {
          let cloneChild = currentClone.get(seg);
          if (cloneChild == null || !isDirectory(cloneChild)) {
            cloneChild = new Map();
            currentClone.set(seg, cloneChild);
          }
          currentSource = sourceChild;
          currentClone = cloneChild as DirectoryNode;
        }
      }
    }

    if (this.#roots.length === 0) {
      return rootNode;
    }
    const clone: DirectoryNode = new Map();
    for (const normalRoot of this.#roots) {
      if (normalRoot === '') {
        // Root is rootDir itself — include everything except '..'
        for (const [name, node] of rootNode) {
          if (node != null && name !== '..') {
            clone.set(name, node);
          }
        }
      } else {
        copyRootInto(normalRoot, rootNode, clone);
      }
    }
    return clone;
  }

  #isOutsideFallbackBoundary(canonicalPath: string, dirNode: DirectoryNode): boolean {
    // We allow any directory that's already been crawled
    if (isFallbackDir(dirNode)) {
      return false;
    }
    const maxDepth = this.#fallbackBoundaryDepth;
    return maxDepth != null && getAncestorOfRootIdx(canonicalPath) > maxDepth;
  }

  /**
   * Synchronously populate a missing tree node by querying the injected
   * fallback filesystem. The fallback returns tree-compatible nodes
   * (FileMetadata tuples or directory Maps) that are inserted directly.
   *
   * Accepts `wasFollowing` to allow traversal on symlinks that were followed.
   * If we're resolving a symlink target, we allow the lookup to escape the
   * fallback scope.
   *
   * Returns the newly created node, or null if the path doesn't exist on disk.
   */
  #populateFromFilesystem(
    parentNode: DirectoryNode,
    segmentName: string,
    parentCanonicalPath: string,
    wasFollowing: boolean
  ): MixedNode | null {
    const fallback = this.#fallbackFilesystem;
    if (fallback == null) {
      return null;
    }
    // A symlink traversal (wasFollowing) or a parent created by the fallback
    // (isFallbackDir) lets us skip the boundary check.
    const childCanonicalPath =
      parentCanonicalPath === '' ? segmentName : parentCanonicalPath + path.sep + segmentName;
    if (
      this.#rootPattern?.test(childCanonicalPath + path.sep) ||
      (!wasFollowing && this.#isOutsideFallbackBoundary(childCanonicalPath, parentNode))
    ) {
      return null;
    } else if (parentCanonicalPath !== '' && shouldFallbackCrawlDir(parentCanonicalPath)) {
      this.#populateDirFromFilesystem(parentNode, parentCanonicalPath, true, wasFollowing);
      return parentNode.get(segmentName) ?? null;
    } else if (parentNode.has(segmentName)) {
      return parentNode.get(segmentName) ?? null;
    } else {
      const parentAbsolute = this.#pathUtils.normalToAbsolute(parentCanonicalPath);
      const absolutePath = parentAbsolute + path.sep + segmentName;
      const node = fallback.lookup(childCanonicalPath, absolutePath, parentNode.get(segmentName));
      parentNode.set(segmentName, node);
      return node;
    }
  }

  /**
   * Populate an existing (potentially empty sentinel) directory node from
   * the filesystem. Used by #pathIterator to fill lazy directories before
   * iteration, and by #populateFromFilesystem for optimistic parent
   * population.
   */
  #populateDirFromFilesystem(
    dirNode: DirectoryNode,
    canonicalPath: string,
    skipCheck: boolean,
    wasFollowed: boolean
  ): void {
    const fallback = this.#fallbackFilesystem;
    if (
      fallback == null ||
      (!skipCheck &&
        (this.#rootPattern?.test(canonicalPath + path.sep) ||
          (!wasFollowed && this.#isOutsideFallbackBoundary(canonicalPath, dirNode))))
    ) {
      return;
    }
    const absolutePath = this.#pathUtils.normalToAbsolute(canonicalPath);
    const entries = fallback.readdir(canonicalPath, absolutePath, dirNode);
    if (entries != null && entries !== dirNode) {
      for (const [name, entry] of entries) {
        if (!dirNode.has(name)) {
          dirNode.set(name, entry);
        }
      }
    }
  }
}
