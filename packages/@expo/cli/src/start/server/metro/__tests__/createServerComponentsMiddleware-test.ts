import { Log } from '../../../../log';
import { evalMetroAndWrapFunctions } from '../../getStaticRenderFunctions';
import { DirectBundleCache } from '../DirectBundleCache';
import { createServerComponentsMiddleware } from '../createServerComponentsMiddleware';

function setup() {
  let renderOptions: any;
  let renderHeaders: Record<string, string> | undefined;
  const evaluate = jest.fn(() => ({}));
  const ssrLoadModuleContents = jest.fn(async (file: string) => ({
    metadata:
      file === '/app/actions.ts'
        ? ({
            reactServerReferences: ['file:///app/actions.ts'],
            reactServerExportNames: { 'file:///app/actions.ts': ['save'] },
          } as any)
        : ({ reactServerReferences: [], reactServerExportNames: {} } as any),
    evaluate,
  }));
  const middleware = createServerComponentsMiddleware('/app', {
    rscPath: '/_flight',
    instanceMetroOptions: {
      mode: 'development',
      isExporting: false,
      baseUrl: '',
      routerRoot: 'app',
      asyncRoutes: false,
    },
    useClientRouter: true,
    routerOptions: {},
    createModuleId: (file) => file,
    ssrLoadModuleContents: ssrLoadModuleContents as any,
    ssrLoadModuleArtifacts: jest.fn(async (file: string) => ({
      src: '',
      artifacts: [
        {
          type: 'js',
          filename: 'actions.js',
          metadata: {
            reactServerReferences: [],
            reactServerExportNames: { [`file://${file}`]: ['save'] },
          },
        },
      ],
    })) as any,
    ssrLoadModule: jest.fn(async (file: string | null) => {
      if (file?.endsWith('rsc-renderer.js')) {
        return {
          renderRsc: (args: { headers: Record<string, string> }, opts: any) => {
            renderHeaders = args.headers;
            renderOptions = opts;
            return new ReadableStream();
          },
        };
      }
      return { default: () => ({}) };
    }) as any,
  });
  const render = async (query = '', headers: Record<string, string> = {}) => {
    const response = await middleware.handler.POST(
      new Request(`http://localhost/_flight/web/ACTION_./actions.ts/save.txt${query}`, {
        method: 'POST',
        headers: { ...headers, 'expo-platform': 'web' },
        body: '[]',
      })
    );
    if (!response.ok) throw new Error(await response.text());
    return renderHeaders;
  };
  return {
    middleware,
    evaluate,
    ssrLoadModuleContents,
    render,
    async resolve(file: string, query?: string): Promise<{ id: string; chunks: string[] }> {
      await render(query);
      return renderOptions.resolveClientEntry(file, true);
    },
    load: (chunk: string) => renderOptions.loadServerModuleRsc(chunk),
    require: (id: string, moduleExports: object): any =>
      renderOptions.resolveModuleExports(id, moduleExports),
  };
}

const moduleExports = { save: async () => {}, unregistered: async () => {} };

it('uses the Forwarded protocol when X-Forwarded-Proto is absent', async () => {
  const { render } = setup();
  await expect(render('', { forwarded: 'proto=https' })).resolves.toMatchObject({
    'x-forwarded-proto': 'https',
  });
});

it.each(['./ordinary.ts', '__proto__'])('rejects %j before evaluating its bundle', async (file) => {
  const test = setup();
  const { id, chunks } = await test.resolve(file);
  await expect(test.load(chunks[0]!)).rejects.toThrow(
    /the file has no server functions registered by the compiler/
  );
  expect(test.evaluate).not.toHaveBeenCalled();
  expect(() => test.require(id, moduleExports)).toThrow(/registered by the compiler/);
});

it('checks every chunk that loads the same module', async () => {
  const test = setup();
  const first = await test.resolve('./ordinary.ts');
  const second = await test.resolve('./ordinary.ts', '?transform.engine=hermes');
  expect(second.id).toBe(first.id);
  expect(second.chunks).not.toEqual(first.chunks);
  for (const chunk of [...first.chunks, ...second.chunks]) {
    await expect(test.load(chunk)).rejects.toThrow(/registered by the compiler/);
  }
  expect(test.evaluate).not.toHaveBeenCalled();
});

it('requires only the exports that the loaded bundle registered', async () => {
  const test = setup();
  const { id, chunks } = await test.resolve('./actions.ts');
  await test.load(chunks[0]!);
  expect(test.ssrLoadModuleContents.mock.calls[0]![0]).toBe('/app/actions.ts');
  expect(test.evaluate).toHaveBeenCalledWith({ hot: true });
  expect(test.require(id, moduleExports)).toEqual({ save: moduleExports.save });
});

it('checks each export of a loaded file without bundling it again', async () => {
  const test = setup();
  const first = await test.resolve('./actions.ts');
  await test.load(first.chunks[0]!);
  const second = await test.resolve('./actions.ts');
  expect(second).toEqual(first);
  expect(test.require(second.id, moduleExports)).not.toHaveProperty('unregistered');
  expect(test.ssrLoadModuleContents).toHaveBeenCalledTimes(1);
});

it('rejects a server reference that is required before its file loads', async () => {
  const test = setup();
  const { id } = await test.resolve('./actions.ts');
  expect(() => test.require(id, moduleExports)).toThrow(/registered by the compiler/);
});

it('writes the registered export names into the production manifest', async () => {
  const { middleware } = setup();
  const files = new Map();
  const { manifest } = await middleware.exportServerActionsAsync(
    {
      platform: 'web',
      entryPoints: ['/app/actions.ts'],
    },
    files
  );
  expect(manifest).toEqual({ './actions.ts': ['/app/actions.ts', 'actions.js', ['save']] });
  expect(files.get('_expo/rsc/web/action-manifest.js').contents).toBe(
    'module.exports = ' + JSON.stringify(manifest)
  );
});

it('returns an empty 503 without logging when a server action bundle disposes during shutdown, and keeps 500 logging for live errors', async () => {
  const logSpy = jest.spyOn(Log, 'log').mockImplementation(() => {});
  const evaluateAction = jest.fn(() => ({ save: async () => {} }));
  const cache = new DirectBundleCache<{
    metadata: any;
    evaluate: typeof evaluateAction;
  }>();
  const actionEntered = Promise.withResolvers<void>();
  const releaseAction = Promise.withResolvers<void>();
  let liveFailure: Error | null = null;

  const rendererBundle = `
    exports.renderRsc = async function (_args, opts) {
      const { chunks } = opts.resolveClientEntry('./actions.ts', true);
      await opts.loadServerModuleRsc(chunks[0]);
      return new ReadableStream();
    };
  `;
  const wrappedRenderer = evalMetroAndWrapFunctions<{ renderRsc: Function }>(
    '/app',
    rendererBundle,
    '/app/rsc-renderer.js',
    undefined,
    false
  );

  const middleware = createServerComponentsMiddleware('/app', {
    rscPath: '/_flight',
    instanceMetroOptions: {
      mode: 'development',
      isExporting: false,
      baseUrl: '',
      routerRoot: 'app',
      asyncRoutes: false,
    },
    useClientRouter: true,
    routerOptions: {},
    createModuleId: (file) => file,
    ssrLoadModuleContents: (async (file: string) => {
      if (liveFailure) {
        throw liveFailure;
      }
      return await cache.getOrBuild({
        graphId: file,
        serializerKey: 'action',
        cacheOutput: false,
        getCurrentRevision: async () => null,
        updateGraph: async () => ({ revision: { id: 'rev-1' } }),
        serialize: async () => {
          actionEntered.resolve();
          await releaseAction.promise;
          return {
            metadata: {
              reactServerReferences: ['file:///app/actions.ts'],
              reactServerExportNames: { 'file:///app/actions.ts': ['save'] },
            },
            evaluate: evaluateAction,
          };
        },
      });
    }) as any,
    ssrLoadModuleArtifacts: jest.fn() as any,
    ssrLoadModule: jest.fn(async (file: string | null) => {
      if (file?.endsWith('rsc-renderer.js')) {
        return wrappedRenderer;
      }
      return { default: () => ({}) };
    }) as any,
  });

  const makePost = () =>
    middleware.handler.POST(
      new Request('http://localhost/_flight/web/ACTION_./actions.ts/save.txt', {
        method: 'POST',
        headers: { 'expo-platform': 'web' },
        body: '[]',
      })
    );

  // 1. Disposing the cache while the nested action bundle is pending returns an empty 503 quietly
  const shutdownResponsePromise = makePost();
  await actionEntered.promise;
  cache.dispose();
  releaseAction.resolve();

  const shutdownResponse = await shutdownResponsePromise;
  expect(shutdownResponse.status).toBe(503);
  expect(await shutdownResponse.text()).toBe('');
  expect(logSpy).not.toHaveBeenCalled();
  expect(evaluateAction).not.toHaveBeenCalled();

  // 2. An ordinary error on a live server still logs via logMetroError and returns a 500 response
  liveFailure = new Error('live action bundle error');
  const liveResponse = await makePost();
  expect(liveResponse.status).toBe(500);
  expect(await liveResponse.text()).toContain('live action bundle error');
  expect(logSpy).toHaveBeenCalled();
  logSpy.mockRestore();
});
