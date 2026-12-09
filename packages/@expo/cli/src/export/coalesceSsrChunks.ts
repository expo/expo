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
  baseUrl: string
) {
  const maps = new Map(
    artifacts.filter((asset) => asset.type === 'map').map((asset) => [asset.filename, asset.source])
  );
  const packedUrls = new Map<string, string>();
  let remainingBytes = maxExportBytes;
  const toUrl = ({ filename }: SerialAsset) => getChunkUrl(baseUrl, filename);

  return (assets: readonly SerialAsset[]): string[] => {
    const urls = assets.map(toUrl);
    const group: SerialAsset[] = [];
    let bytes = 0;
    for (const asset of assets) {
      if (!asset.metadata.isModuleRegistration) break;
      bytes += Buffer.byteLength(asset.source);
      if (bytes > maxChunkBytes) break;
      // Keep custom or inline source maps on their original files.
      if (asset.source.includes('//# sourceMappingURL=') && !maps.has(asset.filename + '.map')) {
        break;
      }
      group.push(asset);
    }
    if (group.length < 2) return urls;

    const originals = urls.slice(0, group.length);
    const key = originals.join('\0');
    let packedUrl = packedUrls.get(key);
    if (packedUrl === undefined) {
      const { code, sections } = joinRegistrations(group, maps);
      // Publish the original URLs only after all factories have registered. If this file fails
      // to load, the entry can still request the original files through Metro's async loader.
      const source =
        code +
        '(function(){var k=(globalThis.__METRO_GLOBAL_PREFIX__??"")+"__expo_chunk_completion__";' +
        'var urls=(globalThis[k]??=new Set());for(var path of ' +
        JSON.stringify(originals) +
        ')urls.add(new URL(path,document.baseURI).href);})();\n';
      if (Buffer.byteLength(source) > remainingBytes) return urls;

      const hash = createHash('sha256')
        .update(source)
        .update(JSON.stringify(sections))
        .digest('hex')
        .slice(0, 32);
      const filename = path.posix.join(
        path.posix.dirname(group[0]!.filename),
        `__expo-startup-${hash}.js`
      );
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
      remainingBytes -= Buffer.byteLength(source);
      packedUrl = getChunkUrl(baseUrl, filename);
      packedUrls.set(key, packedUrl);
    }
    return [packedUrl, ...urls.slice(group.length)];
  };
}

function joinRegistrations(
  group: readonly SerialAsset[],
  maps: ReadonlyMap<string, string>
): { code: string; sections: MapSection[] } {
  const sections: MapSection[] = [];
  const pieces: string[] = [];
  let line = 0;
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
