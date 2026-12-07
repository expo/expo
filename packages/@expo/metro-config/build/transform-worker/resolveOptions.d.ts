import type { JsTransformerConfig, JsTransformOptions } from '@expo/metro/metro-transform-worker';
export declare function shouldMinify(options: Pick<JsTransformOptions, 'unstable_transformProfile' | 'customTransformOptions' | 'minify'>): boolean;
export declare function resolveMinifierConfig(minifierConfig: JsTransformerConfig['minifierConfig'], options: Pick<JsTransformOptions, 'unstable_transformProfile'>): JsTransformerConfig['minifierConfig'];
