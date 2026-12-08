import { resolveMinifierConfig, shouldMinify } from '../resolveOptions';

describe(shouldMinify, () => {
  it(`returns false when hermes + bytecode`, () => {
    expect(
      shouldMinify({
        unstable_transformProfile: 'hermes-canary',
        minify: true,
        customTransformOptions: {
          __proto__: null,
          bytecode: '1',
        },
      })
    ).toBe(false);
    expect(
      shouldMinify({
        unstable_transformProfile: 'hermes-stable',
        minify: true,
        customTransformOptions: {
          __proto__: null,
          bytecode: '1',
        },
      })
    ).toBe(false);
  });
  it(`returns minify when hermes + no bytecode`, () => {
    expect(
      shouldMinify({
        unstable_transformProfile: 'hermes-canary',
        minify: true,
        customTransformOptions: {
          __proto__: null,
        },
      })
    ).toBe(true);
    expect(
      shouldMinify({
        unstable_transformProfile: 'hermes-stable',
        minify: false,
        customTransformOptions: {
          __proto__: null,
        },
      })
    ).toBe(false);

    expect(
      shouldMinify({
        unstable_transformProfile: 'hermes-stable',
        minify: true,
        customTransformOptions: {
          __proto__: null,
          // A non-`'1'` value must not enable bytecode; the augmented type only models the
          // enabled state (`'1'`), so cast to exercise the strict equality check at runtime.
          bytecode: false as unknown as '1',
        },
      })
    ).toBe(true);
  });

  it(`returns minify with default transform profile`, () => {
    expect(
      shouldMinify({
        unstable_transformProfile: 'default',
        minify: true,
        customTransformOptions: {
          __proto__: null,
        },
      })
    ).toBe(true);
    expect(
      shouldMinify({
        unstable_transformProfile: 'default',
        minify: false,
        customTransformOptions: {
          __proto__: null,
        },
      })
    ).toBe(false);
  });
});

describe(resolveMinifierConfig, () => {
  it(`defaults compress.arrows to false for hermes profiles`, () => {
    expect(
      resolveMinifierConfig(
        { compress: { reduce_funcs: false }, output: { comments: false } },
        { unstable_transformProfile: 'hermes-stable' }
      )
    ).toEqual({
      compress: { reduce_funcs: false, arrows: false },
      output: { comments: false },
    });

    expect(
      resolveMinifierConfig(
        { output: { comments: false } },
        { unstable_transformProfile: 'hermes-canary' }
      )
    ).toEqual({
      compress: { arrows: false },
      output: { comments: false },
    });

    expect(
      resolveMinifierConfig({ compress: true }, { unstable_transformProfile: 'hermes-stable' })
    ).toEqual({
      compress: { arrows: false },
    });
  });

  it(`preserves explicit compress.arrows and compress: false for hermes profiles`, () => {
    const explicitArrows = { compress: { arrows: true, reduce_funcs: false } };
    expect(
      resolveMinifierConfig(explicitArrows, { unstable_transformProfile: 'hermes-stable' })
    ).toBe(explicitArrows);

    const disabledCompress = { compress: false };
    expect(
      resolveMinifierConfig(disabledCompress, { unstable_transformProfile: 'hermes-stable' })
    ).toBe(disabledCompress);
  });

  it(`leaves minifierConfig unchanged for non-hermes profiles`, () => {
    const config = { compress: { reduce_funcs: false } };
    expect(resolveMinifierConfig(config, { unstable_transformProfile: 'default' })).toBe(config);
  });
});
