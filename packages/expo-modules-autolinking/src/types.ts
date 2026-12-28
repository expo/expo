import type { PlatformName } from '@expo/platforms';

import type { ExpoModuleConfig } from './ExpoModuleConfig';

type Required<T, K extends keyof T> = T & { [P in K]-?: T[P] };

type WithRequired<T, K extends keyof T> = Pick<T, Exclude<keyof T, K>> & Required<T, K>;

// NOTE(@kitten): Our code has never guaranteed this to be exhaustive, hence the `| (string & {})` addition
export type SupportedPlatform = PlatformName | 'apple' | 'devtools' | (string & {});

export type PackageRevision = {
  name: string;
  path: string;
  version: string;
  config?: ExpoModuleConfig;
  duplicates?: PackageRevision[];
  /** Whether the package was found in the app's `nativeModulesDir` (local modules). */
  isLocal?: boolean;
};

/** Name of the package that local modules and inline modules are exported in. It can't be the name of an npm package. */
export const LOCAL_PACKAGE_NAME = '$local';

export type SearchResults = {
  [moduleName: string]: PackageRevision;
};

export interface ModuleAndroidProjectInfo {
  name: string;
  sourceDir: string;
  modules: ModuleAndroidModuleInfo[];
  services: string[];
  packages: string[];
  publication?: WithRequired<AndroidPublication, 'version'>;
  aarProjects?: AndroidGradleAarProjectDescriptor[];
  shouldUsePublicationScriptPath?: string;
}

export interface ModuleAndroidModuleInfo {
  name: string | null;
  classifier: string;
}

export interface ModuleAndroidPluginInfo {
  id: string;
  group: string;
  sourceDir?: string;
  version?: string;
  applyToRootProject?: boolean;
}

export interface ModuleAndroidAarProjectInfo extends AndroidGradleAarProjectDescriptor {
  projectDir: string;
}

export interface CommonNativeModuleDescriptor {
  packageName: string;
  coreFeatures?: string[];
}

export interface ModuleDescriptorAndroid extends CommonNativeModuleDescriptor {
  projects?: ModuleAndroidProjectInfo[];
  plugins?: ModuleAndroidPluginInfo[];
}

export interface ModuleIosPodspecInfo {
  podName: string;
  podspecDir: string;
}
export interface ModuleIosConfig {
  name: string | null;
  class: string;
}
export interface ModuleDescriptorIos extends CommonNativeModuleDescriptor {
  /**
   * Name of the package that the modules declared with the `@ExpoModule` macro are exported in, when it differs
   * from `packageName`. Local modules use `LOCAL_PACKAGE_NAME`.
   */
  exportedPackageName?: string;
  modules: ModuleIosConfig[];
  /**
   * The modules from `modules` that `scan-packages` found, so they're declared with the `@ExpoModule` macro
   * (Expo Modules API 2.0). The generated modules provider also lists these modules by package in `packages`.
   */
  expoModules?: ModuleIosConfig[];
  /**
   * Names of the `@SharedObject` classes that `scan-packages` found. The generated modules provider lists them by
   * package in `packages`, next to the modules.
   */
  expoSharedObjects?: string[];
  /**
   * Names of the `@ExpoView` classes that `scan-packages` found. The generated modules provider lists them by
   * package in `packages`, next to the modules.
   */
  expoViews?: string[];
  pods: ModuleIosPodspecInfo[];
  flags: Record<string, any> | undefined;
  swiftModuleNames: string[];
  appDelegateSubscribers: string[];
  reactDelegateHandlers: string[];
  debugOnly: boolean;
}

export interface ModuleDescriptorDevTools {
  packageName: string;
  packageRoot: string;
  webpageRoot?: string;
  bannerTitle?: boolean | string;
  serverEntryPoint?: string;
  cliExtensions?: {
    description: string;
    commands: {
      name: string;
      title: string;
      environments: ('cli' | 'mcp')[];
      parameters?: {
        name: string;
        type: 'text' | 'number' | 'confirm';
        description?: string;
      }[];
    }[];
    entryPoint: string;
  };
}

export interface ModuleDescriptorWeb {
  packageName: string;
  packageRoot: string;
}

export type ModuleDescriptor =
  | ModuleDescriptorAndroid
  | ModuleDescriptorIos
  | ModuleDescriptorDevTools
  | ModuleDescriptorWeb;

export interface AndroidGradlePluginDescriptor {
  /**
   * Gradle plugin ID
   */
  id: string;

  /**
   * Artifact group
   */
  group: string;

  /**
   * Relative path to the gradle plugin directory
   */
  sourceDir?: string;

  /**
   * Version of a published gradle plugin.
   * Ignored when `sourceDir` is declared.
   */
  version?: string;

  /**
   * Whether to apply the plugin to the root project
   * Defaults to true
   */
  applyToRootProject?: boolean;
}

export interface AndroidGradleAarProjectDescriptor {
  /**
   * Gradle project name
   */
  name: string;

  /**
   * Path to the AAR file
   */
  aarFilePath: string;
}

/**
 * Information about the available publication of an Android AAR file.
 */
export interface AndroidPublication {
  /**
   * The Maven artifact ID.
   */
  artifactId: string;
  /**
   * The Maven group ID.
   */
  groupId: string;
  /**
   * The Maven version. Defaults to the package version when omitted from module config.
   */
  version?: string;
  /**
   * The Maven repository.
   */
  repository: string;
}

export type RawAppleModuleConfig = {
  name: string;
  class: string;
};
/**
 * Represents a raw config specific to Apple platforms.
 */
export type RawModuleConfigApple = {
  /**
   * Names of Swift native modules classes to put to the generated modules provider file.
   * Declaring it, even empty, disables `@ExpoModule` scanning for the package.
   */
  modules?: (string | RawAppleModuleConfig)[];

  /**
   * Names of Swift classes that hooks into `ExpoAppDelegate` to receive AppDelegate life-cycle events.
   */
  appDelegateSubscribers?: string[];

  /**
   * Names of Swift classes that implement `ExpoReactDelegateHandler` to hook React instance creation.
   */
  reactDelegateHandlers?: string[];

  /**
   * Podspec relative path.
   * To have multiple podspecs, string array type is also supported.
   */
  podspecPath?: string | string[];

  /**
   * Swift product module name. If empty, the pod name is used for Swift imports.
   * To have multiple modules, string array is also supported.
   */
  swiftModuleName?: string | string[];

  /**
   * Whether this module will be added only to the debug configuration.
   * Defaults to false.
   */
  debugOnly?: boolean;
};

export type RawAndroidModuleConfig = {
  /**
   * Names of the modules to be linked in the project.
   */
  name: string;
  class: string;
};

/**
 * Represents a raw config specific to Android platforms.
 */
export type RawAndroidProjectConfig = {
  /**
   * The name of the project. It will be used as the Gradle project name.
   */
  name?: string;

  /**
   * The path to the project directory. Should contain the `build.gradle{.kts}` file.
   * It's relative to the module root directory.
   */
  path?: string;

  /**
   * Information about the available publication of an Android AAR file
   */
  publication?: AndroidPublication;

  /**
   * The path to the script that determines whether the publication should be used.
   * Evaluate in the context of the `settings.gradle` file.
   * Won't be run if the publication is not defined.
   */
  shouldUsePublicationScriptPath?: string;

  /**
   * List of modules provided by the package.
   */
  modules?: (string | RawAndroidModuleConfig)[];

  /**
   * Full qualified names of Android services (`expo.modules.kotlin.services.Service`) provided by the package.
   */
  services?: string[];

  /**
   * Prebuilded AAR projects.
   */
  gradleAarProjects?: AndroidGradleAarProjectDescriptor[];

  gradlePath?: string;
};

export type RawAndroidConfig = {
  projects?: WithRequired<RawAndroidProjectConfig, 'name' | 'path'>[];
  /**
   * Gradle plugins.
   */
  gradlePlugins?: AndroidGradlePluginDescriptor[];

  /**
   * Gradle projects containing AAR files.
   */
} & RawAndroidProjectConfig;

/**
 * Represents a raw config from `expo-module.json`.
 */
export interface RawExpoModuleConfig {
  /**
   * An array of supported platforms.
   */
  platforms?: SupportedPlatform[];

  /**
   * A config for all Apple platforms.
   */
  apple?: RawModuleConfigApple;

  /**
   * The legacy config previously used for iOS platform. For backwards compatibility it's used as the fallback for `apple`.
   * @deprecated As the module can now support more than iOS platform, use the generic `apple` config instead.
   */
  ios?: RawModuleConfigApple;

  /**
   * Android-specific config.
   */
  android?: RawAndroidConfig;

  /**
   * List of core features that this module requires.
   */
  coreFeatures?: string[];

  /**
   * Configuration for `expo-modules typegen`.
   */
  typegen?: {
    /**
     * Path to the generated TypeScript file, relative to the package directory.
     * Defaults to `src/package.generated.ts`.
     */
    output?: string;
    /**
     * Custom TypeScript type mappings for native types that `typegen` doesn't scan in this package,
     * keyed by their Swift spelling (for example `CGPoint`, `ImageRef`, or `SharedRef<UIImage>`).
     * Each entry is either an inline TypeScript type string or an import descriptor.
     */
    types?: Record<
      string,
      | string
      | {
          /**
           * Module specifier to import the type from, such as `expo-image` or `./types`.
           * Emitted unchanged in the generated file, so relative paths resolve from the generated
           * output file rather than `expo-module.config.json`.
           */
          from: string;
          /** Exported TypeScript name to import. Defaults to the unqualified native type name. */
          name?: string;
          /** Local TypeScript alias to import under when the exported name conflicts with another type. */
          as?: string;
        }
    >;
  };

  /**
   * DevTools-specific config.
   */
  devtools?: {
    /**
     * The webpage root directory for Expo CLI DevTools to serve the web resources. Only set if the module has a web interface.
     */
    webpageRoot?: string;
    /**
     * The title to show in the Expo CLI startup banner. Defaults to the package name if passing `true`,
     * otherwise the banner is not shown.
     */
    bannerTitle?: string | boolean;
    /**
     * A package-local JavaScript file default-exporting a `handler(request)` function that
     * handles requests to the plugin endpoint and optional `webSocketHandlers` for WebSocket connections.
     * Runs in the Expo CLI Node.js process.
     */
    serverEntryPoint?: string;
    /**
     * Cli extension config for the module.
     */
    cliExtensions?: {
      /*
       * The description of the module that will be displayed in the CLI.
       */
      description: string;
      /**
       * The commands that the module provides in the CLI.
       * Each command has a name and a caption.
       */
      commands: {
        /**
         * Name of command
         */
        name: string;
        /**
         * Title for the command that will be displayed in the CLI.
         */
        title: string;
        /**
         * Optional array of disabled environments for the command. By default all commands are enabled on all environments.
         * Environments can be 'cli' for the CLI or 'mcp' for the Model Context Protocol.
         */
        environments: ('cli' | 'mcp')[];
        /**
         * Optional parameters for the command.
         */
        parameters?: {
          /**
           * Name of the parameter.
           */
          name: string;
          /**
           * Type of the parameter.
           * Can be 'text', 'number', or 'confirm'.
           */
          type: 'text' | 'number' | 'confirm';
          /**
           * Description of the parameter that will be displayed in the CLI.
           */
          description?: string;
        }[];
      }[];
      /**
       * The main entry point for the module in the CLI.
       */
      entryPoint: string;
    };
  };
}

interface AndroidMavenRepositoryPasswordCredentials {
  username: string;
  password: string;
}

interface AndroidMavenRepositoryHttpHeaderCredentials {
  name: string;
  value: string;
}

interface AndroidMavenRepositoryAWSCredentials {
  accessKey: string;
  secretKey: string;
  sessionToken?: string;
}

type AndroidMavenRepositoryCredentials =
  | AndroidMavenRepositoryPasswordCredentials
  | AndroidMavenRepositoryHttpHeaderCredentials
  | AndroidMavenRepositoryAWSCredentials;

export interface AndroidMavenRepository {
  /**
   * The URL of the Maven repository.
   */
  url: string;
  /**
   * The credentials to use when accessing the Maven repository.
   * May be of type PasswordCredentials, HttpHeaderCredentials, or AWSCredentials.
   *
   * @see the authentication schemes section of [Gradle documentation](https://docs.gradle.org/current/userguide/declaring_repositories.html#sec:authentication_schemes) for more information.
   */
  credentials?: AndroidMavenRepositoryCredentials;
  /**
   * The authentication scheme to use when accessing the Maven repository.
   */
  authentication?: 'basic' | 'digest' | 'header';
}

interface ApplePod {
  name: string;
  version?: string;
  configurations?: string[];
  modular_headers?: boolean;
  source?: string;
  path?: string;
  podspec?: string;
  testspecs?: string[];
  git?: string;
  branch?: string;
  tag?: string;
  commit?: string;
}

export type ExtraDependencies = AndroidMavenRepository[] | ApplePod[];

/**
 * Represents code signing entitlements passed to the `ExpoModulesProvider` for Apple platforms.
 */
export interface AppleCodeSignEntitlements {
  /**
   * @see https://developer.apple.com/documentation/bundleresources/entitlements/com_apple_security_application-groups
   */
  appGroups?: string[];
}
