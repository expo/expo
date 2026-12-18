import type { ExpoConfig } from 'expo/config';
import type { ExportedConfig, Mod } from 'expo/config-plugins';

import withLocation from '../withLocation';

function fakeConfig(): ExpoConfig {
  return { name: 'test', slug: 'test' };
}

async function evalIosModAsync<T>(
  config: ExportedConfig,
  mod: Mod<T> | undefined,
  modResults: T
): Promise<T> {
  if (!mod) {
    throw new Error('Expected the mod to be registered');
  }
  const result = await mod({
    ...config,
    modResults,
    modRequest: {
      projectRoot: '/app',
      platformProjectRoot: '/app/ios',
      modName: 'test',
      platform: 'ios',
      introspect: true,
    },
    modRawConfig: config,
  });
  return result.modResults;
}

async function evalAndroidModAsync<T>(
  config: ExportedConfig,
  mod: Mod<T> | undefined,
  modResults: T
): Promise<T> {
  if (!mod) {
    throw new Error('Expected the mod to be registered');
  }
  const result = await mod({
    ...config,
    modResults,
    modRequest: {
      projectRoot: '/app',
      platformProjectRoot: '/app/android',
      modName: 'test',
      platform: 'android',
      introspect: true,
    },
    modRawConfig: config,
  });
  return result.modResults;
}

describe('withLocation iOS motion configuration', () => {
  it('sets expo.location.motionActivityEnabled in podfile properties when motionUsagePermission is false', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), { motionUsagePermission: false });
    const properties = await evalIosModAsync(config, config.mods?.ios?.podfileProperties, {});
    expect(properties['expo.location.motionActivityEnabled']).toBe('false');
  });

  it('removes a stale expo.location.motionActivityEnabled left by a previous prebuild without --clean when motionUsagePermission is a string', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {
      motionUsagePermission: 'Allow motion',
    });
    const properties = await evalIosModAsync(config, config.mods?.ios?.podfileProperties, {
      'expo.location.motionActivityEnabled': 'false',
    });
    expect(properties['expo.location.motionActivityEnabled']).toBeUndefined();
  });

  it('removes a stale expo.location.motionActivityEnabled left by a previous prebuild without --clean when motionUsagePermission is not provided', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {});
    const properties = await evalIosModAsync(config, config.mods?.ios?.podfileProperties, {
      'expo.location.motionActivityEnabled': 'false',
    });
    expect(properties['expo.location.motionActivityEnabled']).toBeUndefined();
  });

  it('sets NSMotionUsageDescription to the provided message', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {
      motionUsagePermission: 'Allow motion',
    });
    const infoPlist = await evalIosModAsync(config, config.mods?.ios?.infoPlist, {});
    expect(infoPlist.NSMotionUsageDescription).toBe('Allow motion');
  });

  it('sets the default NSMotionUsageDescription when not provided', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {});
    const infoPlist = await evalIosModAsync(config, config.mods?.ios?.infoPlist, {});
    expect(infoPlist.NSMotionUsageDescription).toBe(
      'Allow $(PRODUCT_NAME) to detect your current motion activity'
    );
  });

  it('deletes NSMotionUsageDescription when motionUsagePermission is false, even when supplied through ios.infoPlist', async () => {
    const config: ExportedConfig = withLocation(
      { ...fakeConfig(), ios: { infoPlist: { NSMotionUsageDescription: 'My own message' } } },
      { motionUsagePermission: false }
    );
    const infoPlist = await evalIosModAsync(config, config.mods?.ios?.infoPlist, {
      NSMotionUsageDescription: 'My own message',
    });
    expect(infoPlist.NSMotionUsageDescription).toBeUndefined();
  });

  it('writes ExpoLocation_motionActivityEnabled to Info.plist as false only when motionUsagePermission is false', async () => {
    const disabled: ExportedConfig = withLocation(fakeConfig(), { motionUsagePermission: false });
    expect(
      (await evalIosModAsync(disabled, disabled.mods?.ios?.infoPlist, {}))
        .ExpoLocation_motionActivityEnabled
    ).toBe(false);

    const enabled: ExportedConfig = withLocation(fakeConfig(), {
      motionUsagePermission: 'Allow motion',
    });
    expect(
      (
        await evalIosModAsync(enabled, enabled.mods?.ios?.infoPlist, {
          ExpoLocation_motionActivityEnabled: false,
        })
      ).ExpoLocation_motionActivityEnabled
    ).toBe(true);
  });
});

describe('withLocation iOS full accuracy message', () => {
  const DEFAULT_MESSAGE = 'Allow $(PRODUCT_NAME) to access your precise location';

  it('sets the default message when locationFullAccuracyPermission is not provided', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {});
    const infoPlist = await evalIosModAsync(config, config.mods?.ios?.infoPlist, {});
    expect(infoPlist.NSLocationTemporaryUsageDescriptionDictionary).toEqual({
      ExpoLocationFullAccuracy: DEFAULT_MESSAGE,
    });
  });

  it('sets the provided message', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {
      locationFullAccuracyPermission: 'Allow precise location',
    });
    const infoPlist = await evalIosModAsync(config, config.mods?.ios?.infoPlist, {});
    expect(infoPlist.NSLocationTemporaryUsageDescriptionDictionary).toEqual({
      ExpoLocationFullAccuracy: 'Allow precise location',
    });
  });

  it('does not write the dictionary when locationFullAccuracyPermission is false', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {
      locationFullAccuracyPermission: false,
    });
    const infoPlist = await evalIosModAsync(config, config.mods?.ios?.infoPlist, {});
    expect(infoPlist.NSLocationTemporaryUsageDescriptionDictionary).toBeUndefined();
  });

  it('keeps other purpose keys already in the dictionary', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {
      locationFullAccuracyPermission: 'Allow precise location',
    });
    const infoPlist = await evalIosModAsync(config, config.mods?.ios?.infoPlist, {
      NSLocationTemporaryUsageDescriptionDictionary: { Delivery: 'Track your delivery' },
    });
    expect(infoPlist.NSLocationTemporaryUsageDescriptionDictionary).toEqual({
      Delivery: 'Track your delivery',
      ExpoLocationFullAccuracy: 'Allow precise location',
    });
  });

  it('leaves other purpose keys untouched when locationFullAccuracyPermission is false', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {
      locationFullAccuracyPermission: false,
    });
    const infoPlist = await evalIosModAsync(config, config.mods?.ios?.infoPlist, {
      NSLocationTemporaryUsageDescriptionDictionary: { Delivery: 'Track your delivery' },
    });
    expect(infoPlist.NSLocationTemporaryUsageDescriptionDictionary).toEqual({
      Delivery: 'Track your delivery',
    });
  });

  it('overwrites an existing ExpoLocationFullAccuracy message with the provided one', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {
      locationFullAccuracyPermission: 'Allow precise location',
    });
    const infoPlist = await evalIosModAsync(config, config.mods?.ios?.infoPlist, {
      NSLocationTemporaryUsageDescriptionDictionary: { ExpoLocationFullAccuracy: 'Old message' },
    });
    expect(infoPlist.NSLocationTemporaryUsageDescriptionDictionary).toEqual({
      ExpoLocationFullAccuracy: 'Allow precise location',
    });
  });
});

describe('withLocation iOS reduced accuracy default', () => {
  it('sets NSLocationDefaultAccuracyReduced when isIosReducedAccuracyByDefault is true', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {
      isIosReducedAccuracyByDefault: true,
    });
    const infoPlist = await evalIosModAsync(config, config.mods?.ios?.infoPlist, {});
    expect(infoPlist.NSLocationDefaultAccuracyReduced).toBe(true);
  });

  it('does not write NSLocationDefaultAccuracyReduced when isIosReducedAccuracyByDefault is false', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {
      isIosReducedAccuracyByDefault: false,
    });
    const infoPlist = await evalIosModAsync(config, config.mods?.ios?.infoPlist, {});
    expect(infoPlist.NSLocationDefaultAccuracyReduced).toBeUndefined();
  });

  it('does not write NSLocationDefaultAccuracyReduced when isIosReducedAccuracyByDefault is not provided', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {});
    const infoPlist = await evalIosModAsync(config, config.mods?.ios?.infoPlist, {});
    expect(infoPlist.NSLocationDefaultAccuracyReduced).toBeUndefined();
  });

  it('leaves an existing NSLocationDefaultAccuracyReduced in place when isIosReducedAccuracyByDefault is not provided', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {});
    const infoPlist = await evalIosModAsync(config, config.mods?.ios?.infoPlist, {
      NSLocationDefaultAccuracyReduced: true,
    });
    expect(infoPlist.NSLocationDefaultAccuracyReduced).toBe(true);
  });
});

describe('withLocation Android precise location only for the location button', () => {
  const FINE_LOCATION = 'android.permission.ACCESS_FINE_LOCATION';

  function manifestWith(permissions: Record<string, string>[]) {
    return {
      manifest: {
        $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
        'uses-permission': permissions.map((attributes) => ({ $: attributes })),
        application: [{ $: { 'android:name': '.MainApplication' } }],
      },
    } as any;
  }

  it('adds the onlyForLocationButton flag to ACCESS_FINE_LOCATION when the option is true', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {
      isAndroidPreciseLocationOnlyForLocationButton: true,
    });
    const manifest = await evalAndroidModAsync(
      config,
      config.mods?.android?.manifest,
      manifestWith([{ 'android:name': FINE_LOCATION }])
    );
    const permission = manifest.manifest['uses-permission'].find(
      (item: any) => item.$['android:name'] === FINE_LOCATION
    );
    expect(permission.$['android:usesPermissionFlags']).toBe('onlyForLocationButton');
  });

  it('adds ACCESS_FINE_LOCATION with the flag when the manifest does not declare it yet', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {
      isAndroidPreciseLocationOnlyForLocationButton: true,
    });
    const manifest = await evalAndroidModAsync(
      config,
      config.mods?.android?.manifest,
      manifestWith([])
    );
    const fineLocation = manifest.manifest['uses-permission'].filter(
      (item: any) => item.$['android:name'] === FINE_LOCATION
    );
    expect(fineLocation).toHaveLength(1);
    expect(fineLocation[0].$['android:usesPermissionFlags']).toBe('onlyForLocationButton');
  });

  it('removes a stale onlyForLocationButton flag when the option is not provided', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {});
    const manifest = await evalAndroidModAsync(
      config,
      config.mods?.android?.manifest,
      manifestWith([
        { 'android:name': FINE_LOCATION, 'android:usesPermissionFlags': 'onlyForLocationButton' },
      ])
    );
    const permission = manifest.manifest['uses-permission'].find(
      (item: any) => item.$['android:name'] === FINE_LOCATION
    );
    expect(permission.$['android:usesPermissionFlags']).toBeUndefined();
  });

  it('leaves a different usesPermissionFlags value in place when the option is false', async () => {
    const config: ExportedConfig = withLocation(fakeConfig(), {
      isAndroidPreciseLocationOnlyForLocationButton: false,
    });
    const manifest = await evalAndroidModAsync(
      config,
      config.mods?.android?.manifest,
      manifestWith([{ 'android:name': FINE_LOCATION, 'android:usesPermissionFlags': 'other' }])
    );
    const permission = manifest.manifest['uses-permission'].find(
      (item: any) => item.$['android:name'] === FINE_LOCATION
    );
    expect(permission.$['android:usesPermissionFlags']).toBe('other');
  });
});
