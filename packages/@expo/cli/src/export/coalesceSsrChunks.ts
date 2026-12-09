import { stringToUUID } from '@expo/metro-config/build/serializer/debugId';
import {
  getChunkUrl,
  getSiblingSourceMapUrl,
} from '@expo/metro-config/build/serializer/exportPath';
import type { SerialAsset } from '@expo/metro-config/build/serializer/serializerAssets';
import { createHash } from 'node:crypto';
import path from 'node:path';

import type { ExportAssetMap } from './saveAssets';

const maxChunkBytes = 16 * 1024;
const maxExportBytes = 128 * 1024;

type MapSection = {
  offset: { line: number; column: number };
  map: { version: 3; [key: string]: unknown };
};

/** Coalesce the registration prefix of an already ordered SSR route's client assets. */
export function createSsrChunkCoalescer(
  artifacts: readonly SerialAsset[],
  files: ExportAssetMap,
  baseUrl: string,
  runtime?: SerialAsset
) {
  const maps = new Map(
    artifacts.filter((asset) => asset.type === 'map').map((asset) => [asset.filename, asset.source])
  );
  const packedUrls = new Map<string, string>();
  let remainingBytes = maxExportBytes;
  const toUrl = ({ filename }: SerialAsset) => getChunkUrl(baseUrl, filename);

  const hasExternalMap = (asset: SerialAsset) =>
    !asset.source.includes('//# sourceMappingURL=') || maps.has(asset.filename + '.map');
  const entry = runtime
    ? artifacts.find((asset) => asset.type === 'js' && asset.metadata.entryChunks !== undefined)
    : undefined;
  // Other artifacts must continue to find their canonical URLs. Replacing the executable entry
  // is safe only when every reference to it is under the control of the SSR route manifest.
  const canReplaceEntry =
    entry?.metadata.entryRuntimePrefix !== undefined &&
    hasExternalMap(entry) &&
    !artifacts.some(
      (asset) =>
        asset !== entry &&
        asset.type === 'js' &&
        (asset.metadata.requires?.includes(entry.filename) ||
          asset.source.includes(path.posix.basename(entry.filename)))
    );
  let guardedEntryUrl: string | undefined;

  function coalesce(assets: readonly SerialAsset[]): string[] {
    const urls = assets.map(toUrl);
    const group: SerialAsset[] = [];
    let bytes = 0;
    for (const asset of assets) {
      if (!asset.metadata.isModuleRegistration) break;
      bytes += Buffer.byteLength(asset.source);
      if (bytes > maxChunkBytes) break;
      // Keep custom or inline source maps on their original files.
      if (!hasExternalMap(asset)) {
        break;
      }
      group.push(asset);
    }
    const unpacked = runtime ? [toUrl(runtime), ...urls] : urls;
    if (group.length < 2) return unpacked;

    // No unguarded script can run between the pack and the entry: if the pack fails, such
    // a script would execute before the entry can restore the Metro registry.
    const packedRuntime =
      runtime &&
      canReplaceEntry &&
      assets.length === group.length + 1 &&
      assets[group.length] === entry &&
      entry.metadata.requires?.includes(runtime.filename) &&
      hasExternalMap(runtime)
        ? runtime
        : undefined;
    const originals = urls.slice(0, group.length);
    const key = (packedRuntime ? [toUrl(packedRuntime), ...originals] : originals).join('\0');
    let packedUrl = packedUrls.get(key);
    if (packedUrl === undefined) {
      const { code, sections } = joinScripts(
        packedRuntime ? [packedRuntime, ...group] : group,
        maps
      );
      // Publish the original URLs only after all factories have registered. If this file fails
      // to load, the entry can still request the original files through Metro's async loader.
      const source =
        code +
        '(function(){var k=(globalThis.__METRO_GLOBAL_PREFIX__??"")+"__expo_chunk_completion__";' +
        'var urls=(globalThis[k]??=new Set());for(var path of ' +
        JSON.stringify(originals) +
        ')urls.add(new URL(path,document.baseURI).href);})();\n';
      const addedBytes = Buffer.byteLength(source);
      if (addedBytes > remainingBytes) return unpacked;
      packedUrl = writeStartupScript(files, baseUrl, group[0]!, '__expo-startup', source, sections);
      remainingBytes -= addedBytes;
      packedUrls.set(key, packedUrl);
    }
    if (packedRuntime) {
      guardedEntryUrl ??= writeGuardedEntry(entry!, packedRuntime);
    }
    const packed = [packedUrl, ...urls.slice(group.length)];
    return runtime && !packedRuntime ? [toUrl(runtime), ...packed] : packed;
  }

  function writeGuardedEntry(entry: SerialAsset, fallback: SerialAsset) {
    const prefix = entry.metadata.entryRuntimePrefix!;
    const requireKey = JSON.stringify(prefix + '__r');
    const defineKey = JSON.stringify(prefix + '__d');
    const guard = `function ready(){return typeof globalThis[${requireKey}]==="function"&&typeof globalThis[${defineKey}]==="function";}`;
    // Reuse the same entry URL after the canonical runtime has initialized. The check on load
    // prevents a retry loop if the runtime response was empty or failed during evaluation.
    const prelude =
      `if((function(){${guard}if(ready())return true;` +
      'var entry=document.currentScript,runtime=script();' +
      'function script(){var node=document.createElement("script");' +
      'if(entry.crossOrigin!==null)node.crossOrigin=entry.crossOrigin;' +
      'node.referrerPolicy=entry.referrerPolicy;node.nonce=entry.nonce;return node;}' +
      `runtime.src=${JSON.stringify(toUrl(fallback))};` +
      'runtime.onload=function(){if(!ready())throw new Error("Expo Metro runtime did not initialize");' +
      'var retry=script();retry.integrity=entry.integrity;retry.src=entry.src;document.head.appendChild(retry);};' +
      'document.head.appendChild(runtime);return false;})()){\n';
    const { code, sections } = joinScripts([entry], maps, 1);
    const guardedUrl = writeStartupScript(
      files,
      baseUrl,
      entry,
      path.posix
        .basename(entry.filename)
        .replace(/-[0-9a-f]+\.js$/, '')
        .replace(/\.js$/, ''),
      prelude + code + '}\n',
      sections
    );
    files.delete(entry.filename);
    files.delete(entry.filename + '.map');
    return guardedUrl;
  }

  return {
    coalesce,
    get usesPackedRuntime() {
      return guardedEntryUrl !== undefined;
    },
    replaceEntryUrl(urls: string[]): string[] {
      const replacement = guardedEntryUrl;
      if (!replacement || !entry) return urls;
      const original = toUrl(entry);
      return urls.map((url) => (url === original ? replacement : url));
    },
  };
}

function writeStartupScript(
  files: ExportAssetMap,
  baseUrl: string,
  location: SerialAsset,
  name: string,
  source: string,
  sections: MapSection[]
): string {
  const hash = createHash('sha256')
    .update(source)
    .update(JSON.stringify(sections))
    .digest('hex')
    .slice(0, 32);
  const filename = path.posix.join(path.posix.dirname(location.filename), `${name}-${hash}.js`);
  const debugId = stringToUUID(hash);
  let contents = source;
  if (sections.length) {
    contents += `//# sourceMappingURL=${getSiblingSourceMapUrl(filename)}\n//# debugId=${debugId}\n`;
    files.set(filename + '.map', {
      contents: JSON.stringify({
        version: 3,
        file: path.posix.basename(filename),
        sections,
        debugId,
      }),
      targetDomain: 'client',
    });
  }
  files.set(filename, { contents, targetDomain: 'client' });
  return getChunkUrl(baseUrl, filename);
}

function joinScripts(
  group: readonly SerialAsset[],
  maps: ReadonlyMap<string, string>,
  line = 0
): { code: string; sections: MapSection[] } {
  const sections: MapSection[] = [];
  const pieces: string[] = [];
  for (const asset of group) {
    const mapSource = maps.get(asset.filename + '.map');
    if (mapSource) {
      const map = JSON.parse(mapSource);
      if (Array.isArray(map.sections)) {
        for (const section of map.sections as MapSection[]) {
          sections.push({
            offset: { line: line + section.offset.line, column: section.offset.column },
            map: section.map,
          });
        }
      } else {
        sections.push({ offset: { line, column: 0 }, map });
      }
    }
    const piece = asset.source.replace(
      /(?:\r?\n\/\/# (?:sourceMappingURL|debugId)=[^\r\n]*)+\s*$/,
      ''
    );
    const separated = piece + '\n;\n';
    pieces.push(separated);
    line += separated.split('\n').length - 1;
  }
  return { code: pieces.join(''), sections };
}
