import { createHandlersFactory } from '../createHandlersFactory';
import type {
  NetworkGetResponseBody,
  NetworkReceivedResponseBody,
} from '../messageHandlers/NetworkResponse';
import { pageIsSupported } from '../pageIsSupported';
import type { DebuggerRequest, DeviceRequest } from '../types';
import { mockConnection } from './mockConnection';

jest.mock('../pageIsSupported');

afterEach(() => {
  delete process.env.EXPO_UNSTABLE_CORE_NETWORK_INSPECTOR;
});

it('returns `null` for unsupported page', () => {
  jest.mocked(pageIsSupported).mockReturnValue(false);

  const factory = createHandlersFactory();
  const connection = mockConnection();

  expect(factory(connection)).toBeNull();
});

it('returns custom handlers for supported page', () => {
  process.env.EXPO_UNSTABLE_CORE_NETWORK_INSPECTOR = '0';
  jest.mocked(pageIsSupported).mockReturnValue(true);

  const factory = createHandlersFactory();
  const connection = mockConnection();

  expect(factory(connection)).toMatchObject({
    handleDeviceMessage: expect.any(Function),
    handleDebuggerMessage: expect.any(Function),
  });
});

it('can intercept device and debugger messages', () => {
  process.env.EXPO_UNSTABLE_CORE_NETWORK_INSPECTOR = '0';
  jest.mocked(pageIsSupported).mockReturnValue(true);

  const factory = createHandlersFactory();
  const connection = mockConnection();
  const handlers = factory(connection);

  expect(handlers).not.toBeNull();

  // Intercepted by NetworkResponseHandler.handleDeviceMessage
  const deviceMessage: DeviceRequest<NetworkReceivedResponseBody> = {
    method: 'Expo(Network.receivedResponseBody)',
    params: { requestId: '1', base64Encoded: true, body: '' },
  };

  // Test if device message is intercepted (not sent to debugger)
  expect(handlers?.handleDeviceMessage(deviceMessage as any)).toBe(true);

  // Intercepted by NetworkResponseHandler.handleDebuggerMessage
  const debuggerMessage: DebuggerRequest<NetworkGetResponseBody> = {
    id: 420,
    method: 'Network.getResponseBody',
    params: { requestId: '1' },
  };

  // Test if debugger message is intercepted (not sent to device)
  expect(handlers?.handleDebuggerMessage(debuggerMessage as any)).toBe(true);
});
