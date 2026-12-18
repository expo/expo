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

const PEM_CERTIFICATE_BEGIN_LINE = '-----BEGIN CERTIFICATE-----';
const PEM_CERTIFICATE_END_LINE = '-----END CERTIFICATE-----';

/**
 * Checks that a certificate file has the form that expo-updates reads on a device: one
 * certificate, with the BEGIN and END markers on their own lines and only Base64 between them.
 *
 * This command reads more forms than that, for example a file with other PEM labels or with
 * everything on one line. The file is embedded in the app as it is, so without this check an app
 * could be built with a certificate that it cannot read, and it would reject every update.
 */
export function assertCertificatePEMIsReadableByDevices(certificatePEM: string): void {
  const lines = certificatePEM.split(/\r\n|\r|\n/);
  const beginLineIndex = lines.indexOf(PEM_CERTIFICATE_BEGIN_LINE);
  const endLineIndex = lines.indexOf(PEM_CERTIFICATE_END_LINE);
  const isSingleCertificate =
    certificatePEM.split(PEM_CERTIFICATE_BEGIN_LINE).length === 2 &&
    certificatePEM.split(PEM_CERTIFICATE_END_LINE).length === 2;
  const hasMarkersOnTheirOwnLines = beginLineIndex !== -1 && endLineIndex > beginLineIndex;
  const hasOnlyBase64BetweenMarkers =
    hasMarkersOnTheirOwnLines &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(lines.slice(beginLineIndex + 1, endLineIndex).join(''));
  if (isSingleCertificate && hasOnlyBase64BetweenMarkers) {
    return;
  }

  throw new CommandError(
    'INVALID_CERTIFICATE_FILE',
    `certificate.pem is not in the form that apps can read, so an app built with it would reject every update. The file must contain exactly one certificate, with "${PEM_CERTIFICATE_BEGIN_LINE}" and "${PEM_CERTIFICATE_END_LINE}" each on their own line and only Base64 lines between them. Generate the certificate again with \`expo-updates codesigning:generate\`, or rewrite the file in that form.`
  );
}

export async function configureCodeSigningAsync(
  projectRoot: string,
  { certificateInput, keyInput, keyid }: Options
) {
  if (
    keyid !== undefined &&
    (!keyid.trim() || /[^\x20-\x7E]/.test(keyid) || keyid === 'expo-root' || keyid === 'expo-go')
  ) {
    throw new CommandError(
      'INVALID_KEY_ID',
      'Invalid --keyid. Use a nonblank printable ASCII string such as "main". The IDs "expo-root" and "expo-go" are reserved for Expo Go.'
    );
  }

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
  const alg = getAlgorithmForKeyType(certificate.publicKey.asymmetricKeyType);
  if (alg === 'ml-dsa-87') {
    assertCertificatePEMIsReadableByDevices(certificatePEM);
  }

  const { exp } = getConfig(projectRoot, { skipSDKVersionRequirement: true });

  const fields: ExpoConfig['updates'] = {
    codeSigningCertificate: `./${path.relative(projectRoot, certificateInputDir)}/certificate.pem`,
    codeSigningMetadata: {
      keyid: keyid ?? 'main',
      alg,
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
