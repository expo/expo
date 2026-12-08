import HMRClient from '../hmr';
import { reload } from '../hmrUtils';

const listeners: Record<string, ((...args: any[]) => void)[]> = {};
const mockReactNativeRegisterBundle = jest.fn();

function emit(event: string, ...args: any[]) {
  const handlers = listeners[event];
  if (!handlers?.length) {
    throw new Error(`No "${event}" handler was registered on the Metro HMR client`);
  }
  handlers.forEach((handler) => handler(...args));
}

jest.mock('../hmrUtils', () => ({
  getConnectionError: jest.fn(() => 'Cannot connect to Expo CLI.'),
  getFullBundlerUrl: jest.fn(() => 'http://localhost:8081/index.bundle?platform=ios'),
  handleCompileError: jest.fn(),
  hideLoading: jest.fn(),
  reload: jest.fn(),
  resetErrorOverlay: jest.fn(),
  showDisconnectedBanner: jest.fn(),
  showLoading: jest.fn(),
}));

jest.mock('@expo/metro/metro-runtime/modules/HMRClient', () => ({
  __esModule: true,
  default: class {
    on(event: string, handler: (...args: any[]) => void) {
      (listeners[event] ??= []).push(handler);
    }
    send = jest.fn();
    enable = jest.fn();
    disable = jest.fn();
    close = jest.fn();
    isEnabled = jest.fn(() => true);
    hasPendingUpdates = jest.fn(() => false);
  },
}));

jest.mock('react-native/Libraries/Utilities/HMRClient', () => ({
  __esModule: true,
  default: {
    registerBundle: mockReactNativeRegisterBundle,
  },
}));

it('registers an async bundle with the React Native HMR client before Expo setup', () => {
  const requestUrl = 'http://localhost:8081/AsyncScreen.bundle?platform=ios';

  HMRClient.registerBundle(requestUrl);

  expect(mockReactNativeRegisterBundle).toHaveBeenCalledWith(requestUrl);
});

it('reloads through the platform reload helper when an async bundle is registered after Metro disconnected', () => {
  HMRClient.setup('ios', 'index.bundle', 'localhost', 8081, true, 'http');

  // Metro's socket closes, which sets `hmrUnavailableReason`.
  emit('close', { code: 1006, reason: 'connection failed' });

  // An async chunk finishes loading afterwards. On native there is no
  // `window.location` unless `@expo/metro-runtime` is installed, so this must
  // not go through `window.location.reload()`.
  HMRClient.registerBundle('http://localhost:8081/AsyncScreen.bundle?platform=ios');

  expect(reload).toHaveBeenCalled();
});

function setupIsolatedClient() {
  let hmrUtils!: jest.Mocked<typeof import('../hmrUtils')>;
  jest.isolateModules(() => {
    hmrUtils = require('../hmrUtils');
    const client: typeof HMRClient = require('../hmr').default;
    client.setup('ios', 'index.bundle', 'localhost', 8081, true, 'http');
  });
  return hmrUtils;
}

describe('disconnected banner', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    for (const event of Object.keys(listeners)) {
      delete listeners[event];
    }
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('shows when the dev server closes the connection after an update', () => {
    const { showDisconnectedBanner } = setupIsolatedClient();
    emit('update-start', { isInitialUpdate: true });
    emit('update-done');

    emit('close', { code: 1006, reason: 'connection failed' });

    expect(showDisconnectedBanner).toHaveBeenCalledTimes(1);
  });

  test('stays when the connection closes after an error that ends Fast Refresh', () => {
    const { hideLoading, showDisconnectedBanner } = setupIsolatedClient();
    emit('update-start', { isInitialUpdate: true });
    emit('update-done');

    emit('error', { type: 'GraphNotFoundError', message: 'The graph was not found' });
    emit('close', { code: 1000, reason: '' });

    expect(showDisconnectedBanner).toHaveBeenCalledTimes(1);
    const lastHide = Math.max(...hideLoading.mock.invocationCallOrder);
    const firstBanner = Math.min(...showDisconnectedBanner.mock.invocationCallOrder);
    expect(lastHide).toBeLessThan(firstBanner);
  });
});
