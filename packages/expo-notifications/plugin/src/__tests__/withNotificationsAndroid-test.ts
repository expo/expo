import { compileModsAsync } from 'expo/config-plugins';
import { fs, vol } from 'memfs';
import * as path from 'path';

import {
  setNotificationIconAsync,
  setNotificationLargeIconAsync,
  setNotificationSounds,
  withNotificationsAndroid,
} from '../withNotificationsAndroid';

export function getDirFromFS(fsJSON: Record<string, string | null>, rootDir: string) {
  return Object.entries(fsJSON)
    .filter(([path, value]) => value !== null && path.startsWith(rootDir))
    .reduce<Record<string, string>>(
      (acc, [path, fileContent]) => ({
        ...acc,
        [path.substring(rootDir.length).startsWith('/')
          ? path.substring(rootDir.length + 1)
          : path.substring(rootDir.length)]: fileContent as string,
      }),
      {}
    );
}

const SAMPLE_COLORS_XML = `<?xml version="1.0" encoding="utf-8"?>
    <resources>
      <!-- Below line is handled by '@expo/configure-splash-screen' command and it's discouraged to modify it manually -->
      <color name="splashscreen_background">#FFFFFF</color>
    </resources>
    `;

jest.mock('fs');

const fsReal = jest.requireActual('fs') as typeof fs;

const LIST_OF_GENERATED_NOTIFICATION_FILES = [
  'android/app/src/main/res/drawable-mdpi/notification_icon.png',
  'android/app/src/main/res/drawable-hdpi/notification_icon.png',
  'android/app/src/main/res/drawable-xhdpi/notification_icon.png',
  'android/app/src/main/res/drawable-xxhdpi/notification_icon.png',
  'android/app/src/main/res/drawable-xxxhdpi/notification_icon.png',
  'android/app/src/main/res/values/colors.xml',
  'assets/notificationIcon.png',
  'assets/notification_sound.wav',
  'android/app/src/main/res/raw/notification_sound.wav',
];

const LIST_OF_GENERATED_LARGE_ICON_FILES = [
  'android/app/src/main/res/drawable-mdpi/notification_large_icon.png',
  'android/app/src/main/res/drawable-hdpi/notification_large_icon.png',
  'android/app/src/main/res/drawable-xhdpi/notification_large_icon.png',
  'android/app/src/main/res/drawable-xxhdpi/notification_large_icon.png',
  'android/app/src/main/res/drawable-xxxhdpi/notification_large_icon.png',
  'android/app/src/main/res/values/colors.xml',
  'assets/notificationIcon.png',
  'assets/notification_sound.wav',
];

const iconPath = path.resolve(__dirname, './fixtures/icon.png');
const soundPath = path.resolve(__dirname, './fixtures/cat.wav');

const projectRoot = '/app';

describe('Android notifications configuration', () => {
  beforeEach(async () => {
    const icon = fsReal.readFileSync(iconPath);
    const sound = fsReal.readFileSync(soundPath);
    vol.fromJSON(
      { './android/app/src/main/res/values/colors.xml': SAMPLE_COLORS_XML },
      projectRoot
    );
    setUpDrawableDirectories();
    vol.mkdirpSync('/app/assets');
    vol.writeFileSync('/app/assets/notificationIcon.png', icon);
    vol.writeFileSync('/app/assets/notification_sound.wav', sound);
  });

  afterEach(() => {
    vol.reset();
  });

  afterAll(() => {
    jest.unmock('@expo/image-utils');
    jest.unmock('fs');
  });

  it('opts in to FID registration and removes the setting when the app opts out', async () => {
    const key = 'firebase_messaging_installation_id_enabled';
    const manifestPath = projectRoot + '/android/app/src/main/AndroidManifest.xml';
    const config = { name: 'Test', slug: 'test' };
    const options = { projectRoot, platforms: ['android' as const], introspect: true };
    const enabled = await compileModsAsync(
      withNotificationsAndroid({ ...config }, { useFcmInstallationId: true }),
      options
    );
    expect(
      enabled._internal?.modResults.android.manifest.manifest.application[0]['meta-data']
    ).toContainEqual({
      $: { 'android:name': key, 'android:value': 'true' },
    });

    vol.writeFileSync(
      manifestPath,
      `<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:name=".MainApplication"><meta-data android:name="${key}" android:value="true"/></application></manifest>`
    );
    const disabled = await compileModsAsync(withNotificationsAndroid({ ...config }, {}), options);
    expect(
      disabled._internal?.modResults.android.manifest.manifest.application[0]['meta-data'] ?? []
    ).toHaveLength(0);
  });

  it('writes all the asset files (sounds and images) as expected', async () => {
    await setNotificationIconAsync(projectRoot, '/app/assets/notificationIcon.png');
    setNotificationSounds(projectRoot, ['/app/assets/notification_sound.wav']);

    const after = getDirFromFS(vol.toJSON(), projectRoot);
    expect(Object.keys(after).sort()).toEqual(LIST_OF_GENERATED_NOTIFICATION_FILES.sort());
  });

  it('writes the large icon files as expected', async () => {
    await setNotificationLargeIconAsync(projectRoot, '/app/assets/notificationIcon.png');

    const after = getDirFromFS(vol.toJSON(), projectRoot);
    expect(Object.keys(after).sort()).toEqual(LIST_OF_GENERATED_LARGE_ICON_FILES.sort());
  });

  it('Safely remove the large icon if it exists, and ignore if it doesnt', async () => {
    const before = getDirFromFS(vol.toJSON(), projectRoot);
    await setNotificationLargeIconAsync(projectRoot, '/app/assets/notificationIcon.png');

    await setNotificationLargeIconAsync(projectRoot, null);
    expect(getDirFromFS(vol.toJSON(), projectRoot)).toMatchObject(before);

    // now remove again to make sure we don't throw in that case
    await setNotificationLargeIconAsync(projectRoot, null);
    expect(getDirFromFS(vol.toJSON(), projectRoot)).toMatchObject(before);
  });

  it('Safely remove icon if it exists, and ignore if it doesnt', async () => {
    const before = getDirFromFS(vol.toJSON(), projectRoot);
    // first set the icon
    await setNotificationIconAsync(projectRoot, '/app/assets/notificationIcon.png');

    // now remove
    await setNotificationIconAsync(projectRoot, null);

    const after = getDirFromFS(vol.toJSON(), projectRoot);
    expect(before).toMatchObject(after);

    // now remove again to make sure we don't throw in that case
    await setNotificationIconAsync(projectRoot, null);

    const final = getDirFromFS(vol.toJSON(), projectRoot);
    expect(before).toMatchObject(final);
  });
});

function setUpDrawableDirectories() {
  vol.mkdirpSync('/app/android/app/src/main/res/drawable-mdpi');
  vol.mkdirpSync('/app/android/app/src/main/res/drawable-hdpi');
  vol.mkdirpSync('/app/android/app/src/main/res/drawable-xhdpi');
  vol.mkdirpSync('/app/android/app/src/main/res/drawable-xxhdpi');
  vol.mkdirpSync('/app/android/app/src/main/res/drawable-xxxhdpi');
}
