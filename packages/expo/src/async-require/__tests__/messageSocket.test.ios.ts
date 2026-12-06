import { hideAgentBanner, showAgentBanner } from '../hmrUtils';

jest.mock('../hmrUtils', () => ({
  hideAgentBanner: jest.fn(),
  showAgentBanner: jest.fn(),
}));

jest.mock('../../utils/getDevServer', () => ({
  __esModule: true,
  default: () => ({ bundleLoadedFromServer: true, url: 'http://localhost:8081/' }),
}));

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  onmessage: ((message: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(public url: string) {
    MockWebSocket.instances.push(this);
  }
}

function receiveDevCommand(name: string, params: object = {}) {
  MockWebSocket.instances[0]?.onmessage?.({
    data: JSON.stringify({ method: 'sendDevCommand', params: { name, ...params } }),
  });
}

beforeAll(() => {
  // @ts-expect-error: The mock implements only what the message socket uses.
  globalThis.WebSocket = MockWebSocket;
  // jest-expo replaces the message socket module with an empty mock.
  jest.requireActual('../messageSocket');
});

it('connects to the message socket of the dev server', () => {
  expect(MockWebSocket.instances.map((socket) => socket.url)).toEqual([
    'ws://localhost:8081/message',
  ]);
});

it('shows the agent banner while Fast Refresh is paused', () => {
  receiveDevCommand('fast-refresh-paused', { agent: 'Claude' });

  expect(showAgentBanner).toHaveBeenCalledWith('Claude');
  expect(hideAgentBanner).not.toHaveBeenCalled();
});

it('hides the agent banner when Fast Refresh resumes', () => {
  receiveDevCommand('fast-refresh-resumed');

  expect(hideAgentBanner).toHaveBeenCalled();
});

it('hides the agent banner when the dev server disconnects', () => {
  jest.mocked(hideAgentBanner).mockClear();
  MockWebSocket.instances[0]?.onclose?.();

  expect(hideAgentBanner).toHaveBeenCalled();
});
