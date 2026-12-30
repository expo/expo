import { getConfig } from '@expo/config';
import {
  VaryingCacheStore,
  type AmbientVaryScheme,
} from '@expo/metro-config/build/cache-vary/VaryingCacheStore';
import type { ConfigT as MetroConfig } from '@expo/metro/metro-config';
import type Bundler from '@expo/metro/metro/Bundler';
import DeltaCalculator from '@expo/metro/metro/DeltaBundler/DeltaCalculator';
import crypto from 'node:crypto';

import { Log } from '../../../log';
import { env } from '../../../utils/env';
import { debugEvent } from './metroDebugEvents';

interface ObservedAmbientValue {
  scheme: AmbientVaryScheme;
  name: string;
  value: string | undefined;
}

interface EmbeddedVaryDim {
  scheme: string;
  name: string;
  fp: string;
}

type CacheVaryPatchedBundler = Bundler & {
  __expoCacheVaryTransformFilePatched?: boolean;
};

const SHA1_HEX_PATTERN = /^[0-9a-f]{40}$/;

// Duplicated from `@expo/metro-config/src/cache-vary/ambient.ts`.
function readAmbientVaryValue(scheme: AmbientVaryScheme, name: string): string | undefined {
  switch (scheme) {
    case 'env':
      return process.env[name];
  }
}

function fingerprintAmbientValue(value: string | undefined): string {
  // Match `@expo/metro-config/src/cache-vary/ambient.ts`: JSON framing separates unset from empty.
  const input = value === undefined ? '' : JSON.stringify(value);
  return crypto.createHash('sha1').update(input).digest('hex');
}

const isAmbientVaryScheme = (scheme: string): scheme is AmbientVaryScheme => scheme === 'env';

const dimId = (dim: { scheme: string; name: string }): string => `${dim.scheme}:${dim.name}`;

const embeddedVaryDims = (value: unknown): EmbeddedVaryDim[] | undefined => {
  const dims = (value as any)?.output?.[0]?.data?.expoCacheVary;
  return Array.isArray(dims) && dims.length > 0 ? dims : undefined;
};

function isStaleEmbeddedDim(dim: EmbeddedVaryDim, current: string | undefined): boolean {
  return SHA1_HEX_PATTERN.test(dim.fp) && dim.fp !== fingerprintAmbientValue(current);
}

const _observedAmbientValues = new Map<string, ObservedAmbientValue>();
let _hasWarnedDeltaScanFailure = false;

function reportDeltaScanFailure(e: unknown): void {
  const error = e instanceof Error ? e : new Error(String(e));
  debugEvent('cache_vary_delta_scan_failed', {
    error: debugEvent.error(error),
  });
  if (!_hasWarnedDeltaScanFailure) {
    _hasWarnedDeltaScanFailure = true;
    Log.warn(
      `Failed to inspect Metro delta for environment cache invalidation; restart the dev server if environment variable changes do not take effect. (${error.message})`
    );
  }
}

function collectDeltaAmbientDims(
  result: { added?: unknown; modified?: unknown } | null | undefined
): Map<string, { scheme: AmbientVaryScheme; name: string; fps: Set<string> }> | null {
  const deltaDims = new Map<
    string,
    { scheme: AmbientVaryScheme; name: string; fps: Set<string> }
  >();
  try {
    for (const modules of [result?.added, result?.modified]) {
      if (modules == null) {
        continue;
      }
      for (const module of (modules as Map<string, unknown>).values()) {
        const dims = embeddedVaryDims(module);
        if (!dims) {
          continue;
        }
        for (const dim of dims) {
          if (!isAmbientVaryScheme(dim.scheme)) {
            continue;
          }
          const id = dimId(dim);
          let entry = deltaDims.get(id);
          if (!entry) {
            entry = { scheme: dim.scheme, name: dim.name, fps: new Set() };
            deltaDims.set(id, entry);
          }
          entry.fps.add(dim.fp);
        }
      }
    }
  } catch (e) {
    reportDeltaScanFailure(e);
    return null;
  }
  return deltaDims;
}

function hasMismatchedGraphModule(
  dependencies: unknown,
  id: string,
  current: string | undefined,
  result: { added?: Map<string, unknown>; modified?: Map<string, unknown> } | null | undefined
): boolean {
  if (dependencies == null) {
    return false;
  }
  try {
    for (const [filePath, module] of dependencies as Iterable<[string, unknown]>) {
      const dims = embeddedVaryDims(module);
      if (
        dims?.some(
          (dim) =>
            dimId(dim) === id &&
            (isStaleEmbeddedDim(dim, current) ||
              (!SHA1_HEX_PATTERN.test(dim.fp) &&
                !result?.added?.has?.(filePath) &&
                !result?.modified?.has?.(filePath)))
        )
      ) {
        return true;
      }
    }
  } catch (e) {
    reportDeltaScanFailure(e);
    // Stay conservatively dirty when Metro's graph cannot be inspected
    return true;
  }
  return false;
}

export function withMetroCacheVary(config: MetroConfig): MetroConfig {
  if (env.EXPO_NO_CACHE_VARY) {
    return config;
  } else {
    // The plugins that inline `process.env.APP_MANIFEST` record this variable as a cache-vary
    // dimension. Set it before Metro starts the transform workers, which inherit the environment.
    const { exp } = getConfig(config.projectRoot, {
      isPublicConfig: true,
      skipSDKVersionRequirement: true,
    });
    process.env.__EXPO_APP_CONFIG_FINGERPRINT = crypto
      .createHash('sha1')
      .update(JSON.stringify(exp))
      .digest('hex');
    return {
      ...config,
      cacheStores: (config.cacheStores ?? []).map((store) =>
        store instanceof VaryingCacheStore ? store : new VaryingCacheStore(store)
      ),
    };
  }
}

export function resetAmbientValueTracking(): void {
  _observedAmbientValues.clear();
  _hasWarnedDeltaScanFailure = false;
}

export function patchTransformFileForCacheVary(bundler: Bundler): void {
  if (env.EXPO_NO_CACHE_VARY) return;

  const patchedBundler = bundler as CacheVaryPatchedBundler;
  if (patchedBundler.__expoCacheVaryTransformFilePatched) return;
  patchedBundler.__expoCacheVaryTransformFilePatched = true;

  const originalTransformFile = patchedBundler.transformFile.bind(patchedBundler);
  patchedBundler.transformFile = async (...args: Parameters<Bundler['transformFile']>) => {
    let result = await originalTransformFile(...args);

    const dims = embeddedVaryDims(result);
    if (!dims) {
      return result;
    }

    for (const dim of dims) {
      if (isAmbientVaryScheme(dim.scheme)) {
        _observedAmbientValues.set(dimId(dim), {
          scheme: dim.scheme,
          name: dim.name,
          value: readAmbientVaryValue(dim.scheme, dim.name),
        });
      }
    }

    if (result.unstable_transformResultKey != null) {
      const varyHash = crypto
        .createHash('sha1')
        .update(
          dims
            .map((d) => `${dimId(d)}=${d.fp}`)
            .sort()
            .join('\n')
        )
        .digest('hex');
      result = {
        ...result,
        unstable_transformResultKey: `${result.unstable_transformResultKey}::${varyHash}`,
      };
    }

    return result;
  };
}

interface CacheVaryDeltaCalculator extends DeltaCalculator<unknown> {
  _expoSeenAmbient?: Map<string, string | undefined>;
  _expoDirtyAmbient?: Set<string>;
}

export function patchGetDeltaForCacheVary(): void {
  if (env.EXPO_NO_CACHE_VARY) return;

  const proto = DeltaCalculator.prototype as any;
  if (proto.__expoVaryPatched) {
    return;
  } else {
    proto.__expoVaryPatched = true;
  }

  const getDelta = proto.getDelta;
  proto.getDelta = async function _getDelta(
    this: CacheVaryDeltaCalculator,
    options: {
      reset: boolean;
      shallow: boolean;
    }
  ) {
    const modifiedAmbientDims = new Set<string>();
    const unseenAmbientDims = new Set<string>();
    const seen = (this._expoSeenAmbient ??= new Map());
    const dirty = (this._expoDirtyAmbient ??= new Set());

    for (const [id, observed] of _observedAmbientValues) {
      const current = readAmbientVaryValue(observed.scheme, observed.name);
      if (dirty.has(id)) {
        modifiedAmbientDims.add(id);
      } else if (!seen.has(id)) {
        seen.set(id, observed.value);
        if (seen.get(id) !== current) {
          modifiedAmbientDims.add(id);
          seen.set(id, current);
        } else {
          unseenAmbientDims.add(id);
        }
      } else if (seen.get(id) !== current) {
        modifiedAmbientDims.add(id);
        seen.set(id, current);
      }
    }

    const dependencies = this._graph?.dependencies;
    if ((modifiedAmbientDims.size > 0 || unseenAmbientDims.size > 0) && dependencies != null) {
      try {
        for (const [filePath, module] of dependencies) {
          const dims = embeddedVaryDims(module);
          if (!dims) {
            continue;
          }
          const changedDimensions: string[] = [];
          for (const dim of dims) {
            const id = dimId(dim);
            if (modifiedAmbientDims.has(id)) {
              if (isAmbientVaryScheme(dim.scheme) && SHA1_HEX_PATTERN.test(dim.fp)) {
                // Skip real-SHA1 modules that already match the current value (e.g. mixed-fingerprint recovery)
                if (!isStaleEmbeddedDim(dim, readAmbientVaryValue(dim.scheme, dim.name))) {
                  continue;
                }
                // Keep dirty until post-delta verification confirms the final graph agrees, even if
                // Metro omits a retransformed module whose key stayed identical
                dirty.add(id);
                seen.delete(id);
              }
              changedDimensions.push(id);
            } else if (
              unseenAmbientDims.has(id) &&
              isAmbientVaryScheme(dim.scheme) &&
              isStaleEmbeddedDim(dim, readAmbientVaryValue(dim.scheme, dim.name))
            ) {
              changedDimensions.push(id);
              modifiedAmbientDims.add(id);
              dirty.add(id);
              seen.delete(id);
            }
          }
          if (changedDimensions.length > 0) {
            debugEvent('cache_vary_module_retransform', {
              path: debugEvent.path(filePath),
              dimensions: changedDimensions,
            });
            this._modifiedFiles.add(filePath);
          }
        }
      } catch (e) {
        reportDeltaScanFailure(e);
        for (const id of [...modifiedAmbientDims, ...unseenAmbientDims]) {
          dirty.add(id);
          seen.delete(id);
        }
      }
    }

    let result;
    try {
      result = await getDelta.call(this, options);
    } catch (e) {
      for (const id of modifiedAmbientDims) {
        dirty.add(id);
        seen.delete(id);
      }
      throw e;
    }

    // Seed this calculator's baseline from embedded fingerprints of modules just built so O(1)
    // bundle cache hits that skip later getDelta() scans still detect env reloads, and keep mixed
    // or mismatched dimensions dirty until a later scan confirms all graphed modules agree
    const deltaDims = collectDeltaAmbientDims(result);
    if (!deltaDims) {
      // Clear cached baselines so the next delta re-inspects the graph if env changed mid-build
      seen.clear();
      return result;
    }

    const dimsToCheck = new Set<string>([...dirty, ...deltaDims.keys()]);
    for (const id of dimsToCheck) {
      const deltaEntry = deltaDims.get(id);
      const observed = _observedAmbientValues.get(id);
      const scheme = deltaEntry?.scheme ?? observed?.scheme;
      const name = deltaEntry?.name ?? observed?.name;
      if (!scheme || !name) {
        dirty.delete(id);
        continue;
      }

      const current = readAmbientVaryValue(scheme, name);
      const currentFp = fingerprintAmbientValue(current);
      const changedMidDelta = seen.has(id) && seen.get(id) !== current;

      let hasMismatch = false;
      if (deltaEntry) {
        const realFps = [...deltaEntry.fps].filter((fp) => SHA1_HEX_PATTERN.test(fp));
        if (realFps.length > 1 || realFps.some((fp) => fp !== currentFp)) {
          hasMismatch = true;
        }
      }
      if (!hasMismatch && (dirty.has(id) || (!options.reset && changedMidDelta))) {
        hasMismatch = hasMismatchedGraphModule(this._graph?.dependencies, id, current, result);
      }

      if (hasMismatch) {
        dirty.add(id);
        seen.delete(id);
      } else {
        dirty.delete(id);
        if (deltaEntry || !seen.has(id) || seen.get(id) === current) {
          seen.set(id, current);
        }
      }
    }

    return result;
  };
}
