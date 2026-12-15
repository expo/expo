import type { Device } from '../../../start/platforms/android/adb';
import {
  DeviceABI,
  getDeviceABIsAsync,
  getAttachedDevicesAsync,
} from '../../../start/platforms/android/adb';
import { CommandError } from '../../../utils/errors';
import { resolveGradlePropsAsync } from '../resolveGradlePropsAsync';

jest.mock('../../../start/platforms/android/adb', () => ({
  DeviceABI: jest.requireActual('../../../start/platforms/android/adb').DeviceABI,
  getDeviceABIsAsync: jest.fn(),
  getAttachedDevicesAsync: jest.fn(),
}));

const testDevice: Device = { name: 'Test', type: 'emulator', isAuthorized: true, isBooted: true };

describe(resolveGradlePropsAsync, () => {
  it(`throws when variant is not a string`, async () => {
    await expect(resolveGradlePropsAsync('/', { variant: 123 as any }, testDevice)).rejects.toThrow(
      CommandError
    );
  });

  it('returns without variant', async () => {
    expect(await resolveGradlePropsAsync('/', { allArch: true }, testDevice)).toEqual({
      apkVariantDirectory: '/android/app/build/outputs/apk/debug',
      appName: 'app',
      buildType: 'debug',
      flavors: [],
      architectures: '',
    });
  });

  it('returns with standard variant "debug" and "release"', async () => {
    expect(
      await resolveGradlePropsAsync('/', { variant: 'debug', allArch: true }, testDevice)
    ).toEqual({
      apkVariantDirectory: '/android/app/build/outputs/apk/debug',
      appName: 'app',
      buildType: 'debug',
      flavors: [],
      architectures: '',
    });
    expect(
      await resolveGradlePropsAsync('/', { variant: 'Release', allArch: true }, testDevice)
    ).toEqual({
      apkVariantDirectory: '/android/app/build/outputs/apk/release',
      appName: 'app',
      buildType: 'release',
      flavors: [],
      architectures: '',
    });
  });

  // See: https://developer.android.com/build/build-variants?utm_source=android-studio#resolve_matching_errors
  it('returns with custom product flavored variant "free" and "paid"', async () => {
    expect(
      await resolveGradlePropsAsync('/', { variant: 'freeDebug', allArch: true }, testDevice)
    ).toEqual({
      apkVariantDirectory: '/android/app/build/outputs/apk/free/debug',
      appName: 'app',
      buildType: 'debug',
      flavors: ['free'],
      architectures: '',
    });
    expect(
      await resolveGradlePropsAsync('/', { variant: 'paidRelease', allArch: true }, testDevice)
    ).toEqual({
      apkVariantDirectory: '/android/app/build/outputs/apk/paid/release',
      appName: 'app',
      buildType: 'release',
      flavors: ['paid'],
      architectures: '',
    });
  });

  it('returns with highly custom variant "firstSecondThird"', async () => {
    // See: https://android.googlesource.com/platform/tools/base/+/e3b89c93d5e8238d6163f4e606d4ae9c4d229ee4/build-system/gradle-core/src/main/java/com/android/build/gradle/internal/variant/VariantPathHelper.kt?autodive=0%2F%2F%2F%2F%2F#137
    // See: https://github.com/zawn/android-gradle-plugin/blob/c5d0ab91fac5a4acbe1845d3743b5ea0f896983d/builder/src/com/android/builder/core/VariantConfiguration.java#L402-L409
    // The flavor should only be one directory, rather than multiple
    expect(
      await resolveGradlePropsAsync('/', { variant: 'firstSecondThird', allArch: true }, testDevice)
    ).toEqual({
      apkVariantDirectory: '/android/app/build/outputs/apk/firstSecond/third',
      appName: 'app',
      buildType: 'third',
      flavors: ['first', 'second'],
      architectures: '',
    });
  });

  it(`returns the first compatible device architecture in a string`, async () => {
    jest.mocked(getAttachedDevicesAsync).mockResolvedValueOnce([testDevice]);
    jest.mocked(getDeviceABIsAsync).mockResolvedValueOnce([DeviceABI.armeabiV7a, DeviceABI.x86]);

    expect(await resolveGradlePropsAsync('/', {}, testDevice)).toEqual({
      apkVariantDirectory: '/android/app/build/outputs/apk/debug',
      appName: 'app',
      buildType: 'debug',
      flavors: [],
      architectures: 'armeabi-v7a',
    });
  });

  it(`returns compatible device ABI`, async () => {
    jest.mocked(getAttachedDevicesAsync).mockResolvedValueOnce([testDevice]);
    jest.mocked(getDeviceABIsAsync).mockResolvedValueOnce([
      DeviceABI.armeabi, // Not supported, should be ignored
      DeviceABI.arm64v8a,
    ]);

    expect(await resolveGradlePropsAsync('/', {}, testDevice)).toEqual({
      apkVariantDirectory: '/android/app/build/outputs/apk/debug',
      appName: 'app',
      buildType: 'debug',
      flavors: [],
      architectures: 'arm64-v8a',
    });
  });

  it(`uses the architectures passed with --arch`, async () => {
    jest.mocked(getDeviceABIsAsync).mockResolvedValueOnce([DeviceABI.x8664, DeviceABI.x86]);

    expect(
      await resolveGradlePropsAsync('/', { arch: 'x86_64, arm64-v8a,x86_64' }, testDevice)
    ).toEqual({
      apkVariantDirectory: '/android/app/build/outputs/apk/debug',
      appName: 'app',
      buildType: 'debug',
      flavors: [],
      architectures: 'x86_64,arm64-v8a',
      isDeviceArchitectureSupported: true,
    });
  });

  it(`applies --arch to non-debug variants`, async () => {
    jest.mocked(getDeviceABIsAsync).mockResolvedValueOnce([DeviceABI.arm64v8a]);

    expect(
      await resolveGradlePropsAsync('/', { variant: 'release', arch: 'arm64-v8a' }, testDevice)
    ).toMatchObject({
      buildType: 'release',
      architectures: 'arm64-v8a',
      isDeviceArchitectureSupported: true,
    });
  });

  it(`flags --arch values the device cannot run`, async () => {
    jest.mocked(getDeviceABIsAsync).mockResolvedValueOnce([DeviceABI.arm64v8a]);

    expect(await resolveGradlePropsAsync('/', { arch: 'x86_64' }, testDevice)).toMatchObject({
      architectures: 'x86_64',
      isDeviceArchitectureSupported: false,
    });
  });

  it(`throws on unsupported --arch values`, async () => {
    await expect(resolveGradlePropsAsync('/', { arch: 'x86_64,mips' }, testDevice)).rejects.toThrow(
      /Received unsupported value: mips/
    );
    await expect(resolveGradlePropsAsync('/', { arch: ',' }, testDevice)).rejects.toThrow(
      CommandError
    );
  });

  it(`throws when --arch is combined with --all-arch`, async () => {
    await expect(
      resolveGradlePropsAsync('/', { arch: 'x86_64', allArch: true }, testDevice)
    ).rejects.toThrow(/cannot be used together/);
  });
});
