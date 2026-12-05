import type { ExpoConfig } from 'expo/config';
import { compileModsAsync, IOSConfig } from 'expo/config-plugins';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import withIosPlugin from '../ios';
import type { IOSPluginProps } from '../ios/types';

const templateIosDir = path.resolve(
  __dirname,
  '../../../../../templates/expo-template-bare-minimum/ios'
);

describe(withIosPlugin, () => {
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-brownfield-'));
    fs.cpSync(templateIosDir, path.join(projectRoot, 'ios'), { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  const prebuildIosWithSwiftPM = (props?: IOSPluginProps) =>
    compileModsAsync(
      withIosPlugin(
        {
          name: 'test',
          slug: 'test',
          ios: { bundleIdentifier: 'com.example.app' },
          experiments: { swiftPackageManager: true },
        } as ExpoConfig,
        props
      ),
      { projectRoot, platforms: ['ios'], assertMissingModProviders: false }
    );

  it('marks the framework target to inherit the app wiring under Swift Package Manager', async () => {
    await prebuildIosWithSwiftPM();

    const objects = IOSConfig.XcodeUtils.getPbxproj(projectRoot).hash.project.objects;
    const framework = Object.values(objects.PBXNativeTarget).find(
      (target) => target.productType === '"com.apple.product-type.framework"'
    )!;
    const configurations: { value: string }[] =
      objects.XCConfigurationList![framework.buildConfigurationList]!.buildConfigurations;
    expect(configurations).toHaveLength(2);
    for (const { value } of configurations) {
      expect(objects.XCBuildConfiguration![value]!.buildSettings.EXPO_SPM_INHERIT_APP_WIRING).toBe(
        'YES'
      );
    }
  });

  it('leaves the Podfile unchanged under Swift Package Manager', async () => {
    const podfile = path.join(projectRoot, 'ios', 'Podfile');
    const contents = fs.readFileSync(podfile, 'utf8');

    await prebuildIosWithSwiftPM();

    expect(fs.readFileSync(podfile, 'utf8')).toBe(contents);
  });

  it('stops prebuild when multipleFrameworks is enabled under Swift Package Manager', async () => {
    await expect(prebuildIosWithSwiftPM({ multipleFrameworks: true })).rejects.toThrow(
      'multipleFrameworks is not supported with Swift Package Manager'
    );
  });
});
