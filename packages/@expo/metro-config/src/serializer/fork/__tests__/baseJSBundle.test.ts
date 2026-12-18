import { runInNewContext } from 'vm';

import { baseJSBundle, getBaseUrlOption } from '../baseJSBundle';
import { microBundle } from './mini-metro';

it('records completion before append scripts without embedding a filename', async () => {
  const [entry, preModules, graph, options] = await microBundle({
    fs: { 'index.js': '' },
    options: { dev: false, platform: 'web' },
  });
  const result = baseJSBundle(entry, preModules, graph, {
    ...options,
    includeChunkCompletion: true,
    globalPrefix: 'test"prefix',
    runModule: false,
  });
  expect(result.post).toContain('__expo_chunk_completion__');
  expect(result.post).not.toContain('_expo/static');
  const context = {
    document: {
      currentScript: {
        tagName: 'SCRIPT',
        namespaceURI: 'http://www.w3.org/1999/xhtml',
        src: 'https://example.com/route.js',
      },
    },
  };
  runInNewContext(result.post, context);
  expect([...(context as any)['test"prefix__expo_chunk_completion__']]).toEqual([
    'https://example.com/route.js',
  ]);
  for (const document of [
    undefined,
    { currentScript: null },
    { currentScript: { tagName: 'script', src: {} } },
  ]) {
    const empty = { document };
    runInNewContext(result.post, empty);
    expect((empty as any)['test"prefix__expo_chunk_completion__']).toBeUndefined();
  }
});

it('propagates the selected callback through bundle and module processing', async () => {
  const [entry, preModules, graph, options] = await microBundle({
    fs: { 'index.js': `import('./route');`, 'route.js': '' },
    options: { dev: false, splitChunks: true },
  });
  const callback = jest.fn(() => ['/shared.js', '/route.js']);
  const result = baseJSBundle(entry, preModules, graph, {
    ...options,
    includeAsyncPaths: true,
    sourceUrl: 'http://localhost:8081/index.bundle?platform=web',
    unstable_getAsyncDependencyPath: callback,
  });
  expect(callback).toHaveBeenCalledTimes(1);
  expect(result.paths).toEqual({
    '/app/index.js': { '/app/route.js': ['/shared.js', '/route.js'] },
  });
  expect(result.modules.find(([id]) => String(id) === entry)![1]).toContain(
    '"paths":{"/app/route.js":["/shared.js","/route.js"]}'
  );
});

it('inlines dependency IDs with serializer.unstable_inlineDependencyMap', async () => {
  const dependencyMapReservedName = '__metroDependencyMap';
  const [entry, preModules, graph, options] = await microBundle({
    fs: { 'index.js': `require('./a');`, 'a.js': '' },
    options: { dev: false, platform: 'ios', dependencyMapReservedName },
  });
  const ids = new Map<string, number>();
  const createModuleId = (modulePath: string) => {
    if (!ids.has(modulePath)) ids.set(modulePath, ids.size);
    return ids.get(modulePath)!;
  };
  const result = baseJSBundle(entry, preModules, graph, {
    ...options,
    createModuleId,
    dependencyMapReservedName,
    unstable_inlineDependencyMap: true,
  });
  const code = result.modules.find(([id]) => id === createModuleId(entry))![1];
  const ref = `${dependencyMapReservedName}[0]`;
  expect(code).toContain(`require(${String(createModuleId('/app/a.js')).padEnd(ref.length)})`);
  expect(code).not.toContain(ref);
});

it.each([false, true])(
  'passes paths to import() with inlined dependency IDs and no async paths (dev: %s)',
  async (dev) => {
    const dependencyMapReservedName = '__metroDependencyMap';
    const [entry, preModules, graph, options] = await microBundle({
      fs: { 'index.js': `import('./a');`, 'a.js': '' },
      options: { dev, platform: 'ios', dependencyMapReservedName },
    });
    const ids = new Map<string, number>();
    const createModuleId = (modulePath: string) => {
      if (!ids.has(modulePath)) ids.set(modulePath, ids.size);
      return ids.get(modulePath)!;
    };
    const result = baseJSBundle(entry, preModules, graph, {
      ...options,
      createModuleId,
      includeAsyncPaths: false,
      dependencyMapReservedName,
      unstable_inlineDependencyMap: true,
    });
    const code = result.modules.find(([id]) => id === createModuleId(entry))![1];
    expect(code).toContain(`${dependencyMapReservedName}.paths`);
    expect(code).toMatch(/\},0,\{"paths":\{\}\}(,"index\.js")?\);$/);
  }
);

describe(getBaseUrlOption, () => {
  it(`returns the expected base url from dev server options`, () => {
    [
      ['https%3A%2F%2Fexpo.dev', 'https://expo.dev/'],
      ['https://expo.dev', 'https://expo.dev/'],
      ['/foo', '/foo/'],
      ['/', '/'],
    ].forEach(([input, expected]) => {
      expect(
        getBaseUrlOption(
          {
            // @ts-expect-error
            transformOptions: {
              customTransformOptions: {
                __proto__: null,
                baseUrl: input,
              },
            },
          },
          {}
        )
      ).toBe(expected);
    });
  });
  it(`returns the expected base url from direct API usage`, () => {
    [
      ['https%3A%2F%2Fexpo.dev', 'https%3A%2F%2Fexpo.dev/'],
      ['https://expo.dev', 'https://expo.dev/'],
      ['/foo', '/foo/'],
      ['/', '/'],
    ].forEach(([input, expected]) => {
      expect(
        getBaseUrlOption(
          {
            // @ts-expect-error
            transformOptions: {
              customTransformOptions: {
                __proto__: null,
                baseUrl: input,
              },
            },
          },
          {
            serializerOptions: {},
          }
        )
      ).toBe(expected);
    });
  });
});
