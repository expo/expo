import type { ExpoConfig } from '@expo/config-types';
import { vol } from 'memfs';
import path from 'path';

import rnFixture from '../../plugins/__tests__/fixtures/react-native-project';
import { format } from '../../utils/XML';
import * as XML from '../../utils/XML';
import type { AndroidManifest } from '../Manifest';
import { getMainApplication } from '../Manifest';
import { ensureDefaultResourceXML, readResourcesXMLAsync } from '../Resources';
import * as Updates from '../Updates';

async function getFixtureManifestAsync() {
  return (await XML.parseXMLAsync(
    rnFixture['android/app/src/main/AndroidManifest.xml']
  )) as AndroidManifest;
}

const fixturesPath = path.resolve(__dirname, 'fixtures');
const sampleCodeSigningCertificatePath = path.resolve(fixturesPath, 'codeSigningCertificate.pem');

jest.mock('fs');

const fsReal = jest.requireActual('fs') as typeof import('fs');

describe('Android Updates config', () => {
  beforeEach(() => {
    vol.reset();
  });

  it('set correct values in AndroidManifest.xml', async () => {
    vol.fromJSON({
      '/app/hello': fsReal.readFileSync(sampleCodeSigningCertificatePath, 'utf-8'),
    });

    let androidManifestJson = await getFixtureManifestAsync();
    const config: ExpoConfig = {
      name: 'foo',
      sdkVersion: '37.0.0',
      runtimeVersion: {
        policy: 'sdkVersion',
      },
      slug: 'my-app',
      updates: {
        enabled: false,
        fallbackToCacheTimeout: 2000,
        checkAutomatically: 'ON_ERROR_RECOVERY',
        useEmbeddedUpdate: false,
        enableBsdiffPatchSupport: true,
        maxUpdatesToKeep: 5,
        codeSigningCertificate: 'hello',
        codeSigningMetadata: {
          alg: 'rsa-v1_5-sha256',
          keyid: 'test',
        },
        requestHeaders: {
          'expo-channel-name': 'test',
          testheader: 'test',
        },
      },
    };
    androidManifestJson = await Updates.setUpdatesConfigAsync(
      '/app',
      config,
      androidManifestJson,
      '0.11.0'
    );
    const mainApplication = getMainApplication(androidManifestJson)!;

    if (!mainApplication['meta-data']) {
      throw new Error('No meta-data found in AndroidManifest.xml');
    }

    const updateUrl = mainApplication['meta-data'].filter(
      (e) => e.$['android:name'] === 'expo.modules.updates.EXPO_UPDATE_URL'
    );
    expect(updateUrl).toHaveLength(0);

    const sdkVersion = mainApplication['meta-data'].filter(
      (e) => e.$['android:name'] === 'expo.modules.updates.EXPO_SDK_VERSION'
    );
    expect(sdkVersion).toHaveLength(0);

    const enabled = mainApplication['meta-data'].filter(
      (e) => e.$['android:name'] === 'expo.modules.updates.ENABLED'
    );
    expect(enabled).toHaveLength(1);
    expect(enabled[0]!.$['android:value']).toMatch('false');

    const hasEmbeddedUpdate = mainApplication['meta-data'].filter(
      (e) => e.$['android:name'] === 'expo.modules.updates.HAS_EMBEDDED_UPDATE'
    );
    expect(hasEmbeddedUpdate).toHaveLength(1);
    expect(hasEmbeddedUpdate[0]!.$['android:value']).toMatch('false');

    const checkOnLaunch = mainApplication['meta-data'].filter(
      (e) => e.$['android:name'] === 'expo.modules.updates.EXPO_UPDATES_CHECK_ON_LAUNCH'
    );
    expect(checkOnLaunch).toHaveLength(1);
    expect(checkOnLaunch[0]!.$['android:value']).toMatch('ERROR_RECOVERY_ONLY');

    const timeout = mainApplication['meta-data'].filter(
      (e) => e.$['android:name'] === 'expo.modules.updates.EXPO_UPDATES_LAUNCH_WAIT_MS'
    );
    expect(timeout).toHaveLength(1);
    expect(timeout[0]!.$['android:value']).toMatch('2000');

    const codeSigningCertificate = mainApplication['meta-data'].filter(
      (e) => e.$['android:name'] === 'expo.modules.updates.CODE_SIGNING_CERTIFICATE'
    );
    expect(codeSigningCertificate).toHaveLength(1);
    expect(codeSigningCertificate[0]!.$['android:value']).toMatch(
      fsReal.readFileSync(sampleCodeSigningCertificatePath, 'utf-8')
    );

    const codeSigningMetadata = mainApplication['meta-data'].filter(
      (e) => e.$['android:name'] === 'expo.modules.updates.CODE_SIGNING_METADATA'
    );
    expect(codeSigningMetadata).toHaveLength(1);
    expect(codeSigningMetadata[0]!.$['android:value']).toMatch(
      '{"alg":"rsa-v1_5-sha256","keyid":"test"}'
    );

    const requestHeaders = mainApplication['meta-data'].filter(
      (e) =>
        e.$['android:name'] === 'expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY'
    );
    expect(requestHeaders).toHaveLength(1);
    expect(requestHeaders[0]!.$['android:value']).toMatch(
      '{"expo-channel-name":"test","testheader":"test"}'
    );

    const bsdiffPatchSupport = mainApplication['meta-data'].filter(
      (e) => e.$['android:name'] === 'expo.modules.updates.ENABLE_BSDIFF_PATCH_SUPPORT'
    );
    expect(bsdiffPatchSupport).toHaveLength(1);
    expect(bsdiffPatchSupport[0]!.$['android:value']).toMatch('true');

    const maxUpdatesToKeep = mainApplication['meta-data'].filter(
      (e) => e.$['android:name'] === 'expo.modules.updates.EXPO_UPDATES_MAX_UPDATES_TO_KEEP'
    );
    expect(maxUpdatesToKeep).toHaveLength(1);
    expect(maxUpdatesToKeep[0]?.$['android:value']).toBe('5');

    const runtimeVersion = mainApplication['meta-data']?.filter(
      (e) => e.$['android:name'] === 'expo.modules.updates.EXPO_RUNTIME_VERSION'
    );
    expect(runtimeVersion).toHaveLength(1);
    expect(runtimeVersion![0]!.$['android:value']).toMatch('@string/expo_runtime_version');
  });

  describe('useReactNativeHttpClient', () => {
    const useReactNativeHttpClientKey = 'expo.modules.updates.USE_REACT_NATIVE_HTTP_CLIENT';

    async function getUseReactNativeHttpClientEntriesAsync(
      updates: ExpoConfig['updates'],
      startingManifest?: AndroidManifest
    ) {
      const config: ExpoConfig = {
        name: 'foo',
        slug: 'my-app',
        runtimeVersion: '1.0.0',
        updates,
      };
      const androidManifestJson = await Updates.setUpdatesConfigAsync(
        '/app',
        config,
        startingManifest ?? (await getFixtureManifestAsync()),
        '0.11.0'
      );
      const entries = (getMainApplication(androidManifestJson)!['meta-data'] ?? []).filter(
        (e) => e.$['android:name'] === useReactNativeHttpClientKey
      );
      return { androidManifestJson, entries };
    }

    it('writes false when useReactNativeHttpClient is false', async () => {
      const { entries } = await getUseReactNativeHttpClientEntriesAsync({
        useReactNativeHttpClient: false,
      });
      expect(entries).toHaveLength(1);
      expect(entries[0]!.$['android:value']).toBe('false');
    });

    it('writes nothing when useReactNativeHttpClient is not set', async () => {
      const { entries } = await getUseReactNativeHttpClientEntriesAsync({});
      expect(entries).toHaveLength(0);
    });

    it('removes a previous entry when useReactNativeHttpClient is set back to true', async () => {
      const { androidManifestJson } = await getUseReactNativeHttpClientEntriesAsync({
        useReactNativeHttpClient: false,
      });
      const { entries } = await getUseReactNativeHttpClientEntriesAsync(
        { useReactNativeHttpClient: true },
        androidManifestJson
      );
      expect(entries).toHaveLength(0);
    });
  });

  describe('Runtime version tests', () => {
    const sampleStringsXML = `
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<resources>
</resources>`;

    beforeAll(async () => {
      const directoryJSON = {
        './android/app/src/main/res/values/strings.xml': sampleStringsXML,
      };
      vol.fromJSON(directoryJSON, '/app');
    });

    it('Correct metadata written to Android manifest with appVersion policy', async () => {
      vol.fromJSON({
        '/app/hello': fsReal.readFileSync(sampleCodeSigningCertificatePath, 'utf-8'),
      });

      let androidManifestJson = await getFixtureManifestAsync();
      const config: ExpoConfig = {
        name: 'foo',
        version: '37.0.0',
        slug: 'my-app',
        runtimeVersion: {
          policy: 'appVersion',
        },
      };
      androidManifestJson = await Updates.setUpdatesConfigAsync(
        '/app',
        config,
        androidManifestJson,
        '0.11.0'
      );
      const mainApplication = getMainApplication(androidManifestJson);

      const runtimeVersion = mainApplication!['meta-data']?.filter(
        (e) => e.$['android:name'] === 'expo.modules.updates.EXPO_RUNTIME_VERSION'
      );
      expect(runtimeVersion).toHaveLength(1);
      expect(runtimeVersion && runtimeVersion[0]!.$['android:value']).toMatch(
        '@string/expo_runtime_version'
      );
    });

    it('Write and clear runtime version in strings resource', async () => {
      const stringsPath = '/app/android/app/src/main/res/values/strings.xml';
      const stringsJSON = await readResourcesXMLAsync({ path: stringsPath });
      const config = {
        runtimeVersion: '1.10',
        modRequest: {
          projectRoot: '/',
        },
      } as any;
      await Updates.applyRuntimeVersionFromConfigAsync(config, stringsJSON);
      expect(format(stringsJSON)).toEqual(
        '<resources>\n  <string name="expo_runtime_version" translatable="false">1.10</string>\n</resources>'
      );

      const config2 = {
        sdkVersion: '1.10',
        modRequest: {
          projectRoot: '/',
        },
      } as any;
      await Updates.applyRuntimeVersionFromConfigAsync(config2, stringsJSON);
      expect(format(stringsJSON)).toEqual('<resources/>');
    });

    it('Marks the runtime version string non-translatable', async () => {
      const stringsPath = '/app/android/app/src/main/res/values/strings.xml';
      const stringsJSON = await readResourcesXMLAsync({ path: stringsPath });
      const config = {
        runtimeVersion: '1.10',
        modRequest: {
          projectRoot: '/',
        },
      } as any;
      await Updates.applyRuntimeVersionFromConfigAsync(config, stringsJSON);

      const runtimeVersionString = stringsJSON.resources.string?.find(
        (e) => e.$.name === 'expo_runtime_version'
      );
      expect(runtimeVersionString).toBeDefined();
      expect(runtimeVersionString!.$.translatable).toBe('false');
      expect(runtimeVersionString!._).toBe('1.10');
    });

    it('Adds translatable="false" to a runtime version string written by an older plugin version', async () => {
      const stringsJSON = ensureDefaultResourceXML({
        resources: {
          string: [
            { $: { name: 'app_name' }, _: 'foo' },
            { $: { name: 'expo_runtime_version' }, _: '1.9' },
          ],
        },
      });
      const config = {
        runtimeVersion: '1.10',
        modRequest: {
          projectRoot: '/',
        },
      } as any;
      await Updates.applyRuntimeVersionFromConfigAsync(config, stringsJSON);

      expect(format(stringsJSON)).toEqual(
        '<resources>\n  <string name="app_name">foo</string>\n  <string name="expo_runtime_version" translatable="false">1.10</string>\n</resources>'
      );
    });

    afterAll(async () => {
      vol.reset();
    });
  });
});

it('removes a stale retention setting when the option is omitted', async () => {
  const config = {
    slug: 'my-app',
    runtimeVersion: '1.0.0',
    updates: { url: 'https://u.expo.dev/x', maxUpdatesToKeep: 5 },
  };
  const configured = await Updates.setUpdatesConfigAsync(
    '/app',
    config,
    await getFixtureManifestAsync()
  );
  const cleared = await Updates.setUpdatesConfigAsync(
    '/app',
    { ...config, updates: { url: config.updates.url } },
    configured
  );
  expect(
    getMainApplication(cleared)!['meta-data']?.filter(
      (item) => item.$['android:name'] === Updates.Config.MAX_UPDATES_TO_KEEP
    )
  ).toEqual([]);
});
