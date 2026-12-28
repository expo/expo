import fs from 'fs';
import path from 'path';

import { createExpoStart } from '../utils/expo';
/* eslint-env jest */
import { setupTestProjectWithOptionsAsync } from './utils';

const expo = createExpoStart({
  env: {
    TEST_BABEL_PRESET_EXPO_MODULE_ID: require.resolve('babel-preset-expo'),
  },
});

beforeAll(async () => {
  expo.options.cwd = await setupTestProjectWithOptionsAsync('metro-server', 'with-assets', {
    linkExpoPackages: ['expo'],
  });
  await fs.promises.writeFile(
    path.join(expo.options.cwd, 'metro.config.js'),
    `const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
config.server.unstable_priorityMiddleware = [
  ['/priority-endpoint', (req, res) => res.end('priority-endpoint')],
  ...config.server.unstable_priorityMiddleware,
];
module.exports = config;
`
  );
  await expo.startAsync();
});
afterAll(async () => {
  await expo.stopAsync();
});

// Due to change in `expo` package the tests suit will fail on Windows, as npm pack fails to execute `expo` prepare on Windows.
const testSkipWin = process.platform === 'win32' ? it.skip : it;

testSkipWin('bundles the app entry point', async () => {
  const response = await expo.fetchBundleAsync('/App.bundle?platform=ios');
  expect(response).toMatchObject({ status: 200 });
  expect(response.headers.get('Content-Type')).toContain('application/javascript');
});

testSkipWin('serves assets using url pathname references', async () => {
  const response = await expo.fetchAsync('/assets/assets/icon.png');
  expect(response).toMatchObject({ status: 200 });
  expect(response.headers.get('Content-Type')).toContain('image/png');
});

testSkipWin('serves assets using unstable_path references', async () => {
  const response = await expo.fetchAsync(
    `/assets?unstable_path=${encodeURIComponent('./assets/icon.png')}`
  );
  expect(response).toMatchObject({ status: 200 });
  expect(response.headers.get('Content-Type')).toContain('image/png');
});

testSkipWin('serves assets from public folder', async () => {
  const response = await expo.fetchAsync('/favicon.ico');
  expect(response).toMatchObject({ status: 200 });
  expect(response.headers.get('Content-Type')).toContain('image/x-icon');
});

testSkipWin('serves priority middleware to same-origin requests', async () => {
  const response = await expo.fetchAsync('/priority-endpoint');
  expect(response.status).toBe(200);
  expect(await response.text()).toBe('priority-endpoint');
});

testSkipWin('rejects cross-origin requests before priority middleware', async () => {
  const response = await expo.fetchAsync('/priority-endpoint', {
    headers: { Origin: 'https://example.com' },
  });
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain('priority-endpoint');
});
