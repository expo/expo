import type fs from 'fs';
import { vol } from 'memfs';
import path from 'path';

import {
  getAppVersion,
  getNativeVersion,
  getRuntimeVersionAsync,
  getSDKVersion,
  getUpdatesCheckOnLaunch,
  getUpdatesCodeSigningCertificate,
  getUpdatesCodeSigningMetadata,
  getUpdatesCodeSigningMetadataStringified,
  getUpdatesRequestHeaders,
  getUpdatesRequestHeadersStringified,
  getUpdatesEnabled,
  getUpdatesTimeout,
  getUpdatesMaxUpdatesToKeep,
  getUpdatesExcludeFromBackup,
  getUpdatesUseEmbeddedUpdate,
  getUpdateUrl,
  FINGERPRINT_RUNTIME_VERSION_SENTINEL,
} from '../Updates';

const fsReal = jest.requireActual('fs') as typeof fs;
jest.mock('fs');

const fixturesPath = path.resolve(__dirname, 'fixtures');
const sampleCodeSigningCertificatePath = path.resolve(fixturesPath, 'codeSigningCertificate.pem');

console.warn = jest.fn();

describe('shared config getters', () => {
  beforeEach(() => {
    vol.reset();
  });

  it(`returns correct default values from all getters if no value provided`, () => {
    expect(getSDKVersion({})).toBe(null);
    expect(getUpdatesCheckOnLaunch({})).toBe('ALWAYS');
    expect(getUpdatesTimeout({})).toBe(0);
    expect(getUpdatesCodeSigningCertificate('/app', {})).toBe(undefined);
    expect(getUpdatesCodeSigningMetadata({})).toBe(undefined);
    expect(getUpdatesRequestHeaders({})).toBe(undefined);

    expect(getUpdatesEnabled({})).toBe(false);
    expect(getUpdatesEnabled({ updates: {} })).toBe(false);
  });

  it(`throws when code signing metadata is provided without a certificate`, () => {
    expect(() =>
      getUpdatesCodeSigningCertificate('/app', {
        updates: { codeSigningMetadata: { alg: 'rsa-v1_5-sha256', keyid: 'test' } },
      })
    ).toThrow(
      '`updates.codeSigningMetadata` is set in the app config, but `updates.codeSigningCertificate` is not, so the app would be built without code signing'
    );
  });

  it.each(['', '   \n'])('rejects a blank signing certificate (%j)', (contents) => {
    vol.fromJSON({ '/app/cert.pem': contents });
    expect(() =>
      getUpdatesCodeSigningCertificate('/app', {
        updates: {
          codeSigningCertificate: 'cert.pem',
          codeSigningMetadata: { keyid: 'main', alg: 'rsa-v1_5-sha256' },
        },
      })
    ).toThrow('empty');
  });

  it('rejects a certificate without signing metadata', () => {
    vol.fromJSON({
      '/app/cert.pem': fsReal.readFileSync(sampleCodeSigningCertificatePath, 'utf8'),
    });
    expect(() =>
      getUpdatesCodeSigningCertificate('/app', {
        updates: { codeSigningCertificate: 'cert.pem' },
      })
    ).toThrow('codeSigningMetadata');
  });

  it.each(['expo-root', 'expo-go', ' ', 'bad\nkey'])(
    'rejects invalid project key ID %j',
    (keyid) => {
      vol.fromJSON({
        '/app/cert.pem': fsReal.readFileSync(sampleCodeSigningCertificatePath, 'utf8'),
      });
      expect(() =>
        getUpdatesCodeSigningCertificate('/app', {
          updates: {
            codeSigningCertificate: 'cert.pem',
            codeSigningMetadata: { keyid, alg: 'rsa-v1_5-sha256' },
          },
        })
      ).toThrow('keyid');
    }
  );

  it(`returns correct value from all getters if value provided`, () => {
    vol.fromJSON({
      '/app/hello': fsReal.readFileSync(sampleCodeSigningCertificatePath, 'utf-8'),
    });

    expect(getSDKVersion({ sdkVersion: '37.0.0' })).toBe('37.0.0');
    expect(getUpdatesCheckOnLaunch({ updates: { checkAutomatically: 'ON_ERROR_RECOVERY' } })).toBe(
      'NEVER'
    );
    expect(
      getUpdatesCheckOnLaunch({ updates: { checkAutomatically: 'ON_ERROR_RECOVERY' } }, '0.11.0')
    ).toBe('ERROR_RECOVERY_ONLY');
    expect(
      getUpdatesCheckOnLaunch({ updates: { checkAutomatically: 'ON_ERROR_RECOVERY' } }, '0.10.15')
    ).toBe('NEVER');
    expect(getUpdatesCheckOnLaunch({ updates: { checkAutomatically: 'ON_LOAD' } })).toBe('ALWAYS');
    expect(getUpdatesCheckOnLaunch({ updates: { checkAutomatically: 'WIFI_ONLY' } })).toBe(
      'WIFI_ONLY'
    );
    expect(getUpdatesCheckOnLaunch({ updates: { checkAutomatically: 'NEVER' } })).toBe('NEVER');
    expect(getUpdatesCheckOnLaunch({ updates: {} })).toBe('ALWAYS');
    expect(getUpdatesEnabled({ updates: { enabled: false } })).toBe(false);
    expect(getUpdatesTimeout({ updates: { fallbackToCacheTimeout: 2000 } })).toBe(2000);
    expect(
      getUpdatesCodeSigningCertificate('/app', {
        updates: {
          codeSigningCertificate: 'hello',
          codeSigningMetadata: { alg: 'rsa-v1_5-sha256', keyid: 'test' },
        },
      })
    ).toBe(fsReal.readFileSync(sampleCodeSigningCertificatePath, 'utf-8'));
    expect(
      getUpdatesCodeSigningMetadataStringified({
        updates: {
          codeSigningMetadata: {
            alg: 'rsa-v1_5-sha256',
            keyid: 'test',
          },
        },
      })
    ).toBe(
      JSON.stringify({
        alg: 'rsa-v1_5-sha256',
        keyid: 'test',
      })
    );
    expect(
      getUpdatesCodeSigningMetadata({
        updates: {
          codeSigningMetadata: {
            alg: 'rsa-v1_5-sha256',
            keyid: 'test',
          },
        },
      })
    ).toMatchObject({
      alg: 'rsa-v1_5-sha256',
      keyid: 'test',
    });
    expect(
      getUpdatesRequestHeadersStringified({
        updates: {
          requestHeaders: {
            'expo-channel-name': 'test',
            testheader: 'test',
          },
        },
      })
    ).toBe(
      JSON.stringify({
        'expo-channel-name': 'test',
        testheader: 'test',
      })
    );
    expect(
      getUpdatesRequestHeaders({
        updates: {
          requestHeaders: {
            'expo-channel-name': 'test',
            testheader: 'test',
          },
        },
      })
    ).toMatchObject({
      'expo-channel-name': 'test',
      testheader: 'test',
    });
  });
});

describe(getUpdateUrl, () => {
  it(`returns correct default values from all getters if no value provided.`, () => {
    const url = 'https://u.expo.dev/00000000-0000-0000-0000-000000000000';
    expect(getUpdateUrl({ updates: { url } })).toBe(url);
  });

  it(`returns correct legacy urls if 'updates.url' is not provided, but 'slug' and ('username'|'owner') are provided and useClassicUpdates is false.`, () => {
    expect(getUpdateUrl({})).toBe(null);
  });
});

describe(getAppVersion, () => {
  it('returns the top-level version when no platform is provided', () => {
    expect(getAppVersion({ version: '2.0.0' })).toBe('2.0.0');
  });
  it('returns the platform-specific version when it is set', () => {
    expect(getAppVersion({ version: '2.0.0', ios: { version: '3.1.0' } }, 'ios')).toBe('3.1.0');
    expect(getAppVersion({ version: '2.0.0', android: { version: '4.2.0' } }, 'android')).toBe(
      '4.2.0'
    );
  });
  it('falls back to top-level version when the platform-specific override is unset', () => {
    expect(getAppVersion({ version: '2.0.0' }, 'ios')).toBe('2.0.0');
    expect(getAppVersion({ version: '2.0.0' }, 'android')).toBe('2.0.0');
  });
  it('does not cross platforms — ios override does not affect android and vice versa', () => {
    expect(getAppVersion({ version: '2.0.0', ios: { version: '3.1.0' } }, 'android')).toBe('2.0.0');
    expect(getAppVersion({ version: '2.0.0', android: { version: '4.2.0' } }, 'ios')).toBe('2.0.0');
  });
  it('falls back to 1.0.0 when nothing is set', () => {
    expect(getAppVersion({})).toBe('1.0.0');
    expect(getAppVersion({}, 'ios')).toBe('1.0.0');
    expect(getAppVersion({}, 'android')).toBe('1.0.0');
  });
});

describe(getNativeVersion, () => {
  const version = '2.0.0';
  const versionCode = 42;
  const buildNumber = '13';
  it('works for android', () => {
    expect(getNativeVersion({ version, android: { versionCode } }, 'android')).toBe(
      `${version}(${versionCode})`
    );
  });
  it('works for ios', () => {
    expect(getNativeVersion({ version, ios: { buildNumber } }, 'ios')).toBe(
      `${version}(${buildNumber})`
    );
  });
  it('prefers ios.version over the top-level version on ios', () => {
    expect(getNativeVersion({ version, ios: { version: '3.1.0', buildNumber } }, 'ios')).toBe(
      `3.1.0(${buildNumber})`
    );
  });
  it('prefers android.version over the top-level version on android', () => {
    expect(
      getNativeVersion({ version, android: { version: '4.2.0', versionCode } }, 'android')
    ).toBe(`4.2.0(${versionCode})`);
  });
  it('does not use ios.version when computing the android native version', () => {
    expect(
      getNativeVersion({ version, ios: { version: '3.1.0' }, android: { versionCode } }, 'android')
    ).toBe(`${version}(${versionCode})`);
  });
  it('throws an error if platform is not recognized', () => {
    const fakePlatform = 'doesnotexist';
    expect(() => {
      getNativeVersion({ version }, fakePlatform as any);
    }).toThrow(`"${fakePlatform}" is not a supported platform. Choose either "ios" or "android".`);
  });
  it('uses the default version if the version is missing', () => {
    expect(getNativeVersion({}, 'ios')).toBe('1.0.0(1)');
    expect(getNativeVersion({}, 'android')).toBe('1.0.0(1)');
  });
  it('uses the default buildNumber if the platform is ios and the buildNumber is missing', () => {
    expect(getNativeVersion({ version }, 'ios')).toBe(`${version}(1)`);
  });
  it('uses the default versionCode if the platform is android and the versionCode is missing', () => {
    expect(getNativeVersion({ version }, 'android')).toBe(`${version}(1)`);
  });
});

describe(getUpdatesUseEmbeddedUpdate, () => {
  it('returns true if updates.useEmbeddedUpdate is true', () => {
    expect(getUpdatesUseEmbeddedUpdate({ updates: { useEmbeddedUpdate: true } })).toBe(true);
  });

  it('returns false if updates.useEmbeddedUpdate is false', () => {
    expect(getUpdatesUseEmbeddedUpdate({ updates: { useEmbeddedUpdate: false } })).toBe(false);
  });

  it('returns true if updates.useEmbeddedUpdate is undefined', () => {
    expect(getUpdatesUseEmbeddedUpdate({ updates: {} })).toBe(true);
  });
});

describe(getUpdatesExcludeFromBackup, () => {
  it('returns true if updates.excludeFromBackup is true', () => {
    expect(getUpdatesExcludeFromBackup({ updates: { excludeFromBackup: true } })).toBe(true);
  });

  it('returns false if updates.excludeFromBackup is false', () => {
    expect(getUpdatesExcludeFromBackup({ updates: { excludeFromBackup: false } })).toBe(false);
  });

  it('returns false if updates.excludeFromBackup is undefined', () => {
    expect(getUpdatesExcludeFromBackup({ updates: {} })).toBe(false);
  });
});

describe(getRuntimeVersionAsync, () => {
  it('works if the top level runtimeVersion is a string', async () => {
    const runtimeVersion = '42';
    expect(await getRuntimeVersionAsync('', { runtimeVersion }, 'ios')).toBe(runtimeVersion);
  });

  it('works if the platform specific runtimeVersion is a string', async () => {
    const runtimeVersion = '42';
    expect(await getRuntimeVersionAsync('', { ios: { runtimeVersion } }, 'ios')).toBe(
      runtimeVersion
    );
  });

  it('works if the runtimeVersion is a nativeVersion policy', async () => {
    const version = '1';
    const buildNumber = '2';
    expect(
      await getRuntimeVersionAsync(
        '',
        { version, runtimeVersion: { policy: 'nativeVersion' }, ios: { buildNumber } },
        'ios'
      )
    ).toBe(`${version}(${buildNumber})`);
  });

  it('works if the runtimeVersion is an appVersion policy', async () => {
    const version = '1';
    const buildNumber = '2';
    expect(
      await getRuntimeVersionAsync(
        '',
        { version, runtimeVersion: { policy: 'appVersion' }, ios: { buildNumber } },
        'ios'
      )
    ).toBe(version);
  });

  it('honors ios.version for the appVersion policy on ios', async () => {
    expect(
      await getRuntimeVersionAsync(
        '',
        {
          version: '1.0.0',
          runtimeVersion: { policy: 'appVersion' },
          ios: { version: '3.1.0' },
        },
        'ios'
      )
    ).toBe('3.1.0');
  });

  it('honors android.version for the appVersion policy on android', async () => {
    expect(
      await getRuntimeVersionAsync(
        '',
        {
          version: '1.0.0',
          runtimeVersion: { policy: 'appVersion' },
          android: { version: '4.2.0' },
        },
        'android'
      )
    ).toBe('4.2.0');
  });

  it('works if the runtimeVersion is a fingerprint policy', async () => {
    expect(
      await getRuntimeVersionAsync('', { runtimeVersion: { policy: 'fingerprint' } }, 'ios')
    ).toBe(FINGERPRINT_RUNTIME_VERSION_SENTINEL);
  });

  it('returns null if no runtime version is supplied', async () => {
    expect(await getRuntimeVersionAsync('', {}, 'ios')).toEqual(null);
  });

  it('throws if runtime version is not parseable', async () => {
    await expect(getRuntimeVersionAsync('', { runtimeVersion: 1 } as any, 'ios')).rejects.toThrow(
      `"1" is not a valid runtime version. Only a string or a runtime version policy is supported.`
    );

    await expect(
      getRuntimeVersionAsync('', { runtimeVersion: { policy: 'unsupportedPlugin' } } as any, 'ios')
    ).rejects.toThrow(`"unsupportedPlugin" is not a valid runtime version policy type.`);
  });
});

describe('getUpdatesMaxUpdatesToKeep', () => {
  it('leaves the native default unset', () => {
    expect(getUpdatesMaxUpdatesToKeep({})).toBeUndefined();
    expect(getUpdatesMaxUpdatesToKeep({ updates: {} })).toBeUndefined();
  });

  it.each([2, 5, 2147483647])('accepts %s', (maxUpdatesToKeep) => {
    expect(getUpdatesMaxUpdatesToKeep({ updates: { maxUpdatesToKeep } })).toBe(maxUpdatesToKeep);
  });

  it.each([0, 1, -1, 2.5, NaN, Infinity, 2147483648, '3', null, true])(
    'rejects invalid value %s before generating native config',
    (maxUpdatesToKeep) => {
      expect(() =>
        getUpdatesMaxUpdatesToKeep({ updates: { maxUpdatesToKeep: maxUpdatesToKeep as any } })
      ).toThrow('updates.maxUpdatesToKeep must be an integer between 2 and 2147483647');
    }
  );
});
