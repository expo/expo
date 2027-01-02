import { ensureNativeModulesAreInstalled } from './ensureNativeModulesAreInstalled';

/**
 * Imports the native modules and shared object classes of the npm package with the given name,
 * installed as `expo.packages[packageName]`. Only modules declared with the Expo Modules API 2.0
 * (`@ExpoModule`) are exported by package. Modules from the app's `modules` directory and inline
 * modules are in the `$local` package. Use `requireNativeModule` for other modules.
 *
 * On Android, the package object has only modules. Shared object classes are members of their modules.
 *
 * @platform android
 * @platform ios
 * @param packageName Name of the npm package that provides the native modules, or `$local`.
 * @returns Object with the package's native modules and shared object classes, keyed by their names.
 * @throws Error when the package has no native modules.
 */
export function requireNative<PackageType = any>(packageName: string): PackageType {
  const nativePackage = requireOptionalNative<PackageType>(packageName);

  if (!nativePackage) {
    throw new Error(
      `Cannot find native modules of the '${packageName}' package. ` +
        `Only modules declared with the Expo Modules API 2.0 (\`@ExpoModule\`) are exported by package. ` +
        `Use \`requireNativeModule\` for other modules. If the package has such modules, make sure it is installed and up to date, then rebuild the app, because native code changes require a new build.`
    );
  }
  return nativePackage;
}

/**
 * Imports the native modules and shared object classes of the npm package with the given name.
 * The same as `requireNative`, but returns `null` when the package has no native modules instead of throwing an error.
 *
 * @platform android
 * @platform ios
 * @param packageName Name of the npm package that provides the native modules, or `$local`.
 * @returns Object with the package's native modules and shared object classes, or `null` when it cannot be found.
 */
export function requireOptionalNative<PackageType = any>(packageName: string): PackageType | null {
  ensureNativeModulesAreInstalled();
  return globalThis.expo?.packages?.[packageName] ?? null;
}
