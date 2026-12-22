import { XML } from 'expo/config-plugins';

import { setSplashStrings } from '../withAndroidSplashStrings';

describe(setSplashStrings, () => {
  it('add expo_splash_screen_strings', () => {
    const results = setSplashStrings({ resources: {} }, 'cover');
    const expectXML = `\
<resources>
  <string name="expo_splash_screen_resize_mode" translatable="false">cover</string>
</resources>`;
    expect(XML.format(results)).toEqual(expectXML);
  });

  it('add and remove splashscreen_exit_animation', () => {
    const system = setSplashStrings({ resources: {} }, 'cover', 'system');
    expect(XML.format(system)).toEqual(`\
<resources>
  <string name="expo_splash_screen_resize_mode" translatable="false">cover</string>
  <string name="splashscreen_exit_animation" translatable="false">system</string>
</resources>`);

    const android12And13 = setSplashStrings(system, 'cover', 'system-on-android-12-13');
    expect(XML.format(android12And13)).toEqual(`\
<resources>
  <string name="expo_splash_screen_resize_mode" translatable="false">cover</string>
  <string name="splashscreen_exit_animation" translatable="false">system-on-android-12-13</string>
</resources>`);

    const custom = setSplashStrings(android12And13, 'cover', 'custom');
    expect(XML.format(custom)).toEqual(`\
<resources>
  <string name="expo_splash_screen_resize_mode" translatable="false">cover</string>
</resources>`);
  });

  it('override old expo_splash_screen_strings', () => {
    const results = setSplashStrings(
      { resources: { string: [{ $: { name: 'expo_splash_screen_resize_mode' }, _: 'contain' }] } },
      'native'
    );
    const expectXML = `\
<resources>
  <string name="expo_splash_screen_resize_mode" translatable="false">native</string>
</resources>`;
    expect(XML.format(results)).toEqual(expectXML);
  });
});
