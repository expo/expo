import { spawnAsync as spawnAppleScriptAsync } from '@expo/osascript';
import spawnAsync from '@expo/spawn-async';

import { activateWindowAsync } from '../activateWindow';

const platform = process.platform;

function mockPlatform(value: typeof process.platform) {
  Object.defineProperty(process, 'platform', {
    value,
  });
}

beforeEach(() => {
  jest.mocked(spawnAsync).mockReset();
  jest.mocked(spawnAppleScriptAsync).mockReset();
});

afterEach(() => {
  mockPlatform(platform);
});

it(`skips on windows`, async () => {
  mockPlatform('win32');
  await expect(activateWindowAsync({ type: 'emulator', pid: 'emulator-5554' })).resolves.toBe(
    false
  );
  expect(spawnAsync).not.toHaveBeenCalled();
  expect(spawnAppleScriptAsync).not.toHaveBeenCalled();
});

it(`skips for devices`, async () => {
  mockPlatform('darwin');
  await expect(activateWindowAsync({ type: 'device', pid: 'emulator-5554' })).resolves.toBe(false);
  expect(spawnAsync).not.toHaveBeenCalled();
  expect(spawnAppleScriptAsync).not.toHaveBeenCalled();
});

it(`skips when focus is false`, async () => {
  mockPlatform('darwin');
  await expect(
    activateWindowAsync({ type: 'emulator', pid: 'emulator-5554' }, { focus: false })
  ).resolves.toBe(false);
  expect(spawnAsync).not.toHaveBeenCalled();
  expect(spawnAppleScriptAsync).not.toHaveBeenCalled();
});

it(`skips when device pid is missing or has no port`, async () => {
  mockPlatform('darwin');
  await expect(activateWindowAsync({ type: 'emulator' })).resolves.toBe(false);
  await expect(activateWindowAsync({ type: 'emulator', pid: 'emulator' })).resolves.toBe(false);
  expect(spawnAsync).not.toHaveBeenCalled();
});

it(`brings window to the front`, async () => {
  mockPlatform('darwin');
  jest
    .mocked(spawnAsync)
    .mockResolvedValueOnce({ stdout: '36420\n', stderr: '' } as any)
    .mockResolvedValueOnce({
      stdout: 'ASN:0x0-0x1234-"qemu-system-aarch64":\n',
      stderr: '',
    } as any);
  jest.mocked(spawnAppleScriptAsync).mockResolvedValueOnce({} as any);

  await expect(activateWindowAsync({ type: 'emulator', pid: 'emulator-5554' })).resolves.toBe(true);
  expect(spawnAsync).toHaveBeenNthCalledWith(
    1,
    'lsof',
    ['-n', '-i:5554', '-P', '-t', '-sTCP:LISTEN'],
    expect.objectContaining({ timeout: expect.any(Number) })
  );
  expect(spawnAsync).toHaveBeenNthCalledWith(
    2,
    'lsappinfo',
    ['find', 'pid=36420'],
    expect.objectContaining({ timeout: expect.any(Number) })
  );
  expect(spawnAppleScriptAsync).toHaveBeenCalledTimes(1);
  expect(spawnAppleScriptAsync).toHaveBeenCalledWith(
    expect.stringMatching(/36420/),
    expect.any(Object)
  );
});

it(`skips if the pid cannot be found`, async () => {
  mockPlatform('darwin');
  jest.mocked(spawnAsync).mockResolvedValueOnce({ stdout: '', stderr: '' } as any);

  await expect(activateWindowAsync({ type: 'emulator', pid: 'emulator-5554' })).resolves.toBe(
    false
  );
  expect(spawnAsync).toHaveBeenCalledTimes(1);
  expect(spawnAppleScriptAsync).not.toHaveBeenCalled();
});

it(`returns false without throwing when lsof fails`, async () => {
  mockPlatform('darwin');
  jest.mocked(spawnAsync).mockRejectedValueOnce(new Error('lsof exited with non-zero code: 1'));

  await expect(activateWindowAsync({ type: 'emulator', pid: 'emulator-5554' })).resolves.toBe(
    false
  );
  expect(spawnAsync).toHaveBeenCalledTimes(1);
  expect(spawnAppleScriptAsync).not.toHaveBeenCalled();
});

it(`skips AppleScript when LaunchServices reports no GUI app for the pid`, async () => {
  mockPlatform('darwin');
  jest
    .mocked(spawnAsync)
    .mockResolvedValueOnce({ stdout: '36420\n', stderr: '' } as any)
    .mockResolvedValueOnce({ stdout: '\n', stderr: '' } as any);

  await expect(activateWindowAsync({ type: 'emulator', pid: 'emulator-5554' })).resolves.toBe(
    false
  );
  expect(spawnAsync).toHaveBeenCalledTimes(2);
  expect(spawnAppleScriptAsync).not.toHaveBeenCalled();
});

it(`attempts AppleScript when lsappinfo is indeterminate and returns false on AppleScript error`, async () => {
  mockPlatform('darwin');
  jest
    .mocked(spawnAsync)
    .mockResolvedValueOnce({ stdout: '36420\n', stderr: '' } as any)
    .mockRejectedValueOnce(new Error('lsappinfo blocked'));
  jest.mocked(spawnAppleScriptAsync).mockRejectedValueOnce(new Error('Not authorized'));

  await expect(activateWindowAsync({ type: 'emulator', pid: 'emulator-5554' })).resolves.toBe(
    false
  );
  expect(spawnAppleScriptAsync).toHaveBeenCalledTimes(1);
});
