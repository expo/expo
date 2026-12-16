import {
  generateKeyPair,
  generateSelfSignedCodeSigningCertificate,
  convertCertificateToCertificatePEM,
  convertKeyPairToPEM,
  isMLDSA87Supported,
  type KeyAlgorithm,
  type KeyPair,
} from '@expo/code-signing-certificates';
import assert from 'assert';
import { promises as fs } from 'fs';
import path from 'path';

import { ensureDirAsync } from './utils/dir';
import { CommandError } from './utils/errors';
import { log } from './utils/log';

type Options = {
  certificateValidityDurationYears: number;
  keyOutput: string;
  certificateOutput: string;
  certificateCommonName: string;
  /** A value of `updates.codeSigningMetadata.alg`. Defaults to `rsa-v1_5-sha256`. */
  algorithm?: string;
};

const DEFAULT_ALGORITHM = 'rsa-v1_5-sha256';

/** The key algorithm to generate for each value of `updates.codeSigningMetadata.alg`. */
const KEY_ALGORITHMS: ReadonlyMap<string, KeyAlgorithm> = new Map([
  [DEFAULT_ALGORITHM, 'rsa'],
  ['ml-dsa-87', 'ml-dsa-87'],
]);

function getKeyAlgorithm(algorithm: string): KeyAlgorithm {
  const keyAlgorithm = KEY_ALGORITHMS.get(algorithm);
  if (!keyAlgorithm) {
    throw new CommandError(
      'INVALID_ALGORITHM',
      `Unsupported code signing algorithm "${algorithm}" passed to --algorithm. Use one of: ${[...KEY_ALGORITHMS.keys()].join(', ')}.`
    );
  }
  return keyAlgorithm;
}

function generateKeyPairForAlgorithm(algorithm: string): KeyPair {
  const keyAlgorithm = getKeyAlgorithm(algorithm);
  try {
    return generateKeyPair(keyAlgorithm);
  } catch (error: any) {
    if (keyAlgorithm === 'ml-dsa-87' && !isMLDSA87Supported()) {
      // The message names the Node.js version that is needed, so print it without a stack trace.
      throw new CommandError('UNSUPPORTED_NODE_VERSION', error.message);
    }
    throw error;
  }
}

export async function generateCodeSigningAsync(
  projectRoot: string,
  {
    certificateValidityDurationYears,
    keyOutput,
    certificateOutput,
    certificateCommonName,
    algorithm = DEFAULT_ALGORITHM,
  }: Options
) {
  const validityDurationYears = Math.floor(certificateValidityDurationYears);

  // Generate the key pair before touching the file system. An unknown algorithm, or one that
  // this Node.js version doesn't support, then fails without leaving empty directories behind.
  const keyPair = generateKeyPairForAlgorithm(algorithm);

  const certificateOutputDir = path.resolve(projectRoot, certificateOutput);
  const keyOutputDir = path.resolve(projectRoot, keyOutput);
  await Promise.all([ensureDirAsync(certificateOutputDir), ensureDirAsync(keyOutputDir)]);

  const [certificateOutputDirContents, keyOutputDirContents] = await Promise.all([
    fs.readdir(certificateOutputDir),
    fs.readdir(keyOutputDir),
  ]);
  assert(certificateOutputDirContents.length === 0, 'Certificate output directory must be empty');
  assert(keyOutputDirContents.length === 0, 'Key output directory must be empty');

  const validityNotBefore = new Date();
  const validityNotAfter = new Date();
  validityNotAfter.setFullYear(validityNotAfter.getFullYear() + validityDurationYears);
  const certificate = generateSelfSignedCodeSigningCertificate({
    keyPair,
    validityNotBefore,
    validityNotAfter,
    commonName: certificateCommonName,
  });

  const keyPairPEM = convertKeyPairToPEM(keyPair);
  const certificatePEM = convertCertificateToCertificatePEM(certificate);

  await Promise.all([
    fs.writeFile(path.join(keyOutputDir, 'public-key.pem'), keyPairPEM.publicKeyPEM),
    fs.writeFile(path.join(keyOutputDir, 'private-key.pem'), keyPairPEM.privateKeyPEM, {
      mode: 0o600,
    }),
    fs.writeFile(path.join(certificateOutputDir, 'certificate.pem'), certificatePEM),
  ]);

  log(
    `Generated public and private keys output in ${keyOutputDir}. Remember to add them to .gitignore or to encrypt them. (e.g. with git-crypt)`
  );
  log(`Generated code signing certificate output in ${certificateOutputDir}.`);
  log(
    `To automatically configure this project for code signing, run \`expo-updates codesigning:configure --certificate-input-directory=${certificateOutput} --key-input-directory=${keyOutput}\`.`
  );
}
