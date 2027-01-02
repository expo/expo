import { setSystemEmojiFallback } from '../withFontsIos';

describe('setSystemEmojiFallback', () => {
  it('sets the Info.plist key when enabled', () => {
    expect(setSystemEmojiFallback({ UIAppFonts: ['Inter.ttf'] }, true)).toEqual({
      UIAppFonts: ['Inter.ttf'],
      ExpoFontUseSystemEmojiFallback: true,
    });
  });

  it('removes the Info.plist key when disabled', () => {
    expect(
      setSystemEmojiFallback(
        { UIAppFonts: ['Inter.ttf'], ExpoFontUseSystemEmojiFallback: true },
        false
      )
    ).toEqual({ UIAppFonts: ['Inter.ttf'] });
  });
});
