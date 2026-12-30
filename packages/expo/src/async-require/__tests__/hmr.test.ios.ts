import HMRClient from '../hmr';
import { reload } from '../hmrUtils';

const listeners: Record<string, ((...args: any[]) => void)[]> = {};
const mockSend = jest.fn();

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

jest.mock('../../utils/getDevServer', () => ({
  __esModule: true,
  default: () => ({ url: 'http://localhost:8081/' }),
}));

jest.mock('@expo/metro/metro-runtime/modules/HMRClient', () => ({
  __esModule: true,
  default: class {
    on(event: string, handler: (...args: any[]) => void) {
      (listeners[event] ??= []).push(handler);
    }
    send = mockSend;
    enable = jest.fn();
    disable = jest.fn();
    close = jest.fn();
    isEnabled = jest.fn(() => true);
    hasPendingUpdates = jest.fn(() => false);
  },
}));

beforeAll(() => {
  HMRClient.setup('ios', 'index.bundle', 'localhost', 8081, true, 'http');
});

it('does not register an async bundle that another server serves', () => {
  mockSend.mockClear();

  HMRClient.registerBundle('http://localhost:8082/Remote.bundle?platform=ios');
  HMRClient.registerBundle('http://localhost:8081/AsyncScreen.bundle?platform=ios');

  expect(mockSend).toHaveBeenCalledTimes(1);
  expect(JSON.parse(mockSend.mock.calls[0][0])).toEqual({
    type: 'register-entrypoints',
    entryPoints: ['http://localhost:8081/AsyncScreen.bundle?platform=ios'],
  });
});

it('reloads through the platform reload helper when an async bundle is registered after Metro disconnected', () => {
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

describe('HMR events', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    for (const event of Object.keys(listeners)) {
      delete listeners[event];
    }
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('clears a compile error when an edit restores the last successful revision', () => {
    const { handleCompileError, resetErrorOverlay } = setupIsolatedClient();
    const update = { added: [], modified: [], deleted: [], revisionId: 'original' };
    const error = { type: 'TransformError', message: 'Unexpected token', revisionId: 'original' };

    emit('update-start', {});
    emit('error', error);
    emit('update-done');
    expect(handleCompileError).toHaveBeenCalledWith(error);

    emit('update', { ...update, isInitialUpdate: true });
    emit('update', { ...update, revisionId: 'another-bundle' });
    expect(resetErrorOverlay).not.toHaveBeenCalled();

    emit('update-start', {});
    emit('update', update);
    emit('update-done');
    expect(resetErrorOverlay).toHaveBeenCalledTimes(1);

    emit('update', update);
    expect(resetErrorOverlay).toHaveBeenCalledTimes(1);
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
