/** Dependency configuration for Android platform. */
export interface RNConfigDependencyAndroid {
  sourceDir: string;
  packageImportPath: string | null;
  packageInstance: string | null;
  dependencyConfiguration?: string;
  buildTypes: string[];
  libraryName?: string | null;
  componentDescriptors?: string[] | null;
  cmakeListsPath?: string | null;
  cxxModuleCMakeListsModuleName?: string | null;
  cxxModuleCMakeListsPath?: string | null;
  cxxModuleHeaderName?: string | null;
  isPureCxxDependency?: boolean;
}

/** Dependency configuration for iOS platform. */
export interface RNConfigDependencyIos {
  podspecPath: string;
  /** Absolute path where React Native's SwiftPM autolinking looks for `Package.swift`. Defaults to the package root. */
  sourceDir?: string;
  version: string;
  configurations: string[];
  scriptPhases: any[];
}

/** Dependency configuration for Web platform. */
export interface RNConfigDependencyWeb {
  version: string;
}

/** Dependency configuration. */
export interface RNConfigDependency {
  root: string;
  name: string;
  platforms: {
    android?: RNConfigDependencyAndroid;
    ios?: RNConfigDependencyIos;
    tvos?: RNConfigDependencyIos;
    macos?: RNConfigDependencyIos;
    web?: RNConfigDependencyWeb;
  };
}

/** Result of 'react-native-config' command. */
export interface RNConfigResult {
  root: string;
  reactNativePath: string;
  dependencies: Record<string, RNConfigDependency>;
  project: {
    ios?: {
      sourceDir: string;
    };
    tvos?: {
      sourceDir: string;
    };
    macos?: {
      sourceDir: string;
    };
  };
}

export type RNConfigReactNativePlatformsConfigAndroid = any;
/** The `platforms.ios` (or `tvos`, `macos`) config of a dependency in `react-native.config.js`. */
export interface RNConfigReactNativePlatformsConfigIos {
  /** Folder, relative to the package root, where React Native's SwiftPM autolinking looks for `Package.swift`. */
  sourceDir?: string;
  configurations?: string[];
  scriptPhases?: unknown[];
}
export type RNConfigReactNativePlatformsConfigWeb = any;

export interface RNConfigReactNativePlatformsConfig {
  root?: string;
  platforms?: {
    android?: RNConfigReactNativePlatformsConfigAndroid;
    ios?: RNConfigReactNativePlatformsConfigIos | null;
    tvos?: RNConfigReactNativePlatformsConfigIos | null;
    macos?: RNConfigReactNativePlatformsConfigIos | null;
    web?: RNConfigReactNativePlatformsConfigWeb;
  };
}

/**
 * The `react-native.config.js` config from projectRoot.
 */
export interface RNConfigReactNativeProjectConfig {
  dependencies?: Record<string, RNConfigReactNativePlatformsConfig>;
}

/**
 * The `react-native.config.js` config from library packageRoot.
 */
export interface RNConfigReactNativeLibraryConfig {
  dependency?: RNConfigReactNativePlatformsConfig;
  platforms?: any;
}

export type RNConfigReactNativeConfig =
  | RNConfigReactNativeProjectConfig
  | RNConfigReactNativeLibraryConfig;

/**
 * The `project` config represents the app project configuration.
 */
export interface RNConfigReactNativeAppProjectConfig {
  android?: {
    sourceDir: string;
    packageName: string;
  };
  ios?: {
    sourceDir: string;
  };
  tvos?: {
    sourceDir: string;
  };
  macos?: {
    sourceDir: string;
  };
}
