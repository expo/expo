import type { ExpoGoConfig } from '@expo/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

import { getAnonymousIdAsync, getExpoHomeDirectory } from '../api/user/UserSettings';
import { ANONYMOUS_USERNAME } from '../api/user/user';
import { CommandError } from './errors';

/**
 * Projects without an owner get a scope key that contains a hash of this machine's public key.
 * Expo Go trusts such a scope key only when the dev server signs the full manifest together with
 * a challenge that Expo Go sent in the same request, so another server cannot claim the scope key
 * or replay an old manifest. Expo Go has the same constants in `AnonymousScopeKey.swift`.
 */
const ANONYMOUS_SCOPE_KEY_PREFIX = '@anonymous-key/';
export const ANONYMOUS_SCOPE_KEY_CHALLENGE_HEADER = 'expo-anonymous-scope-key-challenge';
const SIGNED_MESSAGE_PREFIX = 'expo-go-anonymous-scope-key-v1';
const PUBLIC_KEY_HASH_LENGTH = 32;
// The challenge is a part of the signed message, so it must not contain a line break.
const CHALLENGE_PATTERN = /^[A-Za-z0-9+/=_-]{16,128}$/;

export type AnonymousIdentity = NonNullable<ExpoGoConfig['anonymousIdentity']>;

export type AnonymousScopeKey = {
  scopeKey: string;
  /** Signs the manifest string together with the challenge from the client's request. */
  sign(challenge: string, signedManifest: string): AnonymousIdentity;
};

let privateKeyPromise: Promise<crypto.KeyObject> | null = null;

export function isValidAnonymousScopeKeyChallenge(challenge: string | null): challenge is string {
  return !!challenge && CHALLENGE_PATTERN.test(challenge);
}

export async function getAnonymousScopeKeyAsync(slug: string): Promise<AnonymousScopeKey> {
  // Reads the key file once for each process.
  privateKeyPromise ??= getOrCreatePrivateKeyAsync().catch((error) => {
    privateKeyPromise = null;
    throw error;
  });
  const privateKey = await privateKeyPromise;
  const publicKey = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  const publicKeyHash = crypto
    .createHash('sha256')
    .update(publicKey)
    .digest('hex')
    .slice(0, PUBLIC_KEY_HASH_LENGTH);
  const scopeKey = `${ANONYMOUS_SCOPE_KEY_PREFIX}${slug}-${publicKeyHash}`;

  return {
    scopeKey,
    sign(challenge, signedManifest) {
      const signature = crypto.sign(
        'sha256',
        Buffer.from(getSignedMessage(challenge, signedManifest)),
        privateKey
      );
      return {
        publicKey: publicKey.toString('base64'),
        signedManifest,
        signature: signature.toString('base64'),
      };
    },
  };
}

/** Scope key for clients that do not send a challenge, such as older versions of Expo Go. */
export async function getLegacyAnonymousScopeKeyAsync(slug: string): Promise<string> {
  const userAnonymousIdentifier = await getAnonymousIdAsync();
  return `@${ANONYMOUS_USERNAME}/${slug}-${userAnonymousIdentifier}`;
}

export function getSignedMessage(challenge: string, signedManifest: string): string {
  return `${SIGNED_MESSAGE_PREFIX}\n${challenge}\n${signedManifest}`;
}

async function getOrCreatePrivateKeyAsync(): Promise<crypto.KeyObject> {
  const keyPath = path.join(getExpoHomeDirectory(), 'anonymous-scope-key.pem');
  try {
    const privateKey = crypto.createPrivateKey(
      (await readFileIfExistsAsync(keyPath)) || (await createPrivateKeyFileAsync(keyPath))
    );
    if (privateKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
      throw new Error('the key is not a P-256 key');
    }
    return privateKey;
  } catch (error: any) {
    // A file system error has a `syscall`. A key that is not valid has none.
    const nextStep = error.syscall
      ? 'Check that Expo CLI can read and write the file.'
      : 'Delete the file, and Expo CLI creates a new key. Projects without an owner then get a new scope key, ' +
        'so Expo Go does not show the data that they stored before.';
    throw new CommandError(
      'ANONYMOUS_SCOPE_KEY',
      `Expo CLI could not use the anonymous scope key in ${keyPath}: ${error.message}. ${nextStep}`
    );
  }
}

/** Creates the key file, and returns the content of the key file that exists after that. */
async function createPrivateKeyFileAsync(keyPath: string): Promise<string> {
  // Several CLI processes can start at the same time. Each one writes its new key to its own file, and
  // links that file to the key path. Linking fails when the key path exists, so every process uses the
  // first key, and the key file is complete when it appears.
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  const temporaryKeyPath = `${keyPath}.${process.pid}-${crypto.randomUUID()}.tmp`;
  await fs.promises.mkdir(path.dirname(keyPath), { recursive: true });
  try {
    await fs.promises.writeFile(temporaryKeyPath, pem, { mode: 0o600 });
    await fs.promises.link(temporaryKeyPath, keyPath);
  } catch (error: any) {
    if (error.code !== 'EEXIST') {
      // Some file systems, for example exFAT, do not support hard links.
      await writeFileIfMissingAsync(keyPath, pem);
    }
  } finally {
    await fs.promises.rm(temporaryKeyPath, { force: true });
  }
  return await fs.promises.readFile(keyPath, 'utf8');
}

async function writeFileIfMissingAsync(filePath: string, content: string): Promise<void> {
  try {
    await fs.promises.writeFile(filePath, content, { mode: 0o600, flag: 'wx' });
  } catch (error: any) {
    if (error.code !== 'EEXIST') {
      throw error;
    }
  }
}

async function readFileIfExistsAsync(filePath: string): Promise<string | null> {
  try {
    return await fs.promises.readFile(filePath, 'utf8');
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}
