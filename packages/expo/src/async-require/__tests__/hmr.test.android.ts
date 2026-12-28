import HMRClient from '../hmr';

const mockSend = jest.fn();

jest.mock('../hmrUtils', () => ({
  getFullBundlerUrl: jest.fn(() => 'https://example.exp.direct/index.bundle?platform=android'),
}));

jest.mock('../../utils/getDevServer', () => ({
  __esModule: true,
  default: () => ({ url: 'https://example.exp.direct/' }),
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

it('registers an async bundle of an HTTPS dev server on the default port', () => {
  // Android gives `setup()` the default port when the bundle URL has no port.
  HMRClient.setup('android', 'index.bundle', 'example.exp.direct', 443, true, 'https');
  mockSend.mockClear();

  HMRClient.registerBundle('https://remote.example/Remote.bundle?platform=android');
  HMRClient.registerBundle('https://example.exp.direct/AsyncScreen.bundle?platform=android');

  expect(mockSend).toHaveBeenCalledTimes(1);
  expect(JSON.parse(mockSend.mock.calls[0][0])).toEqual({
    type: 'register-entrypoints',
    entryPoints: ['https://example.exp.direct/AsyncScreen.bundle?platform=android'],
  });
});
