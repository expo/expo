import crypto from 'crypto';
import fs from 'fs';
import { vol } from 'memfs';

const home = '/expo-home';
const keyPath = `${home}/anonymous-scope-key.pem`;

// The module keeps the key of the process, so each test loads it again.
function loadModule(): typeof import('../anonymousScopeKey') {
  let anonymousScopeKey: typeof import('../anonymousScopeKey');
  jest.isolateModules(() => {
    anonymousScopeKey = require('../anonymousScopeKey');
  });
  return anonymousScopeKey!;
}

beforeEach(() => {
  vol.reset();
  process.env.__UNSAFE_EXPO_HOME_DIRECTORY = home;
});

afterAll(() => {
  delete process.env.__UNSAFE_EXPO_HOME_DIRECTORY;
});

it('names the key file in the error when the file is not a valid key', async () => {
  vol.fromJSON({ [keyPath]: 'not a key' });

  await expect(loadModule().getAnonymousScopeKeyAsync('slug')).rejects.toThrow(
    `Expo CLI could not use the anonymous scope key in ${keyPath}`
  );
});

it('does not tell the user to delete a key file that Expo CLI cannot read', async () => {
  vol.fromJSON({ [keyPath]: 'key' });
  jest
    .spyOn(fs.promises, 'readFile')
    .mockRejectedValueOnce(
      Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES', syscall: 'open' })
    );

  const error = await loadModule()
    .getAnonymousScopeKeyAsync('slug')
    .catch((error) => error);

  expect(error.message).toContain('Check that Expo CLI can read and write the file.');
  expect(error.message).not.toContain('Delete the file');
});

it('does not use a key that is not a P-256 key', async () => {
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'secp384r1' });
  vol.fromJSON({ [keyPath]: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string });

  await expect(loadModule().getAnonymousScopeKeyAsync('slug')).rejects.toThrow(
    'the key is not a P-256 key'
  );
});

it('creates the key file on a file system without hard links', async () => {
  jest
    .spyOn(fs.promises, 'link')
    .mockRejectedValueOnce(Object.assign(new Error('ENOTSUP'), { code: 'ENOTSUP' }));

  const { scopeKey } = await loadModule().getAnonymousScopeKeyAsync('slug');

  expect(scopeKey).toMatch(/^@anonymous-key\/slug-[0-9a-f]{32}$/);
  expect(fs.statSync(keyPath).mode & 0o777).toBe(0o600);
  expect(fs.readdirSync(home)).toEqual(['anonymous-scope-key.pem']);
  expect((await loadModule().getAnonymousScopeKeyAsync('slug')).scopeKey).toBe(scopeKey);
});
