import {
  redactDeviceLoginParams,
  redactDeviceLoginParamsFromError,
} from '../redactDeviceLoginParams';

const url = 'my-app://?__expo_url=http%3A%2F%2Flocalhost%3A8081';
const params =
  '&__expo_device_code=secret-code&__expo_device_match=42&__expo_device_client=expo-go';

describe(redactDeviceLoginParams, () => {
  it('removes the params from a launch URL', () => {
    expect(redactDeviceLoginParams(url + params)).toBe(url);
  });

  it('removes the params from a shell-quoted adb command', () => {
    expect(redactDeviceLoginParams(`adb shell 'am' 'start' '-d' '${url}${params}'`)).toBe(
      `adb shell 'am' 'start' '-d' '${url}'`
    );
  });

  it('removes the params from an intent in adb output', () => {
    expect(redactDeviceLoginParams(`Intent { dat=${url}${params} flg=0x20000000 }`)).toBe(
      `Intent { dat=${url} flg=0x20000000 }`
    );
  });

  it('keeps the other params', () => {
    expect(redactDeviceLoginParams(`${url}&other=1`)).toBe(`${url}&other=1`);
  });
});

describe(redactDeviceLoginParamsFromError, () => {
  it('removes the params from the message, stack and process output of an error', () => {
    const error = Object.assign(new Error(`has no app to handle the URI: ${url}${params}`), {
      stdout: `stdout ${url}${params}`,
      stderr: `stderr ${url}${params}`,
      output: [`stdout ${url}${params}`, `stderr ${url}${params}`],
    });

    expect(redactDeviceLoginParamsFromError(error)).toBe(error);
    expect(error.message).toBe(`has no app to handle the URI: ${url}`);
    expect(error.stack).not.toContain('__expo_device_');
    expect(error.stdout).toBe(`stdout ${url}`);
    expect(error.stderr).toBe(`stderr ${url}`);
    expect(error.output).toEqual([`stdout ${url}`, `stderr ${url}`]);
  });
});
