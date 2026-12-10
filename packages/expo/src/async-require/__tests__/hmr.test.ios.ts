import HMRClient from '../hmr';

const mockSend = jest.fn();

jest.mock('../hmrUtils', () => ({
  getFullBundlerUrl: jest.fn(() => 'http://localhost:8081/index.bundle?platform=ios'),
}));

jest.mock('../getDevServer', () => ({
  __esModule: true,
  default: () => ({ url: 'http://localhost:8081/' }),
}));

jest.mock('@expo/metro/metro-runtime/modules/HMRClient', () => ({
  __esModule: true,
  default: class {
    on = jest.fn();
    send = mockSend;
    enable = jest.fn();
    hasPendingUpdates = jest.fn(() => false);
  },
}));

it('does not register an async bundle that another server serves', () => {
  HMRClient.setup('ios', 'index.bundle', 'localhost', 8081, true, 'http');
  mockSend.mockClear();

  HMRClient.registerBundle('http://localhost:8082/Remote.bundle?platform=ios');
  HMRClient.registerBundle('http://localhost:8081/AsyncScreen.bundle?platform=ios');

  expect(mockSend).toHaveBeenCalledTimes(1);
  expect(JSON.parse(mockSend.mock.calls[0][0])).toEqual({
    type: 'register-entrypoints',
    entryPoints: ['http://localhost:8081/AsyncScreen.bundle?platform=ios'],
  });
});
