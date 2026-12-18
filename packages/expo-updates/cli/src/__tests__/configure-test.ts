import {
  convertCertificateToCertificatePEM,
  convertKeyPairToPEM,
  generateKeyPair,
  generateSelfSignedCodeSigningCertificate,
  isMLDSA87Supported,
} from '@expo/code-signing-certificates';
import { getConfig } from 'expo/config';
import fs from 'fs';
import { vol } from 'memfs';
import path from 'path';

import {
  assertCertificatePEMIsReadableByDevices,
  configureCodeSigningAsync,
} from '../configureCodeSigningAsync';

jest.mock('fs');
jest.mock('node:fs', () => require('memfs').fs);

const fsReal = jest.requireActual('fs') as typeof fs;

// ML-DSA-87 needs Node.js 24.7.0 or later.
const itWithMLDSA87 = isMLDSA87Supported() ? it : it.skip;

describe('codesigning:configure', () => {
  afterEach(() => {
    vol.reset();
  });

  it.each(['expo-root', 'expo-go', ' ', 'bad\nkey'])(
    'rejects invalid project key ID %j before reading files',
    async (keyid) => {
      await expect(
        configureCodeSigningAsync('/app', {
          certificateInput: 'certificates',
          keyInput: 'keys',
          keyid,
        })
      ).rejects.toThrow('keyid');
    }
  );

  describe.each([
    { keyid: undefined, expectedKeyId: 'main' },
    { keyid: 'blah', expectedKeyId: 'blah' },
  ])('with %p', ({ keyid, expectedKeyId }) => {
    it('configures a project with a certificate', async () => {
      const projectRoot = '/wat';

      const keyPair = generateKeyPair();
      const validityNotBefore = new Date();
      const validityNotAfter = new Date();
      validityNotAfter.setFullYear(validityNotAfter.getFullYear() + 1);
      const certificate = generateSelfSignedCodeSigningCertificate({
        keyPair,
        validityNotBefore,
        validityNotAfter,
        commonName: 'hello',
      });

      const keyPairPEM = convertKeyPairToPEM(keyPair);
      const certificatePEM = convertCertificateToCertificatePEM(certificate);

      const expoPackageJson = JSON.stringify({
        name: 'expo',
        version: '40.0.0',
      });

      vol.fromJSON(
        {
          'package.json': JSON.stringify({ dependencies: { expo: '40.0.0' } }),
          'app.json': JSON.stringify({ name: 'test', slug: 'wat', sdkVersion: '40.0.0' }),
          'certificates/certificate.pem': certificatePEM,
          'keys/private-key.pem': keyPairPEM.privateKeyPEM,
          'keys/public-key.pem': keyPairPEM.publicKeyPEM,
          'node_modules/expo/package.json': expoPackageJson,
        },
        projectRoot
      );

      const configBefore = getConfig(projectRoot);
      expect((configBefore.exp.updates as any)?.codeSigningCertificate).toBeUndefined();

      await configureCodeSigningAsync(projectRoot, {
        certificateInput: 'certificates',
        keyInput: 'keys',
        keyid,
      });

      const config = getConfig(projectRoot);
      expect((config.exp.updates as any).codeSigningCertificate).toEqual(
        './certificates/certificate.pem'
      );
      expect((config.exp.updates as any).codeSigningMetadata).toMatchObject({
        keyid: expectedKeyId,
        alg: 'rsa-v1_5-sha256',
      });
    });
  });

  itWithMLDSA87('sets the algorithm to ml-dsa-87 for an ML-DSA-87 certificate', async () => {
    const projectRoot = '/wat';

    const keyPair = generateKeyPair('ml-dsa-87');
    const validityNotBefore = new Date();
    const validityNotAfter = new Date();
    validityNotAfter.setFullYear(validityNotAfter.getFullYear() + 1);
    const certificate = generateSelfSignedCodeSigningCertificate({
      keyPair,
      validityNotBefore,
      validityNotAfter,
      commonName: 'hello',
    });
    const keyPairPEM = convertKeyPairToPEM(keyPair);

    vol.fromJSON(
      {
        'package.json': JSON.stringify({ dependencies: { expo: '40.0.0' } }),
        'app.json': JSON.stringify({ name: 'test', slug: 'wat', sdkVersion: '40.0.0' }),
        'certificates/certificate.pem': convertCertificateToCertificatePEM(certificate),
        'keys/private-key.pem': keyPairPEM.privateKeyPEM,
        'keys/public-key.pem': keyPairPEM.publicKeyPEM,
        'node_modules/expo/package.json': JSON.stringify({ name: 'expo', version: '40.0.0' }),
      },
      projectRoot
    );

    await configureCodeSigningAsync(projectRoot, {
      certificateInput: 'certificates',
      keyInput: 'keys',
      keyid: undefined,
    });

    expect(getConfig(projectRoot).exp.updates?.codeSigningMetadata).toEqual({
      keyid: 'main',
      alg: 'ml-dsa-87',
    });
  });

  itWithMLDSA87('throws when apps cannot read the form of an ML-DSA-87 certificate', async () => {
    const projectRoot = '/wat';

    const keyPair = generateKeyPair('ml-dsa-87');
    const validityNotBefore = new Date();
    const validityNotAfter = new Date();
    validityNotAfter.setFullYear(validityNotAfter.getFullYear() + 1);
    const certificate = generateSelfSignedCodeSigningCertificate({
      keyPair,
      validityNotBefore,
      validityNotAfter,
      commonName: 'hello',
    });
    const keyPairPEM = convertKeyPairToPEM(keyPair);

    vol.fromJSON(
      {
        'package.json': JSON.stringify({ dependencies: { expo: '40.0.0' } }),
        'app.json': JSON.stringify({ name: 'test', slug: 'wat', sdkVersion: '40.0.0' }),
        'certificates/certificate.pem': convertCertificateToCertificatePEM(certificate).replace(
          /\n/g,
          ''
        ),
        'keys/private-key.pem': keyPairPEM.privateKeyPEM,
        'keys/public-key.pem': keyPairPEM.publicKeyPEM,
        'node_modules/expo/package.json': JSON.stringify({ name: 'expo', version: '40.0.0' }),
      },
      projectRoot
    );

    await expect(
      configureCodeSigningAsync(projectRoot, {
        certificateInput: 'certificates',
        keyInput: 'keys',
        keyid: undefined,
      })
    ).rejects.toThrow('certificate.pem is not in the form that apps can read');
    expect(getConfig(projectRoot).exp.updates?.codeSigningMetadata).toBeUndefined();
  });

  it('validates the certificate', async () => {
    const projectRoot = '/wat';

    const expoPackageJson = JSON.stringify({
      name: 'expo',
      version: '40.0.0',
    });

    const [invalidCertificatePEM, invalidPrivateKeyPEM, invalidPublicKeyPEM] = await Promise.all([
      fsReal.promises.readFile(path.join(__dirname, 'fixtures/invalid-certificate.pem'), 'utf8'),
      fsReal.promises.readFile(path.join(__dirname, 'fixtures/invalid-private-key.pem'), 'utf8'),
      fsReal.promises.readFile(path.join(__dirname, 'fixtures/invalid-public-key.pem'), 'utf8'),
    ]);

    vol.fromJSON(
      {
        'package.json': JSON.stringify({ dependencies: { expo: '40.0.0' } }),
        'app.json': JSON.stringify({ name: 'test', slug: 'wat', sdkVersion: '40.0.0' }),
        'certificates/certificate.pem': invalidCertificatePEM,
        'keys/private-key.pem': invalidPrivateKeyPEM,
        'keys/public-key.pem': invalidPublicKeyPEM,
        'node_modules/expo/package.json': expoPackageJson,
      },
      projectRoot
    );

    const configBefore = getConfig(projectRoot);
    expect((configBefore.exp.updates as any)?.codeSigningCertificate).toBeUndefined();

    await expect(
      configureCodeSigningAsync(projectRoot, {
        certificateInput: 'certificates',
        keyInput: 'keys',
        keyid: undefined,
      })
    ).rejects.toThrow('Certificate validity expired');

    const config = getConfig(projectRoot);
    expect((config.exp.updates as any)?.codeSigningCertificate).toBeUndefined();
    expect((config.exp.updates as any)?.codeSigningMetadata).toBeUndefined();
  });
});

describe(assertCertificatePEMIsReadableByDevices, () => {
  const lines = ['MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA', 'q83vEjRWeJA='];
  const certificatePEM = [
    '-----BEGIN CERTIFICATE-----',
    ...lines,
    '-----END CERTIFICATE-----',
    '',
  ].join('\n');
  const error = 'certificate.pem is not in the form that apps can read';

  it('accepts one certificate with the markers on their own lines', () => {
    expect(() => assertCertificatePEMIsReadableByDevices(certificatePEM)).not.toThrow();
    expect(() =>
      assertCertificatePEMIsReadableByDevices(certificatePEM.replace(/\n/g, '\r\n'))
    ).not.toThrow();
  });

  it('throws when the certificate is on one line', () => {
    expect(() =>
      assertCertificatePEMIsReadableByDevices(certificatePEM.replace(/\n/g, ''))
    ).toThrow(error);
  });

  it('throws when the PEM label is not CERTIFICATE', () => {
    expect(() =>
      assertCertificatePEMIsReadableByDevices(
        certificatePEM.replace(/CERTIFICATE-----/g, 'X509 CERTIFICATE-----')
      )
    ).toThrow(error);
  });

  it('throws when the file contains two certificates', () => {
    expect(() => assertCertificatePEMIsReadableByDevices(certificatePEM + certificatePEM)).toThrow(
      error
    );
  });
});
