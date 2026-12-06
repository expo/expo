import { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { TextDecoder } from 'node:util';
import { decodeReply } from 'react-server-dom-webpack/server';

import { renderRsc } from '../rsc/rsc-renderer';

jest.mock('@expo/metro-runtime/rsc/runtime', () => ({}));
jest.mock('react-server-dom-webpack/server', () => ({
  decodeReply: jest.fn(),
  renderToReadableStream: jest.fn(() => new (require('node:stream/web').ReadableStream)()),
}));

const Stream = NodeReadableStream as unknown as typeof ReadableStream;
const originalFlag = process.env.EXPO_UNSTABLE_SERVER_FUNCTIONS;
const resolveClientEntry = jest.fn(() => ({ id: 'action', chunks: [] }));

Object.assign(globalThis, { __METRO_GLOBAL_PREFIX__: '', TextDecoder });

beforeEach(() => {
  process.env.EXPO_UNSTABLE_SERVER_FUNCTIONS = '1';
  jest.mocked(decodeReply).mockReset();
  resolveClientEntry.mockClear();
});

afterAll(() => {
  if (originalFlag === undefined) delete process.env.EXPO_UNSTABLE_SERVER_FUNCTIONS;
  else process.env.EXPO_UNSTABLE_SERVER_FUNCTIONS = originalFlag;
});

function render(overrides: Partial<Parameters<typeof renderRsc>[0]> = {}) {
  return renderRsc(
    {
      config: {},
      input: 'ACTION_./actions.ts/save',
      context: undefined,
      method: 'POST',
      headers: { 'expo-platform': 'web' },
      body: new Stream({
        start(controller) {
          controller.enqueue(new Uint8Array([91, 93]));
          controller.close();
        },
      }),
      ...overrides,
    },
    {
      isExporting: false,
      entries: { default: { renderEntries: jest.fn(async () => ({})) } } as any,
      resolveClientEntry,
      loadServerModuleRsc: jest.fn(),
    }
  );
}

it.each<Partial<Parameters<typeof renderRsc>[0]>>([
  { method: 'GET' as const },
  { headers: { 'sec-fetch-site': 'cross-site' } },
  { headers: {} },
])('rejects invalid requests before decoding their body: %j', async (overrides) => {
  await expect(render({ input: 'index', ...overrides })).rejects.toThrow(/rejected/);
  expect(decodeReply).not.toHaveBeenCalled();
});

it('does not resolve body references when functions are disabled', async () => {
  delete process.env.EXPO_UNSTABLE_SERVER_FUNCTIONS;
  jest.mocked(decodeReply).mockImplementation(async (_body, config) => {
    return (config as any)['./actions.ts#save'];
  });
  await expect(render({ input: 'index' })).rejects.toThrow(/not enabled/);
  expect(resolveClientEntry).not.toHaveBeenCalled();
});

it('rejects server functions before decoding their body when disabled', async () => {
  delete process.env.EXPO_UNSTABLE_SERVER_FUNCTIONS;
  await expect(render()).rejects.toThrow(/not enabled/);
  expect(decodeReply).not.toHaveBeenCalled();
});

it('rejects a body with a Content-Length over 1 MiB before reading it', async () => {
  const body = new Stream({ pull: jest.fn() });
  await expect(
    render({ body, headers: { 'expo-platform': 'web', 'content-length': `${1024 * 1024 + 1}` } })
  ).rejects.toThrow(/exceeds the 1048576 byte limit/);
  expect(body.locked).toBe(false);
  expect(decodeReply).not.toHaveBeenCalled();
});

it.each([undefined, 'multipart/form-data; boundary=x'])(
  'rejects a streamed body over 1 MiB before decoding it: %s',
  async (contentType) => {
    const body = new Stream({
      start(controller) {
        controller.enqueue(new Uint8Array(1024 * 1024));
        controller.enqueue(new Uint8Array(1));
        controller.close();
      },
    });
    await expect(render({ body, contentType })).rejects.toThrow(/exceeds the 1048576 byte limit/);
    expect(decodeReply).not.toHaveBeenCalled();
  }
);

it('decodes multipart bodies without changing their parts', async () => {
  const formData = new FormData();
  formData.append('0', '  a\r\n\r\nb  ');
  formData.append('1', new Blob([new Uint8Array([0xff, 0x00, 0x80])]), 'file.bin');
  const request = new Request('http://localhost', { method: 'POST', body: formData });
  await render({
    input: 'index',
    body: request.body!,
    contentType: request.headers.get('content-type')!,
  });
  const decoded = jest.mocked(decodeReply).mock.calls[0]![0] as FormData;
  expect(decoded.get('0')).toBe('  a\r\n\r\nb  ');
  expect([...new Uint8Array(await (decoded.get('1') as Blob).arrayBuffer())]).toEqual([
    0xff, 0x00, 0x80,
  ]);
});

it.each(['abc', '1e7', '0x200000', ''])(
  'rejects an invalid Content-Length before reading the body: %j',
  async (contentLength) => {
    await expect(
      render({ headers: { 'expo-platform': 'web', 'content-length': contentLength } })
    ).rejects.toThrow(/Invalid Content-Length header/);
    expect(decodeReply).not.toHaveBeenCalled();
  }
);

it('rejects an invalid multipart body before decoding it', async () => {
  await expect(
    render({ input: 'index', contentType: 'multipart/form-data; boundary=x' })
  ).rejects.toMatchObject({ name: 'TypeError' });
  expect(decodeReply).not.toHaveBeenCalled();
});
