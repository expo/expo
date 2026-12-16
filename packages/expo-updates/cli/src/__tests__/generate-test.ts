import {
  convertCertificatePEMToCertificate,
  convertKeyPairPEMToKeyPair,
  isMLDSA87Supported,
  validateSelfSignedCertificate,
} from '@expo/code-signing-certificates';
import { promises as fs } from 'fs';
import { vol } from 'memfs';
import path from 'path';

import { generateCodeSigningAsync } from '../generateCodeSigningAsync';

jest.mock('fs');

// ML-DSA-87 needs Node.js 24.7.0 or later. On older versions, only the error is tested.
const itWithMLDSA87 = isMLDSA87Supported() ? it : it.skip;
const itWithoutMLDSA87 = isMLDSA87Supported() ? it.skip : it;

const projectRoot = '/wat';
const keysDir = path.resolve(projectRoot, 'keys');
const certificateDir = path.resolve(projectRoot, 'certificates');

function createProject() {
  vol.fromJSON(
    {
      'package.json': JSON.stringify({ dependencies: { expo: '40.0.0' } }),
      'app.json': JSON.stringify({ name: 'test', slug: 'wat', sdkVersion: '40.0.0' }),
    },
    projectRoot
  );
}

async function generateAsync(algorithm?: string) {
  await generateCodeSigningAsync(projectRoot, {
    certificateOutput: 'certificates',
    keyOutput: 'keys',
    certificateValidityDurationYears: 10,
    certificateCommonName: 'hello',
    algorithm,
  });
}

async function readGeneratedFilesAsync() {
  const [certificatePEM, privateKeyPEM, publicKeyPEM] = await Promise.all([
    fs.readFile(`${certificateDir}/certificate.pem`, 'utf8'),
    fs.readFile(`${keysDir}/private-key.pem`, 'utf8'),
    fs.readFile(`${keysDir}/public-key.pem`, 'utf8'),
  ]);
  return { certificatePEM, privateKeyPEM, publicKeyPEM };
}

describe('codesigning:generate', () => {
  afterEach(() => {
    vol.reset();
  });

  it('generates a key pair and certificate in a project directory', async () => {
    const projectRoot = '/wat';

    vol.fromJSON(
      {
        'package.json': JSON.stringify({ dependencies: { expo: '40.0.0' } }),
        'app.json': JSON.stringify({ name: 'test', slug: 'wat', sdkVersion: '40.0.0' }),
      },
      projectRoot
    );

    await generateCodeSigningAsync(projectRoot, {
      certificateOutput: 'certificates',
      keyOutput: 'keys',
      certificateValidityDurationYears: 10,
      certificateCommonName: 'hello',
    });

    const keysDir = path.resolve(projectRoot, 'keys');
    const certificateDir = path.resolve(projectRoot, 'certificates');

    const [certificatePEM, privateKeyPEM, publicKeyPEM] = (
      await Promise.all([
        fs.readFile(`${certificateDir}/certificate.pem`),
        fs.readFile(`${keysDir}/private-key.pem`),
        fs.readFile(`${keysDir}/public-key.pem`),
      ])
    ).map((buffer) => buffer.toString());

    expect(certificatePEM).toBeTruthy();
    expect(privateKeyPEM).toBeTruthy();
    expect(publicKeyPEM).toBeTruthy();
    expect((await fs.stat(`${keysDir}/private-key.pem`)).mode & 0o777).toBe(0o600);

    const certificate = convertCertificatePEMToCertificate(certificatePEM!);
    const keyPair = convertKeyPairPEMToKeyPair({
      privateKeyPEM: privateKeyPEM!,
      publicKeyPEM: publicKeyPEM!,
    });

    expect(() => validateSelfSignedCertificate(certificate, keyPair)).not.toThrow();
  });

  it('generates an RSA key pair by default', async () => {
    createProject();
    await generateAsync();

    const { certificatePEM, privateKeyPEM } = await readGeneratedFilesAsync();
    expect(privateKeyPEM).toContain('-----BEGIN RSA PRIVATE KEY-----');
    expect(convertCertificatePEMToCertificate(certificatePEM).publicKey.asymmetricKeyType).toBe(
      'rsa'
    );
  });

  itWithMLDSA87('generates an ML-DSA-87 key pair and certificate', async () => {
    createProject();
    await generateAsync('ml-dsa-87');

    const { certificatePEM, privateKeyPEM, publicKeyPEM } = await readGeneratedFilesAsync();
    expect(privateKeyPEM).toContain('-----BEGIN PRIVATE KEY-----');
    expect((await fs.stat(`${keysDir}/private-key.pem`)).mode & 0o777).toBe(0o600);

    const certificate = convertCertificatePEMToCertificate(certificatePEM);
    const keyPair = convertKeyPairPEMToKeyPair({ privateKeyPEM, publicKeyPEM });
    expect(certificate.publicKey.asymmetricKeyType).toBe('ml-dsa-87');
    expect(() => validateSelfSignedCertificate(certificate, keyPair)).not.toThrow();
  });

  itWithoutMLDSA87(
    'names the required Node.js version when ML-DSA-87 is not supported',
    async () => {
      createProject();

      await expect(generateAsync('ml-dsa-87')).rejects.toThrow(
        'ML-DSA-87 keys and certificates need Node.js 24.7.0 or later'
      );
      expect(vol.existsSync(keysDir)).toBe(false);
      expect(vol.existsSync(certificateDir)).toBe(false);
    }
  );

  it('rejects an unsupported algorithm before creating the output directories', async () => {
    createProject();

    await expect(generateAsync('ml-dsa-65')).rejects.toThrow(
      'Unsupported code signing algorithm "ml-dsa-65" passed to --algorithm. Use one of: rsa-v1_5-sha256, ml-dsa-87.'
    );
    expect(vol.existsSync(keysDir)).toBe(false);
    expect(vol.existsSync(certificateDir)).toBe(false);
  });
});
