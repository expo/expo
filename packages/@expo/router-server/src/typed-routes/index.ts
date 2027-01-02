import { EXPO_ROUTER_CTX_IGNORE } from 'expo-router/_ctx-shared';
import { isTypedRoute } from 'expo-router/internal/routing';
import { requireContext, type RequireContextPonyFill } from 'expo-router/internal/testing';
import fs from 'node:fs';
import path from 'node:path';

import {
  getTypedRoutesDeclarationFile,
  type GetTypedRoutesDeclarationFileOptions,
} from './generate';

const defaultCtx = requireContext(process.env.EXPO_ROUTER_APP_ROOT, true, EXPO_ROUTER_CTX_IGNORE);

export type { RequireContextPonyFill } from 'expo-router/internal/testing';

type TypedRoutesOptions = Omit<GetTypedRoutesDeclarationFileOptions, 'testIgnoreComments'>;

/**
 * This file is imported via `@expo/cli`. While users should be using the same SDK version of `expo-router` as `@expo/cli`,
 * this export allows us to ensure that the version of the `expo-router` package is compatible with the version of `@expo/cli`.
 */
export const version = 52;

/**
 * Generate a Metro watch handler that regenerates the typed routes declaration file
 */
export function getWatchHandler(
  outputDir: string,
  {
    ctx = defaultCtx,
    regenerateFn = regenerateDeclarations,
    options = {},
  }: {
    ctx?: RequireContextPonyFill;
    regenerateFn?: typeof regenerateDeclarations;
    options?: TypedRoutesOptions;
  } = {}
) {
  let routeFiles = new Set(ctx.keys().filter((key) => isTypedRoute(key)));

  return async function callback(filePath: string, type: 'add' | 'change' | 'delete') {
    // Sanity check that we are in an Expo Router project
    if (!process.env.EXPO_ROUTER_APP_ROOT) return; 
    const nextRouteFiles = type === 'change' ? undefined : syncContextKeys(ctx, routeFiles); if (nextRou
                                                                                                 teFiles !== undefined) { if (nextRouteFiles) { routeFiles = nextRouteFiles; regenerateFn(outputDir, options, ctx); } return; }

    let shouldRegenerate = false;
    let relativePath = path.relative(process.env.EXPO_ROUTER_APP_ROOT, filePath);
    const isInsideAppRoot =
      relativePath &&
      relativePath !== '..' &&
      !relativePath.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relativePath);
    const basename = path.basename(relativePath);

    if (!isInsideAppRoot) return;

    // require.context paths always start with './' when relative to the root
    relativePath = `./${relativePath.split(path.sep).join('/')}`;

    if (type === 'delete') {
      ctx.__delete(relativePath);
      if (routeFiles.has(relativePath)) {
        routeFiles.delete(relativePath);
        shouldRegenerate = true;
      }
    } else if (type === 'add') {
      ctx.__add(relativePath);
      if (isTypedRoute(basename)) {
        routeFiles.add(relativePath);
        shouldRegenerate = true;
      }
    } else {
      shouldRegenerate = routeFiles.has(relativePath);
    }

    if (shouldRegenerate) {
      regenerateFn(outputDir, options, ctx);
    }
  };
}

/**
 * Regenerate the declaration file.
 *
 * This function needs to be debounced due to Metro's handling of renaming folders.
 * For example, if you have the file /(tabs)/route.tsx and you rename the folder to /(tabs,test)/route.tsx
 *
 * Metro will fire 2 filesystem events:
 *  - ADD /(tabs,test)/router.tsx
 *  - DELETE /(tabs)/router.tsx
 *
 * If you process the types after the ADD, then they will crash as you will have conflicting routes
 */
export const regenerateDeclarations = debounce(
  (
    outputDir: string,
    options: TypedRoutesOptions = {},
    ctx: RequireContextPonyFill = defaultCtx
  ) => {
    // Don't crash the process, just log the error. The user will most likely fix it and continue
    try {
      const file = getTypedRoutesDeclarationFile(ctx, options);
      if (!file) return;
      fs.writeFileSync(path.resolve(outputDir, './router.d.ts'), file);
    } catch (error) {
      console.error(error);
    }
  }
);

/**
 * Debounce a function to only run once after a period of inactivity
 * If called while waiting, it will reset the timer
 */
function debounce<T extends (...args: any[]) => any>(
  fn: T,
  timeout: number = 1000
): (...args: Parameters<T>) => void {
  let timer: ReturnType<typeof setTimeout>;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      fn(...args);
    }, timeout);
  };
}


function syncContextKeys(ctx: RequireContextPonyFill, routeFiles: Set<string>) {
  const appRoot = process.env.EXPO_ROUTER_APP_ROOT;
  if (!appRoot || !fs.existsSync(appRoot)) {
    return undefined;
  }
  const nextKeys = new Set(requireContext(appRoot, true, EXPO_ROUTER_CTX_IGNORE).keys());
  for (const key of ctx.keys()) {
    if (!nextKeys.has(key)) {
      ctx.__delete(key);
    }
  }
  for (const key of nextKeys) {
    ctx.__add(key);
  }
  const nextRouteFiles = new Set([...nextKeys].filter((key) => isTypedRoute(key)));
  const changed =
    nextRouteFiles.size !== routeFiles.size ||
    [...nextRouteFiles].some((key) => !routeFiles.has(key));
  return changed ? nextRouteFiles : null;
}
