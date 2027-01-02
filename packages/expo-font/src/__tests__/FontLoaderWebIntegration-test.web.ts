import ExpoFontLoader from '../ExpoFontLoader';
import * as Font from '../Font';
import * as FontLoader from '../FontLoader';

// Exercises the real, unmocked `ExpoFontLoader.web` pipeline end to end. jsdom has no
// `document.fonts`, so `loadAsync` resolves without waiting for a fetch.

const STYLE_ID = 'expo-generated-fonts';

// Reads the CSSOM, because rules added with `insertRule` never reach `textContent`. jsdom
// serializes a rule as `@font-face {a: b;}`, so compact it to what `_createWebFontTemplate` writes.
function injectedCss(): string {
  const sheet = (document.getElementById(STYLE_ID) as HTMLStyleElement | null)?.sheet;
  return [...(sheet?.cssRules ?? [])]
    .map((rule) => rule.cssText.replace(/\s*([{:;])\s*/g, '$1').replace(/;}/g, '}'))
    .join('');
}

if (typeof window === 'undefined') {
  it('noop', async () => {});
} else {
  // jsdom never exposes the `CSSFontFaceRule` global, and its `@font-face` style object lacks
  // camelCase accessors (`fontFamily`, `fontWeight`, ...), only raw kebab-case properties. This
  // shim adds both, so the production matching code can run against jsdom.
  beforeAll(() => {
    const probe = document.createElement('style');
    document.head.appendChild(probe);
    probe.appendChild(document.createTextNode('@font-face{font-family:"__probe__";src:url("p")}'));
    const rule: any = [...((probe.sheet as any)?.cssRules ?? [])][0];
    if (rule) {
      if (typeof (globalThis as any).CSSFontFaceRule === 'undefined') {
        (globalThis as any).CSSFontFaceRule = rule.constructor;
      }
      const proto = Object.getPrototypeOf(rule.style);
      for (const [camel, kebab] of [
        ['fontFamily', 'font-family'],
        ['fontWeight', 'font-weight'],
        ['fontStyle', 'font-style'],
        ['fontDisplay', 'font-display'],
      ] as const) {
        if (!(camel in proto)) {
          Object.defineProperty(proto, camel, {
            configurable: true,
            get(this: CSSStyleDeclaration) {
              return this.getPropertyValue(kebab);
            },
          });
        }
      }
    }
    document.head.removeChild(probe);
  });

  afterEach(() => {
    document.getElementById(STYLE_ID)?.remove();
  });

  it('injects one @font-face rule per face, with correct descriptors, for a multi-face family', async () => {
    await Font.loadAsync([
      {
        fontFamily: 'Real Family',
        fontDefinitions: [
          { path: 'regular.ttf', weight: 400 },
          { path: 'bold.ttf', weight: 700 },
          { path: 'italic.ttf', weight: 400, style: 'italic' },
        ],
      },
    ]);

    const css = injectedCss();
    expect(css).toContain(
      '@font-face{font-family:"Real Family";src:url("regular.ttf");font-weight:400}'
    );
    expect(css).toContain(
      '@font-face{font-family:"Real Family";src:url("bold.ttf");font-weight:700}'
    );
    expect(css).toContain(
      '@font-face{font-family:"Real Family";src:url("italic.ttf");font-weight:400;font-style:italic}'
    );
    expect(css.match(/@font-face/g)).toHaveLength(3);
  });

  it('adds each face to the shared stylesheet without replacing it', async () => {
    await FontLoader.loadFontFamilyAsync('Stable Family', [{ path: 'regular.ttf', weight: 400 }]);
    const style = document.getElementById(STYLE_ID) as HTMLStyleElement;
    const sheet = style.sheet;

    await FontLoader.loadFontFamilyAsync('Stable Family', [
      { path: 'bold.ttf', weight: 700 },
      { path: 'italic.ttf', weight: 400, style: 'italic' },
    ]);

    expect(document.getElementById(STYLE_ID)).toBe(style);
    expect(style.sheet).toBe(sheet);
    expect(sheet?.cssRules).toHaveLength(3);
  });

  it('does not inject a duplicate rule when the same face loads twice', async () => {
    await FontLoader.loadFontFamilyAsync('Dup Family', [{ path: 'dup.ttf', weight: 400 }]);
    await FontLoader.loadFontFamilyAsync('Dup Family', [{ path: 'dup.ttf', weight: 'normal' }]);

    const css = injectedCss();
    expect(css.match(/dup\.ttf/g)).toHaveLength(1);
  });

  it('still injects a separate rule for a different family with the same descriptors', async () => {
    const fontDefinitions = [{ path: 'shared.ttf', weight: 400 }];

    await FontLoader.loadFontFamilyAsync('FamilyA', fontDefinitions);
    await FontLoader.loadFontFamilyAsync('FamilyB', fontDefinitions);

    const css = injectedCss();
    expect(css.match(/shared\.ttf/g)).toHaveLength(2);
  });

  it('dedupes faces and reports isLoaded for a family name containing a space', async () => {
    const fontDefinitions = [
      { path: 'regular.ttf', weight: 400 },
      { path: 'bold.ttf', weight: 700 },
    ];

    await FontLoader.loadFontFamilyAsync('Wix Madefor Text', fontDefinitions);
    await FontLoader.loadFontFamilyAsync('Wix Madefor Text', fontDefinitions);

    const css = injectedCss();
    expect(css.match(/@font-face/g)).toHaveLength(2);
    expect(ExpoFontLoader.isLoaded!('Wix Madefor Text')).toBe(true);
  });

  it('warns in dev when two faces resolve to the same effective descriptors, and only then', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      // No style on either face and 'normal' = 400, so CSS resolves both to the same descriptors.
      await FontLoader.loadFontFamilyAsync('Colliding Family', [
        { path: 'a.ttf', weight: 400 },
        { path: 'b.ttf', weight: 'normal' },
      ]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]![0]).toContain('Colliding Family');

      warn.mockClear();
      await FontLoader.loadFontFamilyAsync('Distinct Family', [
        { path: 'a.ttf', weight: 400 },
        { path: 'b.ttf', weight: 400, style: 'italic' },
        { path: 'c.ttf', weight: '100 900' },
      ]);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  describe('with document.fonts', () => {
    afterEach(() => {
      delete (document as any).fonts;
      jest.useRealTimers();
    });

    it('fetches the file again when a load is retried after a timeout', async () => {
      jest.useFakeTimers();
      const load = jest
        .fn()
        .mockReturnValueOnce(new Promise(() => {}))
        .mockResolvedValue([]);
      (document as any).fonts = { load };

      const firstAttempt = expect(
        Font.loadAsync('Retry Family', { uri: 'retry.woff2' })
      ).rejects.toMatchObject({ code: 'ERR_DOWNLOAD' });
      await jest.advanceTimersByTimeAsync(12000);
      await firstAttempt;
      expect(Font.isLoaded('Retry Family')).toBe(false);

      await Font.loadAsync('Retry Family', { uri: 'retry.woff2' });
      expect(load).toHaveBeenCalledTimes(2);
      expect(Font.isLoaded('Retry Family')).toBe(true);
      expect(injectedCss().match(/retry\.woff2/g)).toHaveLength(1);
    });

    it('rejects unloading a font that is still loading, and keeps the font', async () => {
      let finishLoading!: () => void;
      (document as any).fonts = {
        load: () => new Promise<void>((resolve) => (finishLoading = resolve)),
      };

      const loading = Font.loadAsync('Loading Family', { uri: 'loading.woff2' });
      await expect(Font.unloadAsync('Loading Family')).rejects.toMatchObject({
        code: 'ERR_UNLOAD',
      });
      finishLoading();
      await loading;

      expect(Font.isLoaded('Loading Family')).toBe(true);
      expect(injectedCss()).toContain('loading.woff2');
    });
  });

  it('returns each family once, unquoted, from getLoadedFonts for a multi-face family with a space in its name', async () => {
    await FontLoader.loadFontFamilyAsync('Wix Madefor Text', [
      { path: 'regular.ttf', weight: 400 },
      { path: 'bold.ttf', weight: 700 },
      { path: 'italic.ttf', weight: 400, style: 'italic' },
    ]);

    expect(ExpoFontLoader.getLoadedFonts()).toEqual(['Wix Madefor Text']);
  });
}
