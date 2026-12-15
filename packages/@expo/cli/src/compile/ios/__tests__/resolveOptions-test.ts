import { vol } from 'memfs';

import rnFixture from '../../../prebuild/__tests__/fixtures/react-native-project';
import { resolveOptionsAsync } from '../resolveOptions';

describe(resolveOptionsAsync, () => {
  afterEach(() => vol.reset());

  it.each([
    { mode: 'development', configuration: 'Debug' },
    { mode: 'production', configuration: 'Release' },
  ] as const)(
    `resolves the $configuration configuration for $mode`,
    async ({ mode, configuration }) => {
      vol.fromJSON(rnFixture, '/app');

      expect(
        await resolveOptionsAsync('/app', { mode, outputType: 'app', buildCache: true })
      ).toEqual({
        mode,
        outputType: 'app',
        buildCache: true,
        configuration,
        xcodeProject: { name: '/app/ios/ReactNativeProject.xcodeproj', isWorkspace: false },
        scheme: 'ReactNativeProject',
        osType: 'iOS',
      });
    }
  );

  it(`rejects a non-iOS app`, async () => {
    const pbxprojPath = 'ios/ReactNativeProject.xcodeproj/project.pbxproj';
    vol.fromJSON(
      {
        ...rnFixture,
        [pbxprojPath]: rnFixture[pbxprojPath].replace(
          /PRODUCT_NAME = ReactNativeProject;/g,
          'PRODUCT_NAME = ReactNativeProject; SDKROOT = appletvos;'
        ),
      },
      '/app'
    );

    await expect(
      resolveOptionsAsync('/app', { mode: 'development', outputType: 'app', buildCache: true })
    ).rejects.toThrow(
      'The ReactNativeProject scheme builds a tvOS app. compile:ios only supports iOS apps for now. Use `npx expo run:ios` to build it.'
    );
  });

  it(`rejects an ios project without an app target`, async () => {
    const pbxprojPath = 'ios/ReactNativeProject.xcodeproj/project.pbxproj';
    vol.fromJSON(
      {
        ...rnFixture,
        [pbxprojPath]: rnFixture[pbxprojPath].replace(
          'com.apple.product-type.application',
          'com.apple.product-type.framework'
        ),
      },
      '/app'
    );

    await expect(
      resolveOptionsAsync('/app', { mode: 'development', outputType: 'app', buildCache: true })
    ).rejects.toThrow(
      'The ios project has no app target. You can regenerate it with `npx expo prebuild`'
    );
  });

  it(`rejects an ios project without installed CocoaPods`, async () => {
    vol.fromJSON({ ...rnFixture, 'ios/Podfile': '' }, '/app');

    await expect(
      resolveOptionsAsync('/app', { mode: 'development', outputType: 'app', buildCache: true })
    ).rejects.toThrow(
      'The ios project has no installed CocoaPods. Run `npx pod-install` to install them.'
    );
  });

  it(`rejects a malformed ios project`, async () => {
    vol.fromJSON({ 'ios/App.xcodeproj': null }, '/app');

    await expect(
      resolveOptionsAsync('/app', { mode: 'development', outputType: 'app', buildCache: true })
    ).rejects.toThrow(
      'The ios project is malformed. You can regenerate it with `npx expo prebuild`'
    );
  });
});
