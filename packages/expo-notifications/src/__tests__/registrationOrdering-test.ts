import {
  __handlePersistedRegistrationInfoAsync,
  setAutoServerRegistrationEnabledAsync,
} from '../DevicePushTokenAutoRegistration.fx';
import PushTokenManager from '../PushTokenManager';
import ServerRegistrationModule from '../ServerRegistrationModule';
import type { DevicePushToken } from '../Tokens.types';
import { getDevicePushTokenAsync } from '../getDevicePushTokenAsync';
import { getExpoPushTokenAsync } from '../getExpoPushTokenAsync';

jest.mock('expo', () => ({
  ...jest.requireActual('expo'),
  Platform: { OS: 'android' },
  isRunningInExpoGo: () => false,
}));
jest.mock('expo-application', () => ({ applicationId: 'native.app' }));
jest.mock('../getDevicePushTokenAsync');
jest.mock('../warnOfExpoGoPushUsage', () => ({ warnOfExpoGoPushUsage: jest.fn() }));
jest.mock('../PushTokenManager', () => ({
  isFcmInstallationIdEnabled: true,
  addListener: jest.fn(),
}));
jest.mock('../ServerRegistrationModule', () => ({
  getInstallationIdAsync: async () => 'native-device',
  getRegistrationInfoAsync: jest.fn().mockResolvedValue(null),
  setRegistrationInfoAsync: jest.fn(),
}));

const originalFetch = globalThis.fetch;
const response = {
  ok: true,
  json: async () => ({ data: { expoPushToken: 'ExponentPushToken[test]' } }),
} as Response;
const fetchMock = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
const nativeToken = (data: string): DevicePushToken => ({
  type: 'android',
  data,
  fcmTargetType: 'fid',
});
const options = { projectId: 'project', deviceId: 'CUSTOM-ID', applicationId: 'custom.app' };
const listener = jest.mocked(PushTokenManager.addListener).mock.calls[0]![1];
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const bodies = () => fetchMock.mock.calls.map(([, request]) => JSON.parse(String(request?.body)));
let info: string | null;

beforeEach(() => {
  info = null;
  jest
    .mocked(ServerRegistrationModule.getRegistrationInfoAsync!)
    .mockImplementation(async () => info);
  jest
    .mocked(ServerRegistrationModule.setRegistrationInfoAsync!)
    .mockImplementation(async (value) => {
      info = value;
    });
  jest.mocked(getDevicePushTokenAsync).mockResolvedValue(nativeToken('native-start'));
  globalThis.fetch = fetchMock.mockReset().mockResolvedValue(response);
});

afterAll(() => {
  globalThis.fetch = originalFetch;
});

it('keeps explicit identity for rotation and restart and records the last successful address', async () => {
  await getExpoPushTokenAsync({
    ...options,
    devicePushToken: { type: 'android', data: 'supplied' },
  });
  listener({ devicePushToken: 'native-rotation' });
  await flush();
  jest.mocked(getDevicePushTokenAsync).mockResolvedValue(nativeToken('on-restart'));
  await __handlePersistedRegistrationInfoAsync(info);
  expect(
    bodies().map(({ deviceId, appId, deviceToken, fcmTargetType }) => [
      deviceId,
      appId,
      deviceToken,
      fcmTargetType,
    ])
  ).toEqual([
    ['custom-id', 'custom.app', 'supplied', 'token'],
    ['custom-id', 'custom.app', 'native-rotation', 'fid'],
    ['custom-id', 'custom.app', 'on-restart', 'fid'],
  ]);
  expect(JSON.parse(info!).lastRegisteredDeviceToken.deviceToken).toBe('on-restart');
});

it('finishes an older update before an explicit registration replaces it, then skips a duplicate', async () => {
  info = JSON.stringify({ isEnabled: true });
  let finishUpdate!: (response: Response) => void;
  fetchMock.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishUpdate = resolve;
      })
  );
  listener({ devicePushToken: 'slow-update' });
  await flush();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const registering = getExpoPushTokenAsync({ ...options, devicePushToken: nativeToken('new') });
  await flush();
  const duringUpdate = bodies().map((body) => body.deviceToken);
  finishUpdate(response);
  await registering;
  listener({ devicePushToken: 'new' });
  await flush();
  expect(duringUpdate).toEqual(['slow-update']);
  expect(bodies().map((body) => body.deviceToken)).toEqual(['slow-update', 'new']);
  expect(JSON.parse(info!).lastRegisteredDeviceToken.deviceToken).toBe('new');
});

it('applies a rotation that arrives while the first registration is being accepted', async () => {
  let finish!: (response: Response) => void;
  fetchMock.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  const registering = getExpoPushTokenAsync(options);
  await flush();
  listener({ devicePushToken: 'new-event' });
  await flush();
  finish(response);
  await registering;
  await flush();
  expect(bodies().map((body) => body.deviceToken)).toEqual(['native-start', 'new-event']);
  expect(bodies()[1]).toMatchObject({ deviceId: 'custom-id', appId: 'custom.app' });
});

it('keeps custom endpoints independent and honors disabling while registration is in flight', async () => {
  await getExpoPushTokenAsync({ ...options, url: 'https://example.test/registration' });
  expect(info).toBeNull();
  let finish!: (response: Response) => void;
  fetchMock.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  const registering = getExpoPushTokenAsync(options);
  await flush();
  const disabling = setAutoServerRegistrationEnabledAsync(false);
  finish(response);
  await Promise.all([registering, disabling]);
  listener({ devicePushToken: 'disabled-event' });
  await flush();
  expect(info).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('reasserts the cached address when a different write may have reached the server', async () => {
  await getExpoPushTokenAsync({ ...options, devicePushToken: nativeToken('valid') });
  fetchMock.mockRejectedValueOnce(new TypeError('response lost'));
  await expect(
    getExpoPushTokenAsync({ ...options, devicePushToken: nativeToken('uncertain') })
  ).rejects.toThrow();
  listener({ devicePushToken: 'valid' });
  await flush();
  expect(bodies().map((body) => body.deviceToken)).toEqual(['valid', 'uncertain', 'valid']);
});

it('can register a new address while the previous update waits to retry', async () => {
  info = JSON.stringify({ isEnabled: true });
  jest.useFakeTimers();
  const debug = jest.spyOn(console, 'debug').mockImplementation();
  try {
    fetchMock.mockResolvedValueOnce({ ok: false, text: async () => 'retry' } as Response);
    listener({ devicePushToken: 'backing-off' });
    await jest.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await getExpoPushTokenAsync({ ...options, devicePushToken: nativeToken('replacement') });
    await jest.advanceTimersByTimeAsync(120_000);
    expect(bodies().map((body) => body.deviceToken)).toEqual(['backing-off', 'replacement']);
  } finally {
    debug.mockRestore();
    jest.useRealTimers();
  }
});

it('continues a pending native rotation when a foreground registration fails', async () => {
  info = JSON.stringify({ isEnabled: true });
  jest.useFakeTimers();
  const debug = jest.spyOn(console, 'debug').mockImplementation();
  try {
    fetchMock.mockResolvedValueOnce({ ok: false, text: async () => 'retry' } as Response);
    listener({ devicePushToken: 'retry-me' });
    await jest.advanceTimersByTimeAsync(0);
    fetchMock.mockRejectedValueOnce(new TypeError('network unavailable'));
    await expect(
      getExpoPushTokenAsync({ ...options, devicePushToken: nativeToken('failed') })
    ).rejects.toThrow();
    await jest.advanceTimersByTimeAsync(120_000);
    expect(bodies().map((body) => body.deviceToken)).toEqual(['retry-me', 'failed', 'retry-me']);
  } finally {
    debug.mockRestore();
    jest.useRealTimers();
  }
});
