import type { ExpoConfig } from 'expo/config';
import { compileModsAsync } from 'expo/config-plugins';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import withIosPlugin from '../ios';

describe(withIosPlugin, () => {
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-brownfield-'));
  });

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  it('stops iOS prebuild, not config evaluation, when Swift Package Manager is enabled', async () => {
    const config = {
      name: 'test',
      slug: 'test',
      ios: { bundleIdentifier: 'com.example.app' },
      experiments: { swiftPackageManager: true },
    } as ExpoConfig;

    const pluggedConfig = withIosPlugin(config, undefined);

    await expect(
      compileModsAsync(pluggedConfig, {
        projectRoot,
        platforms: ['ios'],
        assertMissingModProviders: false,
      })
    ).rejects.toThrow('expo-brownfield does not support Swift Package Manager.');
  });
});
