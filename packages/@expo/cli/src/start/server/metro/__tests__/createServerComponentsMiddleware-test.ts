import { createServerComponentsMiddleware } from '../createServerComponentsMiddleware';

function setup() {
  let renderOptions: any;
  const evaluate = jest.fn(() => ({}));
  const ssrLoadModuleContents = jest.fn(async (file: string) => ({
    metadata:
      file === '/app/actions.ts'
        ? ({ reactServerReferences: ['file:///app/actions.ts'] } as any)
        : ({ reactServerReferences: [] } as any),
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
          metadata: { reactServerReferences: [] },
        },
      ],
    })) as any,
    ssrLoadModule: jest.fn(async (file: string | null) => {
      if (file?.endsWith('rsc-renderer.js')) {
        return {
          renderRsc: (_args: unknown, opts: any) => {
            renderOptions = opts;
            return new ReadableStream();
          },
        };
      }
      return { default: () => ({}) };
    }) as any,
  });
  const render = async (query = '') => {
    const response = await middleware.handler.POST(
      new Request(`http://localhost/_flight/web/ACTION_./actions.ts/save.txt${query}`, {
        method: 'POST',
        headers: { 'expo-platform': 'web' },
        body: '[]',
      })
    );
    if (!response.ok) throw new Error(await response.text());
  };
  return {
    middleware,
    evaluate,
    ssrLoadModuleContents,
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

it('evaluates the bundle of a registered file', async () => {
  const test = setup();
  const { id, chunks } = await test.resolve('./actions.ts');
  await test.load(chunks[0]!);
  expect(test.ssrLoadModuleContents.mock.calls[0]![0]).toBe('/app/actions.ts');
  expect(test.evaluate).toHaveBeenCalledWith({ hot: true });
  expect(test.require(id, moduleExports)).toBe(moduleExports);
});

it('rejects a server reference that is required before its file loads', async () => {
  const test = setup();
  const { id } = await test.resolve('./actions.ts');
  expect(() => test.require(id, moduleExports)).toThrow(/registered by the compiler/);
});
