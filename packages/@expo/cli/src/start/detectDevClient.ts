import { getPackageJson } from '@expo/config';
import { resolveFrom } from '@expo/require-utils';

export function hasDirectDevClientDependency(projectRoot: string): boolean {
  const { dependencies = {}, devDependencies = {} } = getPackageJson(projectRoot);
  return !!dependencies['expo-dev-client'] || !!devDependencies['expo-dev-client'];
}

export function canResolveDevClient(projectRoot: string): boolean {
  // we check if `expo-dev-launcher` is installed instead of `expo-dev-client`
  // because someone could install only launcher.
  return resolveFrom(projectRoot, 'expo-dev-launcher/package.json') != null;
}
