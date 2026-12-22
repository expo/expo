import * as fs from 'fs';
import * as path from 'path';

import { toObjectAsync, toString } from '../InterfaceBuilder';
import { getIosSplashConfig } from '../getIosSplashConfig';
import { getTemplateAsync } from '../withIosSplashScreenStoryboard';
import { applySplashScreenStoryboard } from '../withIosSplashScreenStoryboardImage';

const templateStoryboardPath = path.resolve(
  __dirname,
  '../../../../../templates/expo-template-bare-minimum/ios/HelloWorld/SplashScreen.storyboard'
);

function getProjectTemplateAsync() {
  return toObjectAsync(fs.readFileSync(templateStoryboardPath, 'utf8'));
}

describe(applySplashScreenStoryboard, () => {
  it(`gets a splash screen without options`, async () => {
    const xml = await getTemplateAsync();

    const contents = await applySplashScreenStoryboard(
      xml,
      getIosSplashConfig({
        image: 'splash.png',
        backgroundColor: '#ff00ff',
        resizeMode: 'cover',
      })
    );

    expect(toString(contents)).not.toMatch(/contentMode="scaleAspectFit"/);
  });

  test(`applies the named background color without an image`, async () => {
    const xml = await getProjectTemplateAsync();

    const contents = applySplashScreenStoryboard(
      xml,
      getIosSplashConfig({ backgroundColor: '#FFE4C4', dark: { backgroundColor: '#1E2A44' } })
    );

    const storyboard = toString(contents);
    expect(storyboard).toMatch(/<color key="backgroundColor" name="SplashScreenBackground"\/>/);
    expect(storyboard).not.toMatch(/<color key="backgroundColor" systemColor=/);
  });

  test(`removes the image view, its constraints and its resource without an image`, async () => {
    const xml = await getProjectTemplateAsync();

    const contents = applySplashScreenStoryboard(xml, getIosSplashConfig({}));

    const storyboard = toString(contents);
    expect(storyboard).not.toMatch(/EXPO-SplashScreen/);
    expect(storyboard).not.toMatch(/<image name="SplashScreenLogo"/);
  });
});
