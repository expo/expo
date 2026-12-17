import * as Application from 'expo-application';

import PushTokenManager from '../../PushTokenManager';
import ServerRegistrationModule from '../../ServerRegistrationModule';
import type { DevicePushToken } from '../../Tokens.types';
import { updateDevicePushTokenAsync } from '../updateDevicePushTokenAsync';

const TOKEN: DevicePushToken = { type: 'ios', data: 'i-am-token' };

jest.mock('../../PushTokenManager', () => ({}));
jest.mock('../../ServerRegistrationModule', () => ({
  getInstallationIdAsync: () => 'abcdefg',
  getRegistrationInfoAsync: jest.fn(),
  setRegistrationInfoAsync: jest.fn(),
}));

declare const global: any;

const expoEndpointUrl = 'https://exp.host/--/api/v2/push/updateDeviceToken';

describe('given valid registration info', () => {
  const successResponse = {
    status: 200,
    ok: true,
  } as Response;

  const failureResponse = {
    status: 500,
    ok: false,
    text: async () => 'Server error',
  } as Response;

  let originalFetch: typeof fetch | undefined;

  beforeAll(() => {
    originalFetch = global.fetch;
    global.fetch = jest.fn();
  });

  beforeEach(() => {
    global.fetch.mockClear();
    jest
      .mocked(ServerRegistrationModule.getRegistrationInfoAsync!)
      .mockResolvedValue(JSON.stringify({ isEnabled: true }));
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('uploads and caches the address kind when an Android installation switches to FID', async () => {
    const fid = { type: 'android', data: 'same-address', fcmTargetType: 'fid' } as const;
    jest.mocked(ServerRegistrationModule.getRegistrationInfoAsync!).mockResolvedValue(
      JSON.stringify({
        isEnabled: true,
        lastRegisteredDeviceToken: {
          deviceToken: fid.data,
          type: 'fcm',
          appId: Application.applicationId,
          development: false,
          registeredAt: Date.now(),
        },
      })
    );
    global.fetch.mockResolvedValue(successResponse);
    await updateDevicePushTokenAsync(new AbortController().signal, fid);
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toMatchObject({
      type: 'fcm',
      fcmTargetType: 'fid',
      deviceToken: fid.data,
    });
    const saved = jest.mocked(ServerRegistrationModule.setRegistrationInfoAsync!).mock
      .lastCall?.[0];
    expect(JSON.parse(String(saved)).lastRegisteredDeviceToken.fcmTargetType).toBe('fid');
  });

  it('submits the request to proper URL', async () => {
    global.fetch.mockResolvedValue(successResponse);
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
    const abortController = new AbortController();
    await updateDevicePushTokenAsync(abortController.signal, TOKEN);
    warnSpy.mockRestore();
    expect(global.fetch).toHaveBeenCalledWith(expoEndpointUrl, expect.anything());
  });

  describe('when server responds with an ok status', () => {
    beforeAll(() => {
      global.fetch.mockResolvedValue(successResponse);
    });

    it('submits the request only once', async () => {
      const abortController = new AbortController();
      await updateDevicePushTokenAsync(abortController.signal, TOKEN);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });
  });

  it('retries until it succeeds whilst server responds with an error status', async () => {
    const spy = jest.spyOn(console, 'debug').mockImplementation();
    global.fetch
      .mockResolvedValueOnce(failureResponse)
      .mockResolvedValueOnce(failureResponse)
      .mockResolvedValueOnce(successResponse);
    const abortController = new AbortController();
    await updateDevicePushTokenAsync(abortController.signal, TOKEN);
    expect(global.fetch).toHaveBeenCalledTimes(3);
    spy.mockRestore();
  });

  it('retries until it succeeds if fetch throws', async () => {
    const debugSpy = jest.spyOn(console, 'debug').mockImplementation();
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
    global.fetch.mockRejectedValueOnce(new TypeError()).mockResolvedValueOnce(successResponse);
    const abortController = new AbortController();
    await updateDevicePushTokenAsync(abortController.signal, TOKEN);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    warnSpy.mockRestore();
    debugSpy.mockRestore();
  });

  it('does not retry if signal has been aborted', async () => {
    const debugSpy = jest.spyOn(console, 'debug').mockImplementation();
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
    global.fetch.mockRejectedValue(new TypeError());
    const abortController = new AbortController();
    setTimeout(() => abortController.abort(), 1000);
    await updateDevicePushTokenAsync(abortController.signal, TOKEN);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    warnSpy.mockRestore();
    debugSpy.mockRestore();
  });

  it('does not warn if fetch rejects after the signal has been aborted', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
    const abortController = new AbortController();
    global.fetch.mockImplementationOnce(() => {
      abortController.abort();
      return Promise.reject(new Error('FetchRequestCanceledException'));
    });

    await updateDevicePushTokenAsync(abortController.signal, TOKEN);

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

describe('automatic registration cache', () => {
  const originalFetch = global.fetch;
  const mockedGetRegistrationInfoAsync =
    ServerRegistrationModule.getRegistrationInfoAsync as jest.MockedFunction<
      NonNullable<typeof ServerRegistrationModule.getRegistrationInfoAsync>
    >;

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn().mockResolvedValue({ ok: true });
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('skips registration when no stored data exists', async () => {
    mockedGetRegistrationInfoAsync.mockResolvedValue(null);
    await updateDevicePushTokenAsync(new AbortController().signal, TOKEN);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('updates when stored data has no lastRegisteredDeviceToken key', async () => {
    mockedGetRegistrationInfoAsync.mockResolvedValue(JSON.stringify({ isEnabled: true }));
    await updateDevicePushTokenAsync(new AbortController().signal, TOKEN);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('skips the update when all fields match and TTL is valid', async () => {
    mockedGetRegistrationInfoAsync.mockResolvedValue(
      JSON.stringify({
        isEnabled: true,
        lastRegisteredDeviceToken: {
          deviceToken: TOKEN.data,
          appId: Application.applicationId,
          development: false,
          type: 'apns',
          registeredAt: Date.now(),
        },
      })
    );
    await updateDevicePushTokenAsync(new AbortController().signal, TOKEN);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('uploads the same FID again after a successful unregistration', async () => {
    const fid = { type: 'android', data: 'same-fid', fcmTargetType: 'fid' } as const;
    mockedGetRegistrationInfoAsync.mockResolvedValue(
      JSON.stringify({
        isEnabled: true,
        lastRegisteredDeviceToken: {
          deviceToken: fid.data,
          appId: Application.applicationId,
          development: false,
          type: 'fcm',
          fcmTargetType: 'fid',
          registeredAt: Date.now(),
        },
      })
    );
    Object.assign(PushTokenManager, { fcmRegistrationGeneration: 'after-unregister' });
    try {
      await updateDevicePushTokenAsync(new AbortController().signal, fid);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    } finally {
      Object.assign(PushTokenManager, { fcmRegistrationGeneration: undefined });
    }
  });

  it('updates when deviceToken differs', async () => {
    mockedGetRegistrationInfoAsync.mockResolvedValue(
      JSON.stringify({
        isEnabled: true,
        lastRegisteredDeviceToken: {
          deviceToken: 'different-token',
          appId: Application.applicationId,
          development: false,
          type: 'apns',
          registeredAt: Date.now(),
        },
      })
    );
    await updateDevicePushTokenAsync(new AbortController().signal, TOKEN);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('updates when TTL has expired', async () => {
    const eightDaysAgo = Date.now() - 8 * 24 * 60 * 60 * 1000;
    mockedGetRegistrationInfoAsync.mockResolvedValue(
      JSON.stringify({
        isEnabled: true,
        lastRegisteredDeviceToken: {
          deviceToken: TOKEN.data,
          appId: Application.applicationId,
          development: false,
          type: 'apns',
          registeredAt: eightDaysAgo,
        },
      })
    );
    await updateDevicePushTokenAsync(new AbortController().signal, TOKEN);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('updates when registeredAt is in the future (clock skew)', async () => {
    const oneHourInFuture = Date.now() + 60 * 60 * 1000;
    mockedGetRegistrationInfoAsync.mockResolvedValue(
      JSON.stringify({
        isEnabled: true,
        lastRegisteredDeviceToken: {
          deviceToken: TOKEN.data,
          appId: Application.applicationId,
          development: false,
          type: 'apns',
          registeredAt: oneHourInFuture,
        },
      })
    );
    await updateDevicePushTokenAsync(new AbortController().signal, TOKEN);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('preserves the registration when its settings cannot be read', async () => {
    mockedGetRegistrationInfoAsync.mockRejectedValue(new Error('keychain error'));
    await expect(updateDevicePushTokenAsync(new AbortController().signal, TOKEN)).rejects.toThrow(
      'keychain error'
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
