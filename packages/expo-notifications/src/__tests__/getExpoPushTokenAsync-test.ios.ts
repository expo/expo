import * as Application from 'expo-application';

import { getExpoPushTokenAsync } from '../getExpoPushTokenAsync';

jest.mock('../ServerRegistrationModule', () => ({
  getInstallationIdAsync: async () => 'installation-id',
  getRegistrationInfoAsync: async () => null,
  setRegistrationInfoAsync: async () => {},
}));

afterEach(() => {
  jest.restoreAllMocks();
});

it('registers a token from the simulator for the APNs sandbox', async () => {
  jest.spyOn(Application, 'getIosPushNotificationServiceEnvironmentAsync').mockResolvedValue(null);
  jest
    .spyOn(Application, 'getIosApplicationReleaseTypeAsync')
    .mockResolvedValue(Application.ApplicationReleaseType.SIMULATOR);
  const fetchSpy = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(Response.json({ data: { expoPushToken: 'ExponentPushToken[token]' } }));

  await getExpoPushTokenAsync({
    projectId: 'project-id',
    applicationId: 'com.example.app',
    devicePushToken: { type: 'ios', data: 'device-token' },
  });

  expect(JSON.parse(fetchSpy.mock.lastCall![1]!.body as string)).toMatchObject({
    deviceToken: 'device-token',
    development: true,
  });
});
