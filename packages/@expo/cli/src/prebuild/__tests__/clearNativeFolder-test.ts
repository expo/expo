import { vol } from 'memfs';

import {
  clearNativeFolder,
  getExistingNativePlatformsAsync,
  getMalformedNativeProjectsAsync,
} from '../clearNativeFolder';
import rnFixture from './fixtures/react-native-project';

describe(clearNativeFolder, () => {
  it(`clears folders`, async () => {
    const platforms = ['android', 'ios'];
    // mock out some non-empty ios and android folders.
    vol.fromJSON(
      {
        'android/foobar': 'x',
        'ios/Info.plist': 'xx',
        'ios/another/file': 'xx',
      },
      '/'
    );
    await clearNativeFolder('/', platforms);
    expect(vol.toJSON()).toEqual({});
  });
});

describe(getExistingNativePlatformsAsync, () => {
  afterEach(() => {
    vol.reset();
  });

  it(`returns only platforms with existing folders`, async () => {
    vol.fromJSON({ 'android/foobar': 'x' }, '/');
    expect(await getExistingNativePlatformsAsync('/', ['android', 'ios'])).toStrictEqual([
      'android',
    ]);
  });

  it(`returns an empty list when no native folders exist`, async () => {
    vol.fromJSON({ 'package.json': '{}' }, '/');
    expect(await getExistingNativePlatformsAsync('/', ['android', 'ios'])).toStrictEqual([]);
  });
});

describe(getMalformedNativeProjectsAsync, () => {
  afterEach(() => {
    vol.reset();
  });

  it(`gets fully qualified list of native projects to clear`, async () => {
    const projectRoot = '/';
    vol.fromJSON(rnFixture, projectRoot);
    const malformed = await getMalformedNativeProjectsAsync(projectRoot, ['android', 'ios']);
    expect(malformed).toStrictEqual([]);
  });

  it(`skips platforms that are missing native project folders`, async () => {
    const projectRoot = '/';
    vol.fromJSON(
      {
        ...Object.entries(rnFixture).reduce((prev, [key, value]) => {
          // Skip ios project files
          if (key.startsWith('ios')) return prev;
          return {
            ...prev,
            [key]: value,
          };
        }, {}),
      },
      projectRoot
    );
    const malformed = await getMalformedNativeProjectsAsync(projectRoot, ['android', 'ios']);
    expect(malformed).toStrictEqual([]);
  });

  it(`skips arbitrary platforms without verifiers`, async () => {
    const projectRoot = '/';
    vol.fromJSON(
      {
        ...Object.entries(rnFixture).reduce((prev, [key, value]) => {
          // Skip ios project files
          if (key.startsWith('ios')) return prev;
          return {
            ...prev,
            [key]: value,
          };
        }, {}),
      },
      projectRoot
    );
    const malformed = await getMalformedNativeProjectsAsync(projectRoot, [
      'windows',
      'macos',
      'tvos',
      'androidtv',
    ] as any);
    expect(malformed).toStrictEqual([]);
  });

  it(`finds a single platform`, async () => {
    const projectRoot = '/';
    vol.fromJSON(rnFixture, projectRoot);
    const malformed = await getMalformedNativeProjectsAsync(projectRoot, ['ios']);
    expect(malformed).toStrictEqual([]);
  });

  it(`finds malformed projects`, async () => {
    const projectRoot = '/';
    vol.fromJSON(
      {
        ...Object.entries(rnFixture).reduce((prev, [key, value]) => {
          // Skip core files to emulate a malformed project
          if (
            [
              'ios/ReactNativeProject.xcodeproj/project.pbxproj',
              'android/app/src/main/java/com/reactnativeproject/MainApplication.java',
            ].includes(key)
          ) {
            return prev;
          }
          return {
            ...prev,
            [key]: value,
          };
        }, {}),
      },
      projectRoot
    );

    const malformed = await getMalformedNativeProjectsAsync(projectRoot, ['ios', 'android']);
    expect(malformed).toStrictEqual(['ios', 'android']);
  });

  // Most closely emulates the core use-case.
  it(`finds malformed projects with empty folders`, async () => {
    const projectRoot = '/';
    vol.fromJSON(
      {
        'ios/foo': null,
        'android/foo': null,
      },
      projectRoot
    );
    const malformed = await getMalformedNativeProjectsAsync(projectRoot, ['ios', 'android']);
    expect(malformed).toStrictEqual(['ios', 'android']);
  });

  it(`throws instead of reporting a malformed project when the iOS project uses project.xcproj`, async () => {
    const projectRoot = '/';
    vol.fromJSON(
      {
        'ios/ReactNativeProject.xcodeproj/project.xcproj': '{}',
      },
      projectRoot
    );
    await expect(getMalformedNativeProjectsAsync(projectRoot, ['ios'])).rejects.toThrow(
      'uses the project.xcproj format'
    );
  });

  it(`finds neither platform when no native projects exist`, async () => {
    const projectRoot = '/';
    vol.fromJSON({}, projectRoot);
    const malformed = await getMalformedNativeProjectsAsync(projectRoot, ['ios', 'android']);
    expect(malformed).toStrictEqual([]);
  });
});
