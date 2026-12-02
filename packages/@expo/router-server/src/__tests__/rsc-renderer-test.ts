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
