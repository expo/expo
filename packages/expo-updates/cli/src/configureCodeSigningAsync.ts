import {
  convertKeyPairPEMToKeyPair,
  convertCertificatePEMToCertificate,
  validateSelfSignedCertificate,
} from '@expo/code-signing-certificates';
import { ExpoConfig, getConfig } from 'expo/config';
import { promises as fs } from 'fs';
import path from 'path';

import { CommandError } from './utils/errors';
import { log } from './utils/log';
import { attemptModification } from './utils/modifyConfigAsync';

type Options = { certificateInput: string; keyInput: string; keyid: string | undefined };

type CodeSigningMetadata = NonNullable<NonNullable<ExpoConfig['updates']>['codeSigningMetadata']>;

/** The value of `updates.codeSigningMetadata.alg` for each type of key in a certificate. */
const ALGORITHMS_BY_KEY_TYPE: ReadonlyMap<string | undefined, CodeSigningMetadata['alg']> = new Map(
  [
    ['rsa', 'rsa-v1_5-sha256'],
    ['ml-dsa-87', 'ml-dsa-87'],
  ]
);

function getAlgorithmForKeyType(keyType: string | undefined): CodeSigningMetadata['alg'] {
  const algorithm = ALGORITHMS_BY_KEY_TYPE.get(keyType);
  if (!algorithm) {
    throw new CommandError(
      'UNSUPPORTED_KEY_TYPE',
      `The code signing certificate contains a key of type "${keyType}", which expo-updates can't verify. Generate a certificate with \`expo-updates codesigning:generate\`, which creates RSA and ML-DSA-87 keys.`
    );
  }
  return algorithm;
}

export async function configureCodeSigningAsync(
  projectRoot: string,
  { certificateInput, keyInput, keyid }: Options
) {
  const certificateInputDir = path.resolve(projectRoot, certificateInput);
  const keyInputDir = path.resolve(projectRoot, keyInput);

  const [certificatePEM, privateKeyPEM, publicKeyPEM] = await Promise.all([
    fs.readFile(path.join(certificateInputDir, 'certificate.pem'), 'utf8'),
    fs.readFile(path.join(keyInputDir, 'private-key.pem'), 'utf8'),
    fs.readFile(path.join(keyInputDir, 'public-key.pem'), 'utf8'),
  ]);

  const certificate = convertCertificatePEMToCertificate(certificatePEM);
  const keyPair = convertKeyPairPEMToKeyPair({ privateKeyPEM, publicKeyPEM });
  validateSelfSignedCertificate(certificate, keyPair);

  const { exp } = getConfig(projectRoot, { skipSDKVersionRequirement: true });

  const fields: ExpoConfig['updates'] = {
    codeSigningCertificate: `./${path.relative(projectRoot, certificateInputDir)}/certificate.pem`,
    codeSigningMetadata: {
      keyid: keyid ?? 'main',
      alg: getAlgorithmForKeyType(certificate.publicKey.asymmetricKeyType),
    },
  };
  await attemptModification(
    projectRoot,
    {
      updates: {
        ...exp.updates,
        ...fields,
      },
    },
    {
      updates: {
        ...fields,
      },
    }
  );

  log(`Code signing configuration written to app configuration.`);
}
