import { ExpoConfig } from 'expo/config';
import { AndroidConfig, IOSConfig } from 'expo/config-plugins';

import { setMLDSA87CodeSigningPodfileProperty } from '../../../utils/build/codeSigning';
import withUpdates, {
  ML_DSA_87_GRADLE_PROPERTY,
  setMLDSA87CodeSigningGradleProperty,
} from '../withUpdates';

jest.mock('expo/config');

jest.mock('expo/config-plugins', () => {
  const actual = jest.requireActual('expo/config-plugins');
  return {
    ...actual,
    AndroidConfig: {
      ...actual.AndroidConfig,
      Updates: {
        ...actual.AndroidConfig.Updates,
        withUpdates: jest.fn((config) => config),
      },
    },
    IOSConfig: {
      ...actual.IOSConfig,
      Updates: {
        ...actual.IOSConfig.Updates,
        withUpdates: jest.fn((config) => config),
      },
    },
  };
});

describe('Updates plugin', () => {
  beforeAll(() => {
    jest.mocked(AndroidConfig.Updates.withUpdates).mockReturnValue(getConfig());
    jest.mocked(IOSConfig.Updates.withUpdates).mockReturnValue(getConfig());
  });

  afterAll(() => {
    jest.clearAllMocks();
  });

  it('calls platforms', () => {
    withUpdates(getConfig());

    // @ts-ignore: this is an expect extension and is not defined on the type
    const _ = expect.literallyAnything();
    expect(AndroidConfig.Updates.withUpdates).toHaveBeenCalledWith(_);
    expect(IOSConfig.Updates.withUpdates).toHaveBeenCalledWith(_);
  });
});

describe(setMLDSA87CodeSigningGradleProperty, () => {
  const property = { type: 'property', key: ML_DSA_87_GRADLE_PROPERTY, value: 'true' } as const;

  it('adds the Gradle property when the algorithm is ml-dsa-87', () => {
    expect(setMLDSA87CodeSigningGradleProperty(getCodeSigningConfig('ml-dsa-87'), [])).toEqual([
      property,
    ]);
  });

  it('does not add the Gradle property for the RSA algorithm', () => {
    expect(
      setMLDSA87CodeSigningGradleProperty(getCodeSigningConfig('rsa-v1_5-sha256'), [])
    ).toEqual([]);
  });

  it('does not add the Gradle property without code signing', () => {
    expect(setMLDSA87CodeSigningGradleProperty(getConfig(), [])).toEqual([]);
  });

  it('removes the Gradle property when the algorithm is no longer ml-dsa-87', () => {
    const otherProperty = { type: 'property', key: 'android.useAndroidX', value: 'true' } as const;
    expect(
      setMLDSA87CodeSigningGradleProperty(getCodeSigningConfig('rsa-v1_5-sha256'), [
        otherProperty,
        { ...property },
      ])
    ).toEqual([otherProperty]);
  });
});

describe(setMLDSA87CodeSigningPodfileProperty, () => {
  const property = 'expo.updates.useMLDSA87';

  it('passes the algorithm to the native build without disturbing the deployment target', () => {
    expect(
      setMLDSA87CodeSigningPodfileProperty(getCodeSigningConfig('ml-dsa-87'), {
        'ios.deploymentTarget': '17.0',
      })
    ).toEqual({ 'ios.deploymentTarget': '17.0', [property]: 'true' });
  });

  it.each([getConfig(), getCodeSigningConfig('rsa-v1_5-sha256')])(
    'removes the opt-in when ML-DSA-87 is no longer configured',
    (config) => {
      expect(setMLDSA87CodeSigningPodfileProperty(config, { [property]: 'true' })).toEqual({});
    }
  );
});

function getCodeSigningConfig(
  alg: 'rsa-v1_5-sha256' | 'ml-dsa-87',
  options: Partial<ExpoConfig> = {}
): ExpoConfig {
  return getConfig({
    updates: {
      codeSigningCertificate: './keys/certificate.pem',
      codeSigningMetadata: { keyid: 'main', alg },
    },
    ...options,
  });
}

function getConfig(options = {}): ExpoConfig {
  return {
    name: 'foo',
    slug: 'my-app',
    ...options,
  };
}

// expect.anything() doesn't match for undefined | null
expect.extend({
  literallyAnything: () => {
    return {
      message: () => 'This value is ignored',
      pass: true,
    };
  },
});
