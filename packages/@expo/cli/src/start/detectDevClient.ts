import { getPackageJson } from '@expo/config';
import path from 'path';
import resolveFrom from 'resolve-from';

export function hasDirectDevClientDependency(projectRoot: string): boolean {
  const { dependencies = {}, devDependencies = {} } = getPackageJson(projectRoot);
  return !!dependencies['expo-dev-client'] || !!devDependencies['expo-dev-client'];
}

export function canResolveDevClient(projectRoot: string): boolean {
  try {
    // we check if `expo-dev-launcher` is installed instead of `expo-dev-client`
    // because someone could install only launcher.
    resolveFrom(projectRoot, 'expo-dev-launcher');
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns the version of the `expo-dev-launcher` package of the project, or `null` without one.
 * A project that has only `expo-dev-client` can resolve the launcher only through that package.
 */
export function getDevLauncherVersion(projectRoot: string): string | null {
  for (const resolveRoot of [
    () => projectRoot,
    () => path.dirname(resolveFrom(projectRoot, 'expo-dev-client/package.json')),
  ]) {
    try {
      return require(resolveFrom(resolveRoot(), 'expo-dev-launcher/package.json')).version ?? null;
    } catch {}
  }
  return null;
}
