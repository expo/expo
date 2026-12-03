import type { JsTransformerConfig, JsTransformOptions } from '@expo/metro/metro-transform-worker';

import {
  getNoxcturnalCacheKeyFiles,
  tryTransformJSWithNoxcturnal,
} from '../../noxcturnal/metro-transform-worker';
import { transformFileFullyWithNoxcturnalSync } from '../../noxcturnal/noxcturnal-transformer';

jest.mock('../../noxcturnal/noxcturnal-transformer', () => ({
  ...jest.requireActual('../../noxcturnal/noxcturnal-transformer'),
  transformFileFullyWithNoxcturnalSync: jest.fn(() => ({
    status: 'fallback',
    reason: 'worklets',
  })),
}));

it('falls back after one full native attempt without producing an intermediate transform', async () => {
  const file = {
    code: "function worklet() { 'worklet'; }",
    filename: '/app/worklet.js',
    inputFileSize: 33,
    type: 'js/module' as const,
    functionMap: null,
  };
  const context = {
    config: {} as JsTransformerConfig,
    projectRoot: '/app',
    options: {
      dev: true,
      minify: false,
      inlinePlatform: false,
      inlineRequires: false,
      platform: null,
      type: 'module',
      unstable_transformProfile: 'default',
      customTransformOptions: { engine: 'hermes' },
    } satisfies JsTransformOptions,
  };
  const completeFullTransform = jest.fn();

  await expect(
    tryTransformJSWithNoxcturnal(
      file,
      context,
      {
        hasNonDefaultBabelConfig: false,
        isDefaultExpoTransformer: true,
      },
      { completeFullTransform }
    )
  ).resolves.toEqual({ status: 'fallback' });

  expect(transformFileFullyWithNoxcturnalSync).toHaveBeenCalledTimes(1);
  expect(completeFullTransform).not.toHaveBeenCalled();
});

it('resolves the files used to invalidate the native transform cache', () => {
  expect(() => getNoxcturnalCacheKeyFiles()).not.toThrow();
});
