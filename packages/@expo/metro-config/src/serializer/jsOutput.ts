/**
 * Copyright © 2023-present 650 Industries (Expo). All rights reserved.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import type { types as t } from '@babel/core';
import type {
  FBSourceFunctionMap,
  MetroSourceMapSegmentTuple,
  VlqMap,
} from '@expo/metro/metro-source-map';
import type { JsTransformerConfig } from '@expo/metro/metro-transform-worker';
import type { Module } from '@expo/metro/metro/DeltaBundler/types';

import type { EmbeddedVaryDim } from '../cache-vary/ambient';
import type { Options as CollectDependenciesOptions } from '../transform-worker/collect-dependencies';
import type { ComposableSourceMap } from './sourceMap';

export type JSFileType = 'js/script' | 'js/module' | 'js/module/asset';

export type JsOutput = {
  data: {
    code: string;
    lineCount: number;
    map: VlqMap;
    functionMap: FBSourceFunctionMap | null;

    css?: {
      code: string;
      lineCount: number;
      map: MetroSourceMapSegmentTuple[];
      functionMap: FBSourceFunctionMap | null;
    };

    ast?: t.File;

    scopeHoistedMap?: { map: ComposableSourceMap; modules: readonly Module[] };

    hasCjsExports?: boolean;

    readonly reconcile?: ReconcileTransformSettings;
    readonly reactServerReference?: string;
    readonly reactServerExportNames?: string[];
    readonly reactClientReference?: string;
    readonly expoDomComponentReference?: string;
    readonly loaderReference?: string;
  };
  type: JSFileType;
};

export type CSSMetadata = {
  code: string;
  lineCount: number;
  map: unknown[];
  functionMap: null;
  skipCache?: boolean;
  externalImports: { url: string; supports: string | null; media: string | null }[];
};

export type ExpoJsOutput = Omit<JsOutput, 'data'> & {
  data: JsOutput['data'] & {
    skipCache?: boolean;
    profiling?: {
      start: number;
      end: number;
      duration: number;
    };
    css?: CSSMetadata;
    expoCacheVary?: EmbeddedVaryDim[];
  };
};

export type ReconcileTransformSettings = {
  inlineRequires: boolean;
  importDefault: string;
  importAll: string;
  globalPrefix: string;
  unstable_useStaticHermesModuleFactory?: boolean;
  unstable_compactOutput?: boolean;
  minify?: {
    minifierPath: string;
    minifierConfig: JsTransformerConfig['minifierConfig'];
  };
  collectDependenciesOptions: CollectDependenciesOptions;

  unstable_dependencyMapReservedName?: string | null;
  optimizationSizeLimit?: number;
  unstable_disableNormalizePseudoGlobals?: boolean;

  normalizePseudoGlobals: boolean;
};

export function isExpoJsOutput(output: any): output is ExpoJsOutput {
  return 'data' in output && typeof output.data === 'object';
}

// Because transform options can be passed directly during export, or through a query parameter
// during a request, we need to normalize the options.
export function isTransformOptionTruthy(option: any): boolean {
  return option === true || option === 'true' || option === '1';
}
