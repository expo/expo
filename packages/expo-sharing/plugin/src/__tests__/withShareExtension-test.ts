import { ExportedConfig } from '@expo/config-plugins';
import { ExpoConfig } from '@expo/config-types';
import plist from '@expo/plist';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { ShareExtensionConfigPluginProps } from '../sharingPlugin.types';
import withShareExtension from '../withShareExtension';

async function getAndroidShareIntoScheme(
  config: ExpoConfig,
  props: ShareExtensionConfigPluginProps
): Promise<unknown> {
  const { mods } = withShareExtension(config, props) as ExportedConfig;
  const stringsMod = mods?.android?.strings;
  if (!stringsMod) {
    throw new Error('Expected android.strings mod to be registered');
  }
  const result = await stringsMod({
    ...config,
    modRequest: {
      projectRoot: '/tmp',
      platformProjectRoot: '/tmp/android',
      modName: 'strings',
      platform: 'android',
      introspect: false,
    },
    modResults: { resources: {} },
    modRawConfig: config,
  });
  const item = result.modResults.resources.string?.find(
    (entry) => entry.$.name === 'share_into_scheme'
  );
  return item?._;
}

async function getIosMainTargetUrlScheme(
  config: ExpoConfig,
  props: ShareExtensionConfigPluginProps
): Promise<unknown> {
  const { mods } = withShareExtension(config, props) as ExportedConfig;
  const dangerousMod = mods?.ios?.dangerous;
  if (!dangerousMod) {
    throw new Error('Expected ios.dangerous mod to be registered');
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-sharing-test-'));
  try {
    await dangerousMod({
      ...config,
      modRequest: {
        projectRoot: tmpDir,
        platformProjectRoot: tmpDir,
        modName: 'dangerous',
        platform: 'ios',
        introspect: false,
      },
      modResults: undefined,
      modRawConfig: config,
    });
    const infoPlistPath = path.join(tmpDir, 'expo-sharing-extension', 'Info.plist');
    const parsed = plist.parse(fs.readFileSync(infoPlistPath, 'utf8')) as Record<string, unknown>;
    return parsed.MainTargetUrlScheme;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function createConfig(overrides: Partial<ExpoConfig>): ExpoConfig {
  return {
    name: 'test-app',
    slug: 'test-app',
    ios: { bundleIdentifier: 'com.example.test' },
    android: { package: 'com.example.test' },
    _internal: { projectRoot: '/tmp', isDebug: false },
    ...overrides,
  };
}

describe('withShareExtension URL scheme resolution', () => {
  it('uses the first entry when top-level scheme is an array on Android', async () => {
    const config = createConfig({ scheme: ['first', 'second'] });
    expect(await getAndroidShareIntoScheme(config, { android: { enabled: true } })).toBe('first');
  });

  it('uses android.scheme when top-level scheme is not set', async () => {
    const config = createConfig({
      android: { package: 'com.example.test', scheme: 'android-only' },
    });
    expect(await getAndroidShareIntoScheme(config, { android: { enabled: true } })).toBe(
      'android-only'
    );
  });

  it('uses the first entry when android.scheme is an array', async () => {
    const config = createConfig({
      android: { package: 'com.example.test', scheme: ['android-first', 'android-second'] },
    });
    expect(await getAndroidShareIntoScheme(config, { android: { enabled: true } })).toBe(
      'android-first'
    );
  });

  it('uses the first entry when top-level scheme is an array on iOS', async () => {
    const config = createConfig({ scheme: ['first', 'second'] });
    expect(await getIosMainTargetUrlScheme(config, { ios: { enabled: true } })).toBe('first');
  });

  it('uses ios.scheme when top-level scheme is not set', async () => {
    const config = createConfig({
      ios: { bundleIdentifier: 'com.example.test', scheme: 'ios-only' },
    });
    expect(await getIosMainTargetUrlScheme(config, { ios: { enabled: true } })).toBe('ios-only');
  });

  it('uses the first entry when ios.scheme is an array', async () => {
    const config = createConfig({
      ios: { bundleIdentifier: 'com.example.test', scheme: ['ios-first', 'ios-second'] },
    });
    expect(await getIosMainTargetUrlScheme(config, { ios: { enabled: true } })).toBe('ios-first');
  });
});
