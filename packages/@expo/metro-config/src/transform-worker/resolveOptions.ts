import type { JsTransformerConfig, JsTransformOptions } from '@expo/metro/metro-transform-worker';

function isHermesEngine(options: Pick<JsTransformOptions, 'unstable_transformProfile'>): boolean {
  // NOTE: This has multiple inputs since we also use the `customTransformOptions.engine` option to indicate the Hermes engine.
  return (
    options.unstable_transformProfile === 'hermes-canary' ||
    options.unstable_transformProfile === 'hermes-stable'
  );
}

function isBytecodeEnabled(options: Pick<JsTransformOptions, 'customTransformOptions'>): boolean {
  return options.customTransformOptions?.bytecode === '1';
}

export function shouldMinify(
  options: Pick<
    JsTransformOptions,
    'unstable_transformProfile' | 'customTransformOptions' | 'minify'
  >
): boolean {
  // If using Hermes + bytecode, then skip minification because the Hermes compiler will minify the code.
  if (isHermesEngine(options) && isBytecodeEnabled(options)) {
    return false;
  }

  return options.minify;
}

export function resolveMinifierConfig(
  minifierConfig: JsTransformerConfig['minifierConfig'],
  options: Pick<JsTransformOptions, 'unstable_transformProfile'>
): JsTransformerConfig['minifierConfig'] {
  if (!isHermesEngine(options)) {
    return minifierConfig;
  }

  const compress = minifierConfig?.compress;
  if (compress === false) {
    return minifierConfig;
  } else if (
    compress != null &&
    typeof compress === 'object' &&
    (compress as Record<string, unknown>).arrows !== undefined
  ) {
    return minifierConfig;
  }

  // NOTE(@kitten): Prevent Terser from converting async object methods into async arrows after
  // Babel/noxcturnal Hermes workarounds have already run.
  return {
    ...minifierConfig,
    compress: {
      ...(compress != null && typeof compress === 'object' ? compress : undefined),
      arrows: false,
    },
  };
}
