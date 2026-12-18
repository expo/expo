import fs from 'node:fs';
import * as nodeModule from 'node:module';
import os from 'node:os';
import path from 'node:path';
import url from 'node:url';
import vm from 'node:vm';

import { annotateError, formatDiagnostic, type Diagnostic } from './codeframe';
import { installSourceMapStackTrace } from './stacktrace';
import { toCommonJS } from './transform';
import { transpile } from './typescript';

declare module 'node:module' {
  export function _nodeModulePaths(base: string): readonly string[];
}

declare global {
  namespace NodeJS {
    export interface Module {
      _compile(code: string, filename: string, format?: Format['mode']): unknown;
    }
    export interface Process {
      isBun?: boolean;
    }
  }
}

const parent = module;

const tsExtensionMapping: Record<string, string | undefined> = {
  '.ts': '.js',
  '.cts': '.cjs',
  '.mts': '.mjs',
};

function maybeReadFileSync(filename: string) {
  try {
    return fs.readFileSync(filename, 'utf8');
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

interface Format {
  mode:
    | 'commonjs'
    | 'module'
    | 'module-typescript'
    | 'commonjs-typescript'
    | 'typescript'
    | undefined;
  legacy: boolean;
}

function isTypeScript(mode: Format['mode']) {
  return mode === 'typescript' || mode === 'commonjs-typescript' || mode === 'module-typescript';
}

function toFormat(filename: string, isLegacy: boolean): Format {
  let mode: Format['mode'];
  let legacy = false;
  if (filename.endsWith('.cjs')) {
    mode = 'commonjs';
  } else if (filename.endsWith('.mjs')) {
    mode = 'module';
  } else if (filename.endsWith('.js')) {
    legacy = isLegacy;
    mode = isLegacy ? 'commonjs' : undefined;
  } else if (filename.endsWith('.mts')) {
    mode = 'module-typescript';
  } else if (filename.endsWith('.cts')) {
    mode = 'commonjs-typescript';
  } else if (filename.endsWith('.ts')) {
    legacy = isLegacy;
    mode = isLegacy ? 'commonjs-typescript' : 'typescript';
  }
  return { mode, legacy };
}

export interface ModuleOptions {
  paths?: string[];
  sourceMap?: string;
  /** On Node, cache: false requires CommonJS and skips the module cache. */
  cache?: boolean;
}

function isUncachedNodeModule(opts: ModuleOptions): boolean {
  return opts.cache === false && !process.isBun;
}

function toRealDirname(filePath: string): string {
  let normalized = path.resolve(filePath);
  // Try resolving the filename itself first
  try {
    normalized = fs.realpathSync(normalized);
    return path.dirname(normalized);
  } catch (error: any) {
    normalized = path.dirname(normalized);
    // If we're getting another error than an ENOENT, return the dirname unchanged
    if (error?.code !== 'ENOENT') {
      return normalized;
    }
  }
  // Alternatively, if it's a fake path, resolve the directory directly instead
  try {
    return fs.realpathSync(normalized);
  } catch {
    return normalized;
  }
}

const hasModuleSourceMapsSupport = typeof nodeModule.setSourceMapsSupport === 'function';

interface SourceMapsState {
  enabled: boolean;
  nodeModules?: boolean;
  generatedCode?: boolean;
}

function getSourceMapsState(): SourceMapsState {
  return typeof nodeModule.getSourceMapsSupport === 'function'
    ? nodeModule.getSourceMapsSupport()
    : { enabled: !!process.sourceMapsEnabled };
}

function setSourceMapsState(state: SourceMapsState): void {
  if (hasModuleSourceMapsSupport) {
    nodeModule.setSourceMapsSupport(state.enabled, {
      nodeModules: state.nodeModules ?? false,
      generatedCode: state.generatedCode ?? false,
    });
  } else {
    process.setSourceMapsEnabled(state.enabled);
  }
}

// Reuse the same wrapper across reloads, but isolate nested evaluations.
let mapDepth = 0;

function makeSourceMapTempPath(filename: string) {
  let basename = path.basename(filename);
  const queryIdx = basename.search(/[?#]/);
  if (queryIdx >= 0) {
    basename = basename.slice(0, queryIdx);
  }
  return path.join(os.tmpdir(), `require-utils-${process.pid}-${mapDepth}-${basename}.map`);
}

function writeSourceMap(filename: string, sourceMap?: string): string | undefined {
  if (!sourceMap || process.isBun) return undefined;

  const mapPath = makeSourceMapTempPath(filename);
  try {
    fs.writeFileSync(mapPath, sourceMap);
    return mapPath;
  } catch (error: any) {
    console.warn(
      `Warning: Failed to write source map for ${filename} to ${mapPath}. Source maps will be unavailable for this module.\n${error?.message || error}`
    );
    return undefined;
  }
}

// Metro can append sourceURL, debugId or other comments after the map.
// Walk the footer backwards so the last directive of each kind wins.
function readSourceDirectives(code: string) {
  const directives: Record<string, string> = {};
  while (code) {
    code = code.trimEnd();
    const start = code.lastIndexOf('\n') + 1;
    const line = code.slice(start).trimStart();
    const match = /\/\/[#@]\s(source(?:Mapping)?URL)=\s*(.*)$/.exec(line);
    if (match && match.index === line.indexOf('//')) {
      const value = match[2]!;
      directives[match[1]!] ??= /[\s'"`]/.test(value) ? '' : value;
    }
    if (!line.startsWith('//')) break;
    code = code.slice(0, start);
  }
  return directives;
}

const CJS_WRAP_PARAMS = ['exports', 'require', 'module', '__filename', '__dirname'];

// Keep large data URLs out of the native wrapper. Node resolves inline sources
// against the bundle, but would resolve them against the temporary file instead.
// See Node’s internal sourceMapFromDataUrl and sourcesToAbsolute helpers in
// https://github.com/nodejs/node/blob/v24.22.3/lib/internal/source_map/source_map_cache.js#L290-L338
function readInlineSourceMap(data: string, filename: string): string | undefined {
  try {
    if (!data.startsWith('application/json')) return undefined;
    const comma = data.indexOf(',');
    const payload = data.slice(comma + 1);
    const map = JSON.parse(
      data.endsWith(';base64', comma)
        ? Buffer.from(payload, 'base64').toString('utf8')
        : decodeURIComponent(payload)
    );
    const base = url.pathToFileURL(filename);
    map.sources = map.sources.map((source: string) => {
      const name = (map.sourceRoot || '') + source;
      return path.isAbsolute(name) ? url.pathToFileURL(name).href : new URL(name, base).href;
    });
    delete map.sourceRoot;
    return JSON.stringify(map);
  } catch {
    // Node ignores invalid source maps.
    return undefined;
  }
}

/** Reset V8's legacy RegExp statics, including `RegExp.input` */
function resetRegExpState(): void {
  /(?:)/.test('');
}

function compileModuleSource(
  mod: NodeJS.Module,
  code: string,
  filename: string,
  opts: ModuleOptions
): void {
  const compileFilename = mod.filename;
  const uncached = isUncachedNodeModule(opts);
  let body: ReturnType<typeof vm.compileFunction> | undefined;

  // Precise coverage already retains scripts and needs the real source lengths
  // from Node's loader. A wrapper would report a second script at the same URL.
  if (uncached && !process.env.NODE_V8_COVERAGE) {
    body = vm.compileFunction(code, CJS_WRAP_PARAMS, {
      filename: compileFilename,
      // V8 skips its script cache when the function has a context extension.
      contextExtensions: [Object.create(null)],
      importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER,
    });
  }

  const { sourceURL, sourceMappingURL } =
    body && (opts.sourceMap || getSourceMapsState().enabled) ? readSourceDirectives(code) : {};
  let sourceMap = opts.sourceMap;
  let mapUrl = sourceMap ? undefined : sourceMappingURL;
  if (mapUrl && /^data:/i.test(mapUrl)) {
    sourceMap = readInlineSourceMap(mapUrl.slice('data:'.length), compileFilename);
    mapUrl = undefined;
  }

  const mapPath = writeSourceMap(compileFilename, sourceMap);
  let priorSourceMapsState: SourceMapsState | undefined;
  try {
    if (mapPath) {
      mapDepth++;
      mapUrl = url.pathToFileURL(mapPath).href.slice('file:'.length);
      if (opts.sourceMap) {
        priorSourceMapsState = getSourceMapsState();
        installSourceMapStackTrace();
        setSourceMapsState({ enabled: true, nodeModules: true });
      }
    }

    if (uncached) {
      // NOTE(@kitten): A transform or source map match can leave the entire bundle reachable
      resetRegExpState();
    }

    const directive = mapUrl ? `\n//# sourceMappingURL=${mapUrl}` : '';
    if (body) {
      // Use Node's require and map registration. Mapless bundles share one native wrapper.
      const wrapperFilename = mapUrl ? compileFilename : __filename;
      const alias = mapUrl && sourceURL ? `\n//# sourceURL=${sourceURL}` : '';
      const localRequire = mod._compile(
        'return require;' + directive + alias,
        wrapperFilename,
        'commonjs'
      );
      body.call(mod.exports, mod.exports, localRequire, mod, mod.filename, mod.path);
    } else {
      const mode = uncached ? 'commonjs' : toFormat(filename, false).mode;
      // V8 uses the last directive. Leave earlier comments and string literals intact.
      mod._compile(code + directive, compileFilename, mode);
    }
  } finally {
    if (mapPath) {
      mapDepth--;
      // Node 24.22+ reads the map lazily. Load it before removing the temporary file.
      try {
        nodeModule.findSourceMap?.(compileFilename);
      } catch {
        /* noop */
      }
      // Restore, so subsequent requires of node_modules won't have their source-maps read
      if (priorSourceMapsState) setSourceMapsState(priorSourceMapsState);
      try {
        fs.unlinkSync(mapPath);
      } catch {
        /* noop */
      }
    }
  }
}

function compileModule(code: string, filename: string, opts: ModuleOptions) {
  const shouldCache = opts.cache ?? true;
  // See: https://github.com/nodejs/node/blob/ff080948666f28fbd767548d26bea034d30bc277/lib/internal/modules/cjs/loader.js#L767
  // If we get a symlinked path instead of the realpath, we assume the realpath is needed for Node module resolution
  const paths = [...(opts.paths ?? []), ...nodeModule._nodeModulePaths(toRealDirname(filename))];

  // We may get a Metro SSR relative path here, which isn't a valid absolute path, and we need to normalize
  // the filename before proceeding
  let compileFilename = filename;
  if (opts.sourceMap) {
    const queryIdx = filename.search(/[?#]/);
    const basePart = queryIdx >= 0 ? filename.slice(0, queryIdx) : filename;
    const queryPart = queryIdx >= 0 ? filename.slice(queryIdx) : '';
    if (!path.isAbsolute(basePart)) {
      compileFilename = path.resolve(basePart) + queryPart;
    }
  }

  const mod = Object.assign(new nodeModule.Module(compileFilename, parent), {
    filename: compileFilename,
    paths,
  });

  const childIdx = parent?.children?.indexOf(mod) ?? -1;
  if (childIdx >= 0) {
    parent.children!.splice(childIdx, 1);
  }

  try {
    const importer = isUncachedNodeModule(opts)
      ? new nodeModule.Module(compileFilename)
      : undefined;
    if (importer) {
      // Node keeps the importing module on cached dependencies. Give them a
      // parent with the same resolution context and no reference to the bundle.
      mod.require = function (this: NodeJS.Module, id: string) {
        importer.filename = this.filename;
        importer.paths = this.paths;
        importer.children = this.children;
        return importer.require(id);
      };
    }

    compileModuleSource(mod, code, filename, opts);
    mod.loaded = true;
    if (importer) importer.loaded = true;
    if (shouldCache) {
      require.cache[compileFilename] = mod;
      if (compileFilename !== filename) {
        require.cache[filename] = mod;
      }
    }
    return mod;
  } catch (error: any) {
    if (shouldCache) {
      delete require.cache[compileFilename];
      if (compileFilename !== filename) {
        delete require.cache[filename];
      }
    }
    throw error;
  }
}

function containsModuleSyntax(code: string): boolean {
  // Fast-path: We can assume that if there's no ESM keyword, we don't need to check at all
  if (!/\b(?:import|export|await)\b/.test(code)) {
    return false;
  }
  try {
    vm.compileFunction(code, CJS_WRAP_PARAMS);
    return false;
  } catch {
    return true;
  }
}

const hasStripTypeScriptTypes = typeof nodeModule.stripTypeScriptTypes === 'function';

function supportsStripTypeScriptTypesTransform(): boolean {
  const nodeVersion = process.versions.node.split('.', 1).map(Number);
  return nodeVersion[0]! < 26;
}

function stripTypeScriptTypes(code: string): string {
  if (!supportsStripTypeScriptTypesTransform()) {
    return nodeModule.stripTypeScriptTypes(code);
  }
  return nodeModule.stripTypeScriptTypes(code, {
    mode: 'transform',
    sourceMap: true,
  });
}

function evalModule(
  code: string,
  filename: string,
  opts: ModuleOptions = {},
  format: Format = toFormat(filename, true)
) {
  const shouldCache = opts.cache ?? true;
  const uncached = isUncachedNodeModule(opts);
  if (uncached && (format.mode === 'module' || format.mode === 'module-typescript')) {
    throw new Error(
      `Cannot evaluate ${filename} without caching native ES modules. Supply CommonJS or enable caching.`
    );
  }

  let inputCode = code;
  let inputFilename = filename;
  let diagnostic: Diagnostic | undefined;
  if (isTypeScript(format.mode)) {
    const output = transpile(code, filename, format.mode);
    if (output) {
      inputCode = output.outputText;
      diagnostic = output.diagnostic;
    }

    if (hasStripTypeScriptTypes && inputCode === code) {
      // This may throw its own error, but this contains a code-frame already
      inputCode = stripTypeScriptTypes(code);
      if (format.mode === 'commonjs-typescript') {
        // NOTE(@kitten): Match TypeScript's CommonJS emit with esModuleInterop enabled.
        inputCode = toCommonJS(filename, inputCode, 'babel');
      }
    }

    if (inputCode !== code) {
      const ext = path.extname(filename);
      const inputExt = tsExtensionMapping[ext] ?? ext;
      if (inputExt !== ext) {
        inputFilename = path.join(path.dirname(filename), path.basename(filename, ext) + inputExt);
      }
    }
  } else if (format.mode === 'commonjs') {
    inputCode = toCommonJS(filename, code);
  }

  // Only probe when we can retry as native ESM. The probe itself caches the source in V8.
  if (
    !uncached &&
    format.legacy &&
    (format.mode === 'commonjs' || format.mode === 'commonjs-typescript') &&
    containsModuleSyntax(inputCode)
  ) {
    format = toFormat(filename, false);
    return evalModule(code, filename, opts, format);
  }

  try {
    const mod = compileModule(inputCode, inputFilename, opts);
    if (shouldCache && inputFilename !== filename) {
      require.cache[filename] = mod;
    }
    return mod.exports;
  } catch (error: any) {
    // Prefer the TypeScript diagnostic when available.
    const annotated = formatDiagnostic(code, diagnostic) ?? annotateError(code, filename, error);
    // The stack match in annotateError can retain an entire minified source line.
    if (uncached) resetRegExpState();
    throw annotated ?? error;
  }
}

async function requireOrImport(filename: string) {
  try {
    return require(filename);
  } catch {
    const importFilename = path.isAbsolute(filename)
      ? url.pathToFileURL(filename).toString()
      : filename;
    return await import(importFilename);
  }
}

async function loadModule(filename: string) {
  try {
    return await requireOrImport(filename);
  } catch (error: any) {
    if (error.code === 'ERR_UNKNOWN_FILE_EXTENSION' || error.code === 'MODULE_NOT_FOUND') {
      return loadModuleSync(filename);
    } else {
      throw error;
    }
  }
}

/** Require module or evaluate with TypeScript
 * NOTE: Requiring ESM has been added in all LTS versions (Node 20.19+, 22.12+, 24).
 * This already forms the minimum required Node version as of Expo SDK 54 */
function loadModuleSync(filename: string) {
  const format = toFormat(filename, true);
  try {
    if (format.mode !== 'module' && !isTypeScript(format.mode)) {
      return require(filename);
    }
  } catch (error: any) {
    if (error.code === 'MODULE_NOT_FOUND') {
      throw error;
    } else if (format.mode == null) {
      const code = maybeReadFileSync(filename);
      throw annotateError(code, filename, error) || error;
    }
    // We fallback to always evaluating the entrypoint module
    // This is out of safety, since we're not trusting the requiring ESM feature
    // and evaluating the module manually bypasses the error when it's flagged off
  }

  // Load from cache manually, if `loaded` is set and exports are defined, to avoid
  // double transform or double evaluation
  if (require.cache[filename]?.exports && require.cache[filename].loaded) {
    return require.cache[filename].exports;
  }

  const code = fs.readFileSync(filename, 'utf8');
  return evalModule(code, filename, {}, format);
}

export { evalModule, loadModule, loadModuleSync };
