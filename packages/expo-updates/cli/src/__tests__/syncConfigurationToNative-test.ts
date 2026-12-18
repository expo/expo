import fs from 'fs';
import { vol } from 'memfs';

import {
  syncMLDSA87GradlePropertyAsync,
  syncMLDSA87PodfilePropertyAsync,
} from '../syncConfigurationToNativeAsync';

jest.mock('fs');
jest.mock('node:fs', () => require('memfs').fs);

const projectRoot = '/app';
const gradlePropertiesPath = '/app/android/gradle.properties';

const mldsa87Config = { updates: { codeSigningMetadata: { keyid: 'main', alg: 'ml-dsa-87' } } };
const rsaConfig = {
  updates: { codeSigningMetadata: { keyid: 'main', alg: 'rsa-v1_5-sha256' } },
} as const;

describe(syncMLDSA87GradlePropertyAsync, () => {
  afterEach(() => {
    vol.reset();
  });

  it('adds the property when the algorithm is ml-dsa-87', async () => {
    vol.fromJSON({ [gradlePropertiesPath]: '# comment\nnewArchEnabled=true\n' });

    // The app config types of an older `expo` package may not list this algorithm.
    await syncMLDSA87GradlePropertyAsync(projectRoot, mldsa87Config as any);

    expect(fs.readFileSync(gradlePropertiesPath, 'utf8')).toBe(
      '# comment\nnewArchEnabled=true\n\nEX_UPDATES_ML_DSA_87_CODE_SIGNING=true'
    );
  });

  it('removes the property when the algorithm is not ml-dsa-87', async () => {
    vol.fromJSON({
      [gradlePropertiesPath]: 'newArchEnabled=true\nEX_UPDATES_ML_DSA_87_CODE_SIGNING=true\n',
    });

    await syncMLDSA87GradlePropertyAsync(projectRoot, rsaConfig);

    expect(fs.readFileSync(gradlePropertiesPath, 'utf8')).toBe('newArchEnabled=true\n');
  });

  it('removes the property when code signing is not configured', async () => {
    vol.fromJSON({
      [gradlePropertiesPath]: 'EX_UPDATES_ML_DSA_87_CODE_SIGNING=true\nnewArchEnabled=true\n',
    });

    await syncMLDSA87GradlePropertyAsync(projectRoot, {});

    expect(fs.readFileSync(gradlePropertiesPath, 'utf8')).toBe('newArchEnabled=true\n');
  });

  it('leaves the file as it is when the property already has the right value', async () => {
    const contents = 'a = 1\n\n\n#c\nEX_UPDATES_ML_DSA_87_CODE_SIGNING=true';
    vol.fromJSON({ [gradlePropertiesPath]: contents });

    await syncMLDSA87GradlePropertyAsync(projectRoot, mldsa87Config as any);

    expect(fs.readFileSync(gradlePropertiesPath, 'utf8')).toBe(contents);

    const contentsWithoutProperty = 'a = 1\n\n\n#c';
    vol.fromJSON({ [gradlePropertiesPath]: contentsWithoutProperty });

    await syncMLDSA87GradlePropertyAsync(projectRoot, rsaConfig);

    expect(fs.readFileSync(gradlePropertiesPath, 'utf8')).toBe(contentsWithoutProperty);
  });

  it('throws when the algorithm is ml-dsa-87 and gradle.properties does not exist', async () => {
    vol.fromJSON({ '/app/android/build.gradle': '' });

    await expect(syncMLDSA87GradlePropertyAsync(projectRoot, mldsa87Config as any)).rejects.toThrow(
      'Could not find gradle.properties at "/app/android/gradle.properties", so the Gradle property EX_UPDATES_ML_DSA_87_CODE_SIGNING that ML-DSA-87 code signing needs cannot be set.'
    );
  });

  it('does nothing when the algorithm is not ml-dsa-87 and gradle.properties does not exist', async () => {
    vol.fromJSON({ '/app/android/build.gradle': '' });

    await expect(syncMLDSA87GradlePropertyAsync(projectRoot, rsaConfig)).resolves.toBeUndefined();
  });
});

describe(syncMLDSA87PodfilePropertyAsync, () => {
  const file = '/app/ios/Podfile.properties.json';
  const property = 'expo.updates.useMLDSA87';

  afterEach(() => vol.reset());

  it('creates the properties file for an ML-DSA-87 project without one', async () => {
    vol.mkdirSync('/app/ios', { recursive: true });
    await syncMLDSA87PodfilePropertyAsync(projectRoot, mldsa87Config as any);
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({ [property]: 'true' });
  });

  it('preserves other settings when enabling and removing the verifier', async () => {
    const settings = { 'ios.deploymentTarget': '17.0' };
    vol.fromJSON({ [file]: JSON.stringify(settings) });
    await syncMLDSA87PodfilePropertyAsync(projectRoot, mldsa87Config as any);
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({ ...settings, [property]: 'true' });
    await syncMLDSA87PodfilePropertyAsync(projectRoot, rsaConfig);
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(settings);
  });

  it('leaves existing formatting alone when the setting is unchanged', async () => {
    const original = '{"expo.updates.useMLDSA87": "true"}';
    vol.fromJSON({ [file]: original });
    await syncMLDSA87PodfilePropertyAsync(projectRoot, mldsa87Config as any);
    expect(fs.readFileSync(file, 'utf8')).toBe(original);
  });

  it('does not create a file for other apps', async () => {
    await syncMLDSA87PodfilePropertyAsync(projectRoot, {});
    expect(fs.existsSync(file)).toBe(false);
  });
});
