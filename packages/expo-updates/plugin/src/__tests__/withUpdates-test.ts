import { ExpoConfig } from 'expo/config';
import { AndroidConfig, IOSConfig } from 'expo/config-plugins';

import withUpdates, {
  ML_DSA_87_GRADLE_PROPERTY,
  getMLDSA87DeploymentTargetWarning,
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

describe(getMLDSA87DeploymentTargetWarning, () => {
  it('warns when the deployment target is not set', () => {
    const warning = getMLDSA87DeploymentTargetWarning(getCodeSigningConfig('ml-dsa-87'));
    expect(warning).toContain('ios.deploymentTarget is not set');
    expect(warning).toContain('set ios.deploymentTarget to "26.0"');
  });

  it('warns when the deployment target is below iOS 26', () => {
    expect(
      getMLDSA87DeploymentTargetWarning(
        getCodeSigningConfig('ml-dsa-87', { ios: { deploymentTarget: '18.0' } })
      )
    ).toContain('ios.deploymentTarget is "18.0"');
  });

  it('warns for a deployment target below iOS 26 set with expo-build-properties', () => {
    expect(
      getMLDSA87DeploymentTargetWarning(
        getCodeSigningConfig('ml-dsa-87', {
          plugins: [['expo-build-properties', { ios: { deploymentTarget: '17.0' } }]],
        })
      )
    ).toContain('ios.deploymentTarget is "17.0"');
  });

  it.each(['26.0', '26.2', '27.0'])('does not warn for the deployment target %s', (version) => {
    expect(
      getMLDSA87DeploymentTargetWarning(
        getCodeSigningConfig('ml-dsa-87', { ios: { deploymentTarget: version } })
      )
    ).toBeNull();
  });

  it('does not warn for the RSA algorithm', () => {
    expect(getMLDSA87DeploymentTargetWarning(getCodeSigningConfig('rsa-v1_5-sha256'))).toBeNull();
  });

  it('does not warn without code signing', () => {
    expect(getMLDSA87DeploymentTargetWarning(getConfig())).toBeNull();
  });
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
