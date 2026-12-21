import spawnAsync from '@expo/spawn-async';

import { event } from '../../events';
import { xcrunAsync } from '../xcrun';

jest.mock('../../events', () => ({ event: jest.fn() }));

it(`throws on invalid license`, async () => {
  // Mock Simulator.app installed for CI
  jest.mocked(spawnAsync).mockImplementationOnce(() => {
    // eslint-disable-next-line no-throw-literal
    throw {
      stderr: 'Xcode license is foobar',
    };
  });

  await expect(xcrunAsync(['simctl', 'help'])).rejects.toThrow(/Xcode license is not accepted/);
  expect(spawnAsync).toHaveBeenCalledWith('xcrun', ['simctl', 'help'], undefined);
});

it(`throws on invalid setup`, async () => {
  // Mock Simulator.app installed for CI
  jest.mocked(spawnAsync).mockImplementationOnce(() => {
    // eslint-disable-next-line no-throw-literal
    throw {
      stderr: 'not a developer tool or in PATH',
    };
  });

  await expect(xcrunAsync(['simctl', 'help'])).rejects.toThrow(/sudo xcode-select -s/);
});

it(`removes the device login params from the logged command`, async () => {
  jest.mocked(spawnAsync).mockResolvedValueOnce({} as any);

  await xcrunAsync([
    'simctl',
    'openurl',
    'booted',
    'my-app://?__expo_url=http%3A%2F%2Flocalhost%3A8081&__expo_device_code=secret-code',
  ]);

  expect(event).toHaveBeenCalledWith('xcrun_run', {
    command: 'xcrun simctl openurl booted my-app://?__expo_url=http%3A%2F%2Flocalhost%3A8081',
  });
});
