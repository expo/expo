import type { SerialAsset } from '@expo/metro-config/build/serializer/serializerAssets';
import { runInNewContext } from 'node:vm';

import { createSsrChunkCoalescer } from '../coalesceSsrChunks';
import type { ExportAssetMap } from '../saveAssets';

function asset(name: string, source: string, registration = true): SerialAsset {
  return {
    type: 'js',
    filename: `_expo/static/js/web/${name}.js`,
    originFilename: name,
    metadata: { isModuleRegistration: registration },
    source,
  };
}

it('groups only the selected registration files before the entry and records their original URLs', () => {
  const shared = asset('shared', 'globalThis.order.push("shared");');
  const route = asset('route', 'globalThis.order.push("route");');
  const entry = asset('entry', '', false);
  const navigator = asset('navigator', 'throw new Error("unused");');
  const files: ExportAssetMap = new Map();
  const coalesce = createSsrChunkCoalescer([shared, route, entry, navigator], files, '/docs');
  const startup = coalesce([shared, route, entry]);
  expect(startup).toEqual([
    expect.stringMatching(/^\/docs\/_expo\/static\/js\/web\/__expo-startup-/),
    '/docs/_expo/static/js/web/entry.js',
  ]);
  expect(coalesce([shared, route, entry])).toEqual(startup);
  expect(files.size).toBe(1);
  const scope = {
    document: { baseURI: 'https://example.com/docs/tickets/one' },
    URL,
    order: [],
    __METRO_GLOBAL_PREFIX__: 'test',
    test__expo_chunk_completion__: new Set<string>(),
  };
  runInNewContext(String(files.values().next().value!.contents), scope);
  expect(scope.order).toEqual(['shared', 'route']);
  expect([...scope.test__expo_chunk_completion__]).toEqual([
    'https://example.com/docs/_expo/static/js/web/shared.js',
    'https://example.com/docs/_expo/static/js/web/route.js',
  ]);
});

it('leaves the original URLs available for retry if registration fails partway through', () => {
  const first = asset('first', '');
  const fail = asset('fail', 'throw new Error("registration failed");');
  const files: ExportAssetMap = new Map();
  createSsrChunkCoalescer([first, fail], files, '')([first, fail]);
  const scope = { __expo_chunk_completion__: new Set<string>() };
  expect(() => runInNewContext(String(files.values().next().value!.contents), scope)).toThrow(
    'registration failed'
  );
  expect(scope.__expo_chunk_completion__.size).toBe(0);
});

it('preserves combined source map offsets and replaces the original annotations', () => {
  const one = asset('one', 'first();\n//# sourceMappingURL=one.js.map\n//# debugId=old-1');
  const two = asset('two', 'second();\n//# sourceMappingURL=two.js.map\n//# debugId=old-2');
  const firstMap = { version: 3, sources: ['first.ts'], names: [], mappings: 'AAAA' };
  const secondMap = { version: 3, sources: ['second.ts'], names: [], mappings: 'AAAA' };
  const mapAssets: SerialAsset[] = [
    { ...one, type: 'map', filename: one.filename + '.map', source: JSON.stringify(firstMap) },
    {
      ...two,
      type: 'map',
      filename: two.filename + '.map',
      source: JSON.stringify({
        version: 3,
        sections: [{ offset: { line: 0, column: 0 }, map: secondMap }],
      }),
    },
  ];
  const files: ExportAssetMap = new Map();
  const url = createSsrChunkCoalescer([one, two, ...mapAssets], files, '')([one, two])[0]!;
  const map = files.get(url.slice(1) + '.map')!;
  const script = files.get(url.slice(1))!;
  expect(JSON.parse(String(map.contents)).sections).toEqual([
    { offset: { line: 0, column: 0 }, map: firstMap },
    { offset: { line: 2, column: 0 }, map: secondMap },
  ]);
  expect(script.contents).not.toContain('debugId=old');
  expect(script.contents).not.toContain('sourceMappingURL=one.js.map');
});

it('leaves a route with a large or non-registration dependency on the original files', () => {
  const first = asset('first', '');
  const large = asset('large', ' '.repeat(17 * 1024));
  const runtime = asset('runtime', '', false);
  const files: ExportAssetMap = new Map();
  const coalesce = createSsrChunkCoalescer([first, large, runtime], files, '');
  expect(coalesce([first, large])).toEqual(['/' + first.filename, '/' + large.filename]);
  expect(coalesce([runtime, first])).toEqual(['/' + runtime.filename, '/' + first.filename]);
  expect(files.size).toBe(0);
});
