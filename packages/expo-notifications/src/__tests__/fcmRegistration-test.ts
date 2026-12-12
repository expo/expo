import PushTokenManager from '../PushTokenManager';
import { addPushTokenListener } from '../TokenEmitter';
import { getDevicePushTokenAsync } from '../getDevicePushTokenAsync';
import { getExpoPushTokenAsync } from '../getExpoPushTokenAsync';

jest.mock('expo', () => ({
  ...jest.requireActual('expo'),
  Platform: { OS: 'android' },
}));
jest.mock('../DevicePushTokenAutoRegistration.fx', () => ({
  setAutoServerRegistrationEnabledAsync: jest.fn(),
}));
jest.mock('../warnOfExpoGoPushUsage', () => ({ warnOfExpoGoPushUsage: jest.fn() }));
jest.mock('../PushTokenManager', () => ({
  isFcmInstallationIdEnabled: true,
  fcmRegistrationGeneration: undefined,
  getDevicePushTokenAsync: jest.fn(async () => 'legacy-token'),
  getFcmInstallationIdAsync: jest.fn(async () => 'registered-fid'),
  addListener: (name: string, handler: (event: { devicePushToken: string }) => void) => {
    mockListeners.set(name, handler);
    return { remove: jest.fn() };
  },
}));

const mockListeners = new Map<string, (event: { devicePushToken: string }) => void>();

it('gets the registered FID and reports the same address to listeners', async () => {
  const listener = jest.fn();
  addPushTokenListener(listener);
  mockListeners.get('onFcmRegistered')?.({ devicePushToken: 'registered-fid' });
  mockListeners.get('onFcmRegistered')?.({ devicePushToken: 'registered-fid' });
  const expected = { type: 'android', data: 'registered-fid', fcmTargetType: 'fid' };
  await expect(getDevicePushTokenAsync()).resolves.toEqual(expected);
  expect(listener.mock.calls).toEqual([[expected]]);
});

it('labels addresses from an older Android binary as registration tokens', async () => {
  Object.assign(PushTokenManager, { isFcmInstallationIdEnabled: undefined });
  try {
    const listener = jest.fn();
    addPushTokenListener(listener);
    mockListeners.get('onDevicePushToken')?.({ devicePushToken: 'legacy-token' });
    const expected = { type: 'android', data: 'legacy-token', fcmTargetType: 'token' };
    await expect(getDevicePushTokenAsync()).resolves.toEqual(expected);
    expect(listener).toHaveBeenCalledWith(expected);
  } finally {
    Object.assign(PushTokenManager, { isFcmInstallationIdEnabled: true });
  }
});

it('reports the same FID when an unregistered installation registers again', () => {
  const listener = jest.fn();
  addPushTokenListener(listener);
  const event = { devicePushToken: 'registered-fid' };
  const emit = mockListeners.get('onFcmRegistered')!;
  emit(event);
  Object.assign(PushTokenManager, { fcmRegistrationGeneration: 'after-unregister' });
  try {
    emit(event);
    emit(event);
    expect(listener).toHaveBeenCalledTimes(2);
  } finally {
    Object.assign(PushTokenManager, { fcmRegistrationGeneration: undefined });
  }
});

it('uses the supplied address kind for initial registration', async () => {
  const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({ data: { expoPushToken: 'ExponentPushToken[test]' } }),
  } as Response);
  const options = { projectId: 'project', applicationId: 'app', deviceId: 'device' };
  try {
    await getExpoPushTokenAsync(options);
    await getExpoPushTokenAsync({
      ...options,
      devicePushToken: { type: 'android', data: 'caller-supplied-legacy-token' },
    });
    const bodies = fetchSpy.mock.calls.map(([, request]) => JSON.parse(String(request?.body)));
    expect(bodies[0]).toMatchObject({
      deviceToken: 'registered-fid',
      type: 'fcm',
      fcmTargetType: 'fid',
    });
    expect(bodies[1]).toMatchObject({
      deviceToken: 'caller-supplied-legacy-token',
      type: 'fcm',
      fcmTargetType: 'token',
    });
  } finally {
    fetchSpy.mockRestore();
  }
});
