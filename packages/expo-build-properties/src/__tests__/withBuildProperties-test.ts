import type {
  AndroidConfig,
  ExportedConfig,
  ExportedConfigWithProps,
  InfoPlist,
} from 'expo/config-plugins';
import {
  WarningAggregator,
  withGradleProperties,
  withInfoPlist,
  withPodfileProperties,
} from 'expo/config-plugins';

import type { PluginConfigType } from '../pluginConfig';
import { withBuildProperties } from '../withBuildProperties';
import { compileMockModWithResultsAsync } from './mockMods';

jest.mock('expo/config-plugins', () => {
  const plugins = jest.requireActual('expo/config-plugins');
  return {
    ...plugins,
    withDangerousMod: jest.fn().mockImplementation((config) => config),
    withInfoPlist: jest.fn().mockImplementation((config) => config),
    WarningAggregator: { addWarningIOS: jest.fn() },
  };
});

// These two mocks are for the internal imports in `createBuildGradlePropsConfigPlugin`
jest.mock('@expo/config-plugins/build/plugins/android-plugins', () => {
  const plugins = jest.requireActual('@expo/config-plugins/build/plugins/android-plugins');
  return {
    ...plugins,
    withGradleProperties: jest.fn().mockImplementation((config) => config),
  };
});
jest.mock('@expo/config-plugins/build/plugins/ios-plugins', () => {
  const plugins = jest.requireActual('@expo/config-plugins/build/plugins/ios-plugins');
  return {
    ...plugins,
    withPodfileProperties: jest.fn().mockImplementation((config) => config),
  };
});

describe(withBuildProperties, () => {
  it('should generate new build properties', async () => {
    const pluginProps: PluginConfigType = {
      android: { compileSdkVersion: 31, targetSdkVersion: 32 },
      ios: { useFrameworks: 'static' },
    };

    const { modResults: androidModResults } = await compileMockModWithResultsAsync<
      AndroidConfig.Properties.PropertiesItem[],
      PluginConfigType
    >(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withGradleProperties,
        modResults: [],
      }
    );
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'android.compileSdkVersion',
      value: '31',
    });
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'android.targetSdkVersion',
      value: '32',
    });

    const { modResults: iosModResults } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withPodfileProperties,
        modResults: {},
      }
    );
    expect(iosModResults).toMatchObject({
      'ios.useFrameworks': 'static',
    });
  });

  it('should overwrite existing properties', async () => {
    const pluginProps: PluginConfigType = {
      android: { compileSdkVersion: 31 },
      ios: { useFrameworks: 'static' },
    };

    const { modResults: androidModResults } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withGradleProperties,
        modResults: [{ type: 'property', key: 'android.compileSdkVersion', value: '30' }],
      }
    );
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'android.compileSdkVersion',
      value: '31',
    });

    const { modResults: iosModResults } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withPodfileProperties,
        modResults: { 'ios.useFrameworks': 'dynamic' } as Record<string, string>,
      }
    );
    expect(iosModResults).toMatchObject({
      'ios.useFrameworks': 'static',
    });
  });

  it('should leave existing properties unchanged', async () => {
    const pluginProps: PluginConfigType = {};

    const { modResults: androidModResults } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withGradleProperties,
        modResults: [{ type: 'property', key: 'android.compileSdkVersion', value: '30' }],
      }
    );
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'android.compileSdkVersion',
      value: '30',
    });

    const { modResults: iosModResults } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withPodfileProperties,
        modResults: { 'ios.useFrameworks': 'dynamic' } as Record<string, string>,
      }
    );
    expect(iosModResults).toMatchObject({
      'ios.useFrameworks': 'dynamic',
    });
  });

  it('should throw an error for invalid plugin config', async () => {
    const invalidConfig = {
      android: { targetSdkVersion: 'invalidString' },
    } as any as PluginConfigType;

    expect(async () => {
      await compileMockModWithResultsAsync(
        {},
        {
          plugin: withBuildProperties,
          pluginProps: invalidConfig,
          mod: withGradleProperties,
          modResults: [{ type: 'property', key: 'android.compileSdkVersion', value: '30' }],
        }
      );
    }).rejects.toThrow();
  });

  it('should not overwrite existing properties by undefined properties', async () => {
    // Run withPodfileProperties twice
    // The first run to pass `ccacheEnabled: true`, and the second run to pass empty props.
    // Ultimately, ccacheEnabled should be true
    const { modResults } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps: { ios: { ccacheEnabled: true } },
        mod: withPodfileProperties,
        modResults: {},
      }
    );
    const { modResults: iosModResultsEnabled } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps: {},
        mod: withPodfileProperties,
        modResults,
      }
    );
    expect(iosModResultsEnabled).toMatchObject({
      'apple.ccacheEnabled': 'true',
    });
  });

  it('generates the apple.ccacheEnabled property', async () => {
    const { modResults: iosModResultsEnabled } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps: { ios: { ccacheEnabled: true } },
        mod: withPodfileProperties,
        modResults: {},
      }
    );
    expect(iosModResultsEnabled).toMatchObject({
      'apple.ccacheEnabled': 'true',
    });
  });

  it('generates the apple.privacyManifestAggregationEnabled property', async () => {
    const { modResults: iosModResultsEnabled } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps: { ios: { privacyManifestAggregationEnabled: true } },
        mod: withPodfileProperties,
        modResults: {},
      }
    );
    expect(iosModResultsEnabled).toMatchObject({
      'apple.privacyManifestAggregationEnabled': 'true',
    });
  });

  it('generates the ios.buildReactNativeFromSource property', async () => {
    const { modResults: iosModResultsEnabled } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps: { ios: { buildReactNativeFromSource: true } },
        mod: withPodfileProperties,
        modResults: {},
      }
    );
    expect(iosModResultsEnabled).toMatchObject({
      'ios.buildReactNativeFromSource': 'true',
      EX_DEV_CLIENT_NETWORK_INSPECTOR: 'true',
      'apple.privacyManifestAggregationEnabled': 'true',
    });
  });

  it('generates the ios.forceStaticLinking property', async () => {
    const { modResults: iosModResultsEnabled } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps: { ios: { forceStaticLinking: ['Test'] } },
        mod: withPodfileProperties,
        modResults: {},
      }
    );
    expect(iosModResultsEnabled).toMatchObject({
      EX_DEV_CLIENT_NETWORK_INSPECTOR: 'true',
      'ios.forceStaticLinking': '["Test"]',
    });
  });

  it('generates the apple.swiftPackages property', async () => {
    const swiftPackages = [
      {
        url: 'https://github.com/apple/swift-collections.git',
        version: '1.1.4',
        products: ['Collections'],
      },
    ];
    const { modResults } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps: { ios: { swiftPackages } },
        mod: withPodfileProperties,
        modResults: {},
      }
    );
    expect(modResults).toMatchObject({
      'apple.swiftPackages': JSON.stringify(swiftPackages),
    });
  });

  const collections = [
    {
      url: 'https://github.com/apple/swift-collections.git',
      version: '1.1.4',
      products: ['Collections'],
    },
  ];

  it('removes an existing apple.swiftPackages property when ios.swiftPackages is empty', async () => {
    const podfileProperties: Record<string, string> = {
      'apple.swiftPackages': JSON.stringify(collections),
    };
    const { modResults } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps: { ios: { swiftPackages: [] } },
        mod: withPodfileProperties,
        modResults: podfileProperties,
      }
    );
    expect(modResults).not.toHaveProperty(['apple.swiftPackages']);
  });

  // expo-brownfield applies this plugin a second time, with options of its own.
  describe('with a second call that omits ios.swiftPackages', () => {
    const { withPodfileProperties: registerPodfilePropertiesMod } = jest.requireActual<{
      withPodfileProperties: typeof withPodfileProperties;
    }>('@expo/config-plugins/build/plugins/ios-plugins');
    const secondCall: PluginConfigType = { ios: { buildReactNativeFromSource: true } };

    beforeEach(() => {
      jest.mocked(withPodfileProperties).mockImplementation(registerPodfilePropertiesMod);
    });
    afterEach(() => {
      jest.mocked(withPodfileProperties).mockImplementation((config) => config);
    });

    /**
     * Applies the second call `order` the app's call to one config, then runs the
     * podfileProperties mod that both register, once, over `podfileProperties`.
     */
    async function podfilePropertiesAfter(
      appCall: PluginConfigType,
      order: 'before' | 'after',
      podfileProperties: Record<string, string>
    ) {
      const calls = order === 'before' ? [secondCall, appCall] : [appCall, secondCall];
      const config = calls.reduce<ExportedConfig>(
        (config, props) => withBuildProperties(config, props),
        { name: 'app', slug: 'app' }
      );
      const mod = config.mods?.ios?.podfileProperties;
      if (mod == null) {
        throw new Error('Expected the podfileProperties mod to be registered');
      }
      const { modResults } = await mod({
        ...config,
        modResults: podfileProperties,
        modRequest: {
          projectRoot: '/app',
          platformProjectRoot: '/app/ios',
          modName: 'podfileProperties',
          platform: 'ios',
          introspect: false,
        },
        modRawConfig: config,
      });
      return modResults;
    }

    it.each(['before', 'after'] as const)(
      "keeps the app's apple.swiftPackages when the second call is applied %s the app's",
      async (order) => {
        const podfileProperties = await podfilePropertiesAfter(
          { ios: { swiftPackages: collections } },
          order,
          {}
        );
        expect(podfileProperties).toHaveProperty(
          ['apple.swiftPackages'],
          JSON.stringify(collections)
        );
      }
    );

    it.each(['before', 'after'] as const)(
      "removes apple.swiftPackages for an app's [] when the second call is applied %s the app's",
      async (order) => {
        const podfileProperties = await podfilePropertiesAfter(
          { ios: { swiftPackages: [] } },
          order,
          {
            'apple.swiftPackages': JSON.stringify(collections),
          }
        );
        expect(podfileProperties).not.toHaveProperty(['apple.swiftPackages']);
      }
    );
  });

  it('generates the android.buildArchs property', async () => {
    const pluginProps: PluginConfigType = {
      android: { buildArchs: ['armeabi-v7a', 'arm64-v8a'] },
    };

    const { modResults: androidModResults } = await compileMockModWithResultsAsync<
      AndroidConfig.Properties.PropertiesItem[],
      PluginConfigType
    >(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withGradleProperties,
        modResults: [],
      }
    );
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'reactNativeArchitectures',
      value: 'armeabi-v7a,arm64-v8a',
    });
  });

  it('generates the android.exclusiveMavenMirror property', async () => {
    const pluginProps: PluginConfigType = {
      android: { exclusiveMavenMirror: 'https://my.internal.proxy.net/' },
    };

    const { modResults: androidModResults } = await compileMockModWithResultsAsync<
      AndroidConfig.Properties.PropertiesItem[],
      PluginConfigType
    >(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withGradleProperties,
        modResults: [],
      }
    );
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'exclusiveEnterpriseRepository',
      value: 'https://my.internal.proxy.net/',
    });
  });

  it('generates the android.buildExpoModulesCoreFromSource property', async () => {
    const pluginProps: PluginConfigType = {
      android: { buildExpoModulesCoreFromSource: true },
    };

    const { modResults: androidModResults } = await compileMockModWithResultsAsync<
      AndroidConfig.Properties.PropertiesItem[],
      PluginConfigType
    >(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withGradleProperties,
        modResults: [],
      }
    );
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'expo.core.buildFromSource',
      value: 'true',
    });
  });

  it('does not generate the expo.core.buildFromSource property when unset', async () => {
    const { modResults: androidModResults } = await compileMockModWithResultsAsync<
      AndroidConfig.Properties.PropertiesItem[],
      PluginConfigType
    >(
      {},
      {
        plugin: withBuildProperties,
        pluginProps: { android: {} },
        mod: withGradleProperties,
        modResults: [],
      }
    );
    expect(androidModResults.map((item) => (item as any).key)).not.toContain(
      'expo.core.buildFromSource'
    );
  });

  it('generates the android.cmakeVersion property', async () => {
    const pluginProps: PluginConfigType = {
      android: { cmakeVersion: '3.31.6' },
    };

    const { modResults: androidModResults } = await compileMockModWithResultsAsync<
      AndroidConfig.Properties.PropertiesItem[],
      PluginConfigType
    >(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withGradleProperties,
        modResults: [],
      }
    );
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'android.cmakeVersion',
      value: '3.31.6',
    });
  });

  it('generates the android.reactNativeReleaseLevel property', async () => {
    const pluginProps: PluginConfigType = {
      android: { reactNativeReleaseLevel: 'canary' },
    };

    const { modResults: androidModResults } = await compileMockModWithResultsAsync<
      AndroidConfig.Properties.PropertiesItem[],
      PluginConfigType
    >(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withGradleProperties,
        modResults: [],
      }
    );
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'reactNativeReleaseLevel',
      value: 'canary',
    });
  });

  it('generates the expo.useOkHttp5 property', async () => {
    const pluginProps: PluginConfigType = {
      android: { useOkHttp5: false },
    };

    const { modResults: androidModResults } = await compileMockModWithResultsAsync<
      AndroidConfig.Properties.PropertiesItem[],
      PluginConfigType
    >(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withGradleProperties,
        modResults: [],
      }
    );
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'expo.useOkHttp5',
      value: 'false',
    });
  });

  it('generates the expo.gif.enabled property', async () => {
    const pluginProps: PluginConfigType = {
      android: { gifEnabled: false },
    };

    const { modResults: androidModResults } = await compileMockModWithResultsAsync<
      AndroidConfig.Properties.PropertiesItem[],
      PluginConfigType
    >(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withGradleProperties,
        modResults: [],
      }
    );
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'expo.gif.enabled',
      value: 'false',
    });
  });

  it('generates the expo.webp.enabled property', async () => {
    const pluginProps: PluginConfigType = {
      android: { webpEnabled: false },
    };

    const { modResults: androidModResults } = await compileMockModWithResultsAsync<
      AndroidConfig.Properties.PropertiesItem[],
      PluginConfigType
    >(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withGradleProperties,
        modResults: [],
      }
    );
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'expo.webp.enabled',
      value: 'false',
    });
  });

  it('generates the expo.webp.animated property', async () => {
    const pluginProps: PluginConfigType = {
      android: { webpAnimated: true },
    };

    const { modResults: androidModResults } = await compileMockModWithResultsAsync<
      AndroidConfig.Properties.PropertiesItem[],
      PluginConfigType
    >(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withGradleProperties,
        modResults: [],
      }
    );
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'expo.webp.animated',
      value: 'true',
    });
  });
});

describe('shared config fields', () => {
  it('should apply top-level buildReactNativeFromSource to iOS', async () => {
    const pluginProps: PluginConfigType = {
      buildReactNativeFromSource: true,
    };

    const { modResults: iosModResults } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withPodfileProperties,
        modResults: {},
      }
    );
    expect(iosModResults).toMatchObject({
      'ios.buildReactNativeFromSource': 'true',
    });
  });

  it('should apply top-level reactNativeReleaseLevel to Android', async () => {
    const pluginProps: PluginConfigType = {
      reactNativeReleaseLevel: 'experimental',
    };

    const { modResults: androidModResults } = await compileMockModWithResultsAsync<
      AndroidConfig.Properties.PropertiesItem[],
      PluginConfigType
    >(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withGradleProperties,
        modResults: [],
      }
    );
    expect(androidModResults).toContainEqual({
      type: 'property',
      key: 'reactNativeReleaseLevel',
      value: 'experimental',
    });
  });

  it('should allow platform-specific override of top-level buildReactNativeFromSource', async () => {
    const pluginProps: PluginConfigType = {
      buildReactNativeFromSource: true,
      ios: { buildReactNativeFromSource: false },
    };

    const { modResults: iosModResults } = await compileMockModWithResultsAsync(
      {},
      {
        plugin: withBuildProperties,
        pluginProps,
        mod: withPodfileProperties,
        modResults: {},
      }
    );
    expect(iosModResults).toMatchObject({
      'ios.buildReactNativeFromSource': 'false',
    });
  });
});

describe('ios.enableSceneSupport', () => {
  it('should run the scene support plugin', () => {
    const config = { sdkVersion: '58.0.0' } as any;

    withBuildProperties(config, { ios: { enableSceneSupport: true } });

    expect(WarningAggregator.addWarningIOS).toHaveBeenCalledWith(
      'ios.enableSceneSupport',
      expect.stringContaining('no longer required')
    );
  });
});

describe('ios.networkInspector', () => {
  async function compileInfoPlistAsync(pluginProps: PluginConfigType, infoPlist: InfoPlist = {}) {
    const { modResults } = await compileMockModWithResultsAsync<InfoPlist, PluginConfigType>(
      {},
      { plugin: withBuildProperties, pluginProps, mod: withInfoPlist, modResults: infoPlist }
    );
    return modResults;
  }

  it('sets EXDevClientNetworkInspector to false when disabled', async () => {
    const infoPlist = await compileInfoPlistAsync({ ios: { networkInspector: false } });
    expect(infoPlist.EXDevClientNetworkInspector).toBe(false);
  });

  it('removes an existing EXDevClientNetworkInspector when enabled', async () => {
    const infoPlist = await compileInfoPlistAsync(
      { ios: { networkInspector: true } },
      { EXDevClientNetworkInspector: false }
    );
    expect(infoPlist).not.toHaveProperty('EXDevClientNetworkInspector');
  });

  it('keeps an EXDevClientNetworkInspector set through ios.infoPlist when unset', () => {
    const infoPlist: InfoPlist = { EXDevClientNetworkInspector: false };
    jest.mocked(withInfoPlist).mockImplementation(
      (config, action) =>
        action({
          ...config,
          modResults: infoPlist,
        } as ExportedConfigWithProps<InfoPlist>) as ExportedConfig
    );
    try {
      withBuildProperties({ name: 'app', slug: 'app' }, {});
    } finally {
      jest.mocked(withInfoPlist).mockImplementation((config) => config);
    }
    expect(infoPlist.EXDevClientNetworkInspector).toBe(false);
  });
});
