import { createStableModuleIdFactory } from '@expo/metro-config';

import { createServerComponentsMiddleware } from '../createServerComponentsMiddleware';

const createModuleId = createStableModuleIdFactory('/');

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
    createModuleId,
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
    async resolve(file: string, query?: string): Promise<{ id: number; chunks: string[] }> {
      await render(query);
      return renderOptions.resolveClientEntry(file, true);
    },
    load: (chunk: string) => renderOptions.loadServerModuleRsc(chunk),
    require: (id: number, moduleExports: object): any =>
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
  expect(id).toBe(
    createModuleId('/app/actions.ts', { platform: 'web', environment: 'react-server' })
  );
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
  const id = createModuleId('/app/actions.ts', { platform: 'web', environment: 'react-server' });
  expect(manifest).toEqual({ './actions.ts': [id, 'actions.js', ['save']] });
  expect(files.get('_expo/rsc/web/action-manifest.js').contents).toBe(
    'module.exports = ' + JSON.stringify(manifest)
  );
});
