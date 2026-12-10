import { createServerComponentsMiddleware } from '../createServerComponentsMiddleware';

it('uses the Forwarded protocol when X-Forwarded-Proto is absent', async () => {
  const renderRsc = jest.fn(() => new ReadableStream());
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
    ssrLoadModuleArtifacts: jest.fn(),
    ssrLoadModule: jest.fn(async (file: string | null) =>
      file?.endsWith('rsc-renderer.js') ? { renderRsc } : { default: () => ({}) }
    ) as any,
  });

  const response = await middleware.handler.POST(
    new Request('http://localhost/_flight/web/ACTION_./actions.ts/save.txt', {
      method: 'POST',
      headers: { forwarded: 'proto=https', 'expo-platform': 'web', 'x-real-ip': '127.0.0.1' },
      body: '[]',
    })
  );

  expect(response.ok).toBe(true);
  expect(renderRsc).toHaveBeenCalledWith(
    expect.objectContaining({
      headers: expect.objectContaining({ 'x-forwarded-proto': 'https' }),
    }),
    expect.anything()
  );
});
