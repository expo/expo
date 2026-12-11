import type { ImageSourcePropType } from 'react-native';

import {
  NativeTabsTriggerVectorIcon,
  type NativeTabsTriggerIconProps,
} from '../../common/elements';
import type { NativeTabOptions } from '../../types';
import { appendIconOptions, convertOptionsIconToScreensPropsIcon } from '../optionsIconConverter';

describe(convertOptionsIconToScreensPropsIcon, () => {
  it('returns undefined when icon is undefined', () => {
    expect(convertOptionsIconToScreensPropsIcon(undefined)).toBeUndefined();
  });

  it('returns sfSymbol icon when sf is provided', () => {
    expect(convertOptionsIconToScreensPropsIcon({ sf: 'square.fill' })).toEqual({
      platform: 'ios',
      icon: {
        type: 'sfSymbol',
        name: 'square.fill',
      },
    });
  });

  it('returns imageSource when src is a numeric resource identifier', () => {
    const src = 123;
    expect(convertOptionsIconToScreensPropsIcon({ src })).toEqual({
      platform: 'ios',
      icon: {
        type: 'imageSource',
        imageSource: src,
        renderingMode: 'original',
      },
    });
  });

  it('returns undefined when sf is falsy (empty string)', () => {
    // @ts-expect-error testing falsy value
    expect(convertOptionsIconToScreensPropsIcon({ sf: '' })).toBeUndefined();
  });

  it('returns undefined when src is falsy (null)', () => {
    // Intentionally passing null to test falsy value handling
    expect(
      convertOptionsIconToScreensPropsIcon({ src: null as unknown as ImageSourcePropType })
    ).toBeUndefined();
  });

  it('prefers sf over src when both are provided', () => {
    const src = { uri: 'https://example.com/icon.png' };
    const sf = 'star.fill';
    expect(convertOptionsIconToScreensPropsIcon({ sf, src })).toEqual({
      platform: 'ios',
      icon: {
        type: 'sfSymbol',
        name: sf,
      },
    });
  });

  it('returns undefined when only drawable is provided (Android-only field)', () => {
    const drawableOnly = { drawable: 'ic_launcher' } as const;
    expect(convertOptionsIconToScreensPropsIcon(drawableOnly)).toBeUndefined();
  });

  describe('xcasset', () => {
    it('returns xcasset icon when xcasset is provided', () => {
      expect(convertOptionsIconToScreensPropsIcon({ xcasset: 'custom-icon' })).toEqual({
        platform: 'ios',
        icon: {
          type: 'xcasset',
          name: 'custom-icon',
        },
      });
    });

    it('returns xcasset icon even when an icon color is passed, so symbol sets still resolve via imageNamed:', () => {
      expect(convertOptionsIconToScreensPropsIcon({ xcasset: 'custom-icon' }, '#ff0000')).toEqual({
        platform: 'ios',
        icon: {
          type: 'xcasset',
          name: 'custom-icon',
        },
      });
    });

    it('returns undefined when xcasset is falsy (empty string)', () => {
      expect(convertOptionsIconToScreensPropsIcon({ xcasset: '' })).toBeUndefined();
    });

    it('prefers sf over xcasset when both are provided', () => {
      expect(
        convertOptionsIconToScreensPropsIcon({ sf: 'star.fill', xcasset: 'custom-icon' })
      ).toEqual({ platform: 'ios', icon: { type: 'sfSymbol', name: 'star.fill' } });
    });

    it('ignores renderingMode', () => {
      expect(
        convertOptionsIconToScreensPropsIcon({ xcasset: 'custom-icon', renderingMode: 'original' })
      ).toEqual({ platform: 'ios', icon: { type: 'xcasset', name: 'custom-icon' } });
    });
  });

  describe('renderingMode', () => {
    const src = { uri: 'https://example.com/icon.png' };

    it('renders an image as a template when renderingMode is "template"', () => {
      expect(convertOptionsIconToScreensPropsIcon({ src, renderingMode: 'template' })).toEqual({
        platform: 'ios',
        icon: { type: 'imageSource', imageSource: src, renderingMode: 'template' },
      });
    });

    it('keeps the image colors when renderingMode is "original"', () => {
      expect(
        convertOptionsIconToScreensPropsIcon({ src, renderingMode: 'original' }, '#ff0000')
      ).toEqual({
        platform: 'ios',
        icon: { type: 'imageSource', imageSource: src, renderingMode: 'original' },
      });
    });

    it('renders an image as a template when renderingMode is not set and an icon color is set', () => {
      expect(convertOptionsIconToScreensPropsIcon({ src }, '#ff0000')).toEqual({
        platform: 'ios',
        icon: { type: 'imageSource', imageSource: src, renderingMode: 'template' },
      });
    });

    it('keeps the image colors when renderingMode and icon color are not set', () => {
      expect(convertOptionsIconToScreensPropsIcon({ src })).toEqual({
        platform: 'ios',
        icon: { type: 'imageSource', imageSource: src, renderingMode: 'original' },
      });
    });

    it('renders an SF Symbol in monochrome when renderingMode is "template"', () => {
      expect(
        convertOptionsIconToScreensPropsIcon({ sf: 'star.fill', renderingMode: 'template' })
      ).toEqual({
        platform: 'ios',
        icon: { type: 'sfSymbol', name: 'star.fill', renderingMode: 'monochrome' },
      });
    });

    it('keeps the SF Symbol colors when renderingMode is "original"', () => {
      expect(
        convertOptionsIconToScreensPropsIcon({ sf: 'star.fill', renderingMode: 'original' })
      ).toEqual({
        platform: 'ios',
        icon: { type: 'sfSymbol', name: 'star.fill', renderingMode: 'original' },
      });
    });
  });
});

describe(appendIconOptions, () => {
  const ICON_FAMILY = {
    getImageSource: (name: 'a' | 'b' | 'c') => Promise.resolve({ uri: name }),
  };
  it.each([
    [{}, {}],
    [{ sf: '0.circle' }, { icon: { sf: '0.circle' }, selectedIcon: undefined }],
    [
      { sf: { default: '0.circle', selected: '0.circle.fill' } },
      { icon: { sf: '0.circle' }, selectedIcon: { sf: '0.circle.fill' } },
    ],
    [
      { sf: { selected: '0.circle.fill' } },
      { icon: undefined, selectedIcon: { sf: '0.circle.fill' } },
    ],
    [
      { src: { uri: 'xxx', scale: 2 } },
      { icon: { src: { uri: 'xxx', scale: 2 } }, selectedIcon: undefined },
    ],
    [
      { src: { default: { uri: 'xxx' }, selected: { uri: 'yyy' } } },
      { icon: { src: { uri: 'xxx' } }, selectedIcon: { src: { uri: 'yyy' } } },
    ],
    [
      {
        sf: '0.circle',
        src: <NativeTabsTriggerVectorIcon family={ICON_FAMILY} name="a" />,
      },
      { icon: { sf: '0.circle' }, selectedIcon: undefined },
    ],
    [{ xcasset: 'custom-icon' }, { icon: { xcasset: 'custom-icon' }, selectedIcon: undefined }],
    [
      { xcasset: { default: 'home-outline', selected: 'home-filled' } },
      { icon: { xcasset: 'home-outline' }, selectedIcon: { xcasset: 'home-filled' } },
    ],
    [
      { xcasset: { selected: 'home-filled' } },
      { icon: undefined, selectedIcon: { xcasset: 'home-filled' } },
    ],
    [
      { sf: '0.circle', renderingMode: 'original' },
      { icon: { sf: '0.circle', renderingMode: 'original' }, selectedIcon: undefined },
    ],
    [
      { sf: '0.circle', renderingMode: { selected: 'original' } },
      { icon: { sf: '0.circle' }, selectedIcon: { sf: '0.circle', renderingMode: 'original' } },
    ],
    [
      {
        src: { default: { uri: 'xxx' }, selected: { uri: 'yyy' } },
        renderingMode: { default: 'template', selected: 'original' },
      },
      {
        icon: { src: { uri: 'xxx' }, renderingMode: 'template' },
        selectedIcon: { src: { uri: 'yyy' }, renderingMode: 'original' },
      },
    ],
  ] satisfies [NativeTabsTriggerIconProps, NativeTabOptions][])(
    'should append icon props %p to options correctly',
    (props, expected) => {
      const options: NativeTabOptions = {};
      appendIconOptions(options, props);
      expect(options).toEqual(expected);
    }
  );
  it('loads a vector icon once when only the selected renderingMode is set', () => {
    const options: NativeTabOptions = {};
    appendIconOptions(options, {
      src: <NativeTabsTriggerVectorIcon family={ICON_FAMILY} name="a" />,
      renderingMode: { selected: 'original' },
    });
    expect(options.selectedIcon).toEqual({ src: expect.any(Promise), renderingMode: 'original' });
    const { icon, selectedIcon } = options;
    expect(selectedIcon && 'src' in selectedIcon && selectedIcon.src).toBe(
      icon && 'src' in icon && icon.src
    );
  });
  it('when vector icon is used, promise is set', () => {
    const options: NativeTabOptions = {};
    const props: NativeTabsTriggerIconProps = {
      src: {
        default: <NativeTabsTriggerVectorIcon family={ICON_FAMILY} name="a" />,
        selected: { uri: 'yyy' },
      },
    };
    appendIconOptions(options, props);
    expect(options).toEqual({
      icon: { src: expect.any(Promise) },
      selectedIcon: {
        src: { uri: 'yyy' },
      },
    });
  });
});
