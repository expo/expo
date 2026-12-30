import spawnAsync from '@expo/spawn-async';

import { getAppPathAsync, getXcodeBuildArgs } from '../xcodebuild';

const props = {
  configuration: 'Debug' as const,
  scheme: 'my-app',
  xcodeProject: {
    isWorkspace: true,
    name: 'my-app.xcworkspace',
  },
};

describe(getXcodeBuildArgs, () => {
  it(`returns the generic simulator arguments`, () => {
    expect(getXcodeBuildArgs(props)).toEqual([
      '-workspace',
      'my-app.xcworkspace',
      '-configuration',
      'Debug',
      '-scheme',
      'my-app',
      '-destination',
      'generic/platform=iOS Simulator',
      '-hideShellScriptEnvironment',
      'COCOAPODS_PARALLEL_CODE_SIGN=true',
      'COMPILER_INDEX_STORE_ENABLE=NO',
      'ARCHS=$(NATIVE_ARCH)',
    ]);
  });
});

describe(getAppPathAsync, () => {
  it(`returns the built app path`, async () => {
    jest.mocked(spawnAsync).mockResolvedValueOnce({
      stdout: JSON.stringify([
        {
          target: 'other-app',
          buildSettings: {
            TARGET_BUILD_DIR: '/DerivedData/Build/Products/Debug-iphonesimulator',
            WRAPPER_NAME: 'other-app.app',
          },
        },
        {
          target: 'my-app',
          buildSettings: {
            TARGET_BUILD_DIR: '/DerivedData/Build/Products/Debug-iphonesimulator',
            WRAPPER_NAME: 'my-app.app',
          },
        },
      ]),
    } as any);

    await expect(getAppPathAsync(props)).resolves.toBe(
      '/DerivedData/Build/Products/Debug-iphonesimulator/my-app.app'
    );
    expect(spawnAsync).toHaveBeenCalledWith('xcodebuild', [
      ...getXcodeBuildArgs(props),
      '-showBuildSettings',
      '-json',
      '-resultBundlePath',
      expect.stringMatching(/build-settings\.xcresult$/),
    ]);
  });

  it(`throws when xcodebuild returns malformed JSON`, async () => {
    jest.mocked(spawnAsync).mockResolvedValueOnce({ stdout: 'not json' } as any);

    await expect(getAppPathAsync(props)).rejects.toThrow(
      /Could not parse JSON returned from "xcodebuild -showBuildSettings -json"\.\n\nnot json\n\nError: /
    );
  });

  it(`throws when the scheme doesn't build a target with its name`, async () => {
    jest.mocked(spawnAsync).mockResolvedValueOnce({
      stdout: JSON.stringify([{ target: 'other-app', buildSettings: {} }]),
    } as any);

    await expect(getAppPathAsync(props)).rejects.toThrow(
      'The "my-app" scheme doesn\'t build a target named "my-app". Targets it builds: other-app. Edit the scheme in Xcode so it builds the "my-app" target.'
    );
  });
});
