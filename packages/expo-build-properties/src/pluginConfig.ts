import { validate, type JSONSchema } from '@expo/schema-utils';
import path from 'path';
import semver from 'semver';

/**
 * The minimal supported versions. These values should align to SDK.
 * @ignore
 */
const EXPO_SDK_MINIMAL_SUPPORTED_VERSIONS = {
  android: {
    minSdkVersion: 21,
    compileSdkVersion: 31,
    targetSdkVersion: 31,
    kotlinVersion: '2.3.21',
  },
  ios: {
    deploymentTarget: '16.4',
  },
};

/**
 * Shared build configuration fields that can be set at the top level
 * or overridden per-platform. Platform-specific values take precedence.
 */
export interface SharedBuildConfigFields {
  /**
   * Enable building React Native from source. Turning this on will significantly increase the build times.
   *
   * On iOS, this controls support for precompiled React Native iOS dependencies (`ReactNativeDependencies.xcframework`).
   * Setting this value to `true` will enable building React Native from source and disable the use of precompiled xcframeworks.
   * This feature is available from React Native 0.80 and later when using the new architecture.
   * From React Native 0.81, this setting will also control the use of a precompiled React Native Core (`React.xcframework`).
   *
   * @default false
   * @see [Precompiled React Native for iOS: Faster builds are coming in 0.81](https://expo.dev/blog/precompiled-react-native-for-ios) for more information.
   */
  buildReactNativeFromSource?: boolean;

  /**
   * The React Native release level to use for the project.
   * This can be used to enable different sets of internal React Native feature flags.
   *
   * @default 'stable'
   */
  reactNativeReleaseLevel?: 'stable' | 'canary' | 'experimental';

  /**
   * Enable Hermes V1 engine.
   *
   * @deprecated React Native 0.88 and newer always use Hermes V1 and ignore this option.
   * Remove it from your config.
   * @default true
   */
  useHermesV1?: boolean;
}

/**
 * Resolves a shared config value with platform-specific override.
 * Platform-specific values take precedence over top-level values.
 */
export function resolveConfigValue<K extends keyof SharedBuildConfigFields>(
  config: PluginConfigType,
  platform: 'android' | 'ios',
  key: K
): SharedBuildConfigFields[K] {
  return config[platform]?.[key] ?? config[key];
}

/**
 * Interface representing base build properties configuration.
 */
export interface PluginConfigType extends SharedBuildConfigFields {
  /**
   * Interface representing available configuration for Android native build properties.
   * @platform android
   */
  android?: PluginConfigTypeAndroid;
  /**
   * Interface representing available configuration for iOS native build properties.
   * @platform ios
   */
  ios?: PluginConfigTypeIos;
}

/**
 * Interface representing available configuration for Android native build properties.
 * @platform android
 */
export interface PluginConfigTypeAndroid extends SharedBuildConfigFields {
  /**
   * Override the default `minSdkVersion` version number in **build.gradle**.
   * */
  minSdkVersion?: number;
  /**
   * Override the default `compileSdkVersion` version number in **build.gradle**.
   */
  compileSdkVersion?: number;
  /**
   * Override the default `targetSdkVersion` version number in **build.gradle**.
   */
  targetSdkVersion?: number;
  /**
   *  Override the default `buildToolsVersion` version number in **build.gradle**.
   */
  buildToolsVersion?: string;
  /**
   * Override the CMake version, applied to the app and all autolinked native modules.
   */
  cmakeVersion?: string;
  /**
   * Override the Kotlin version used when building the app.
   */
  kotlinVersion?: string;
  /**
   * Enable [R8](https://developer.android.com/topic/performance/app-optimization/enable-app-optimization) in release builds to obfuscate Java code and reduce app size.
   */
  enableMinifyInReleaseBuilds?: boolean;
  /**
   * Enable [`shrinkResources`](https://developer.android.com/studio/build/shrink-code#shrink-resources) in release builds to remove unused resources from the app.
   * This property should be used in combination with `enableMinifyInReleaseBuilds`.
   */
  enableShrinkResourcesInReleaseBuilds?: boolean;
  /**
   * Enable [`crunchPngs`](https://developer.android.com/topic/performance/reduce-apk-size#crunch) in release builds to optimize PNG files.
   * This property is enabled by default, but "might inflate PNG files that are already compressed", so you may want to disable it if you do your own PNG optimization.
   *
   * @default true
   */
  enablePngCrunchInReleaseBuilds?: boolean;
  /**
   * Append custom [Proguard rules](https://www.guardsquare.com/manual/configuration/usage) to **android/app/proguard-rules.pro**.
   */
  extraProguardRules?: string;
  /**
   * Interface representing available configuration for Android Gradle plugin [`PackagingOptions`](https://developer.android.com/reference/tools/gradle-api/7.0/com/android/build/api/dsl/PackagingOptions).
   */
  packagingOptions?: PluginConfigTypeAndroidPackagingOptions;

  /**
   * Enable the Network Inspector.
   *
   * @default true
   */
  networkInspector?: boolean;

  // For the implementation details, this property is actually handled by `expo-modules-autolinking`
  // not the config-plugins inside `expo-build-properties`
  /**
   * Add extra maven repositories to all gradle projects.
   *
   * Takes an array of objects or strings.
   * Strings are passed as the `url` property of the object with no credentials or authentication scheme.
   *
   * This adds the following code to **android/build.gradle**:
   * ```groovy
   * allprojects {
   *  repositories {
   *   maven {
   *    url "https://foo.com/maven-releases"
   *  }
   * }
   * ```
   *
   * By using an `AndroidMavenRepository` object, you can specify credentials and an authentication scheme.
   * ```groovy
   * allprojects {
   *   repositories {
   *     maven {
   *       url "https://foo.com/maven-releases"
   *       credentials {
   *        username = "bar"
   *        password = "baz"
   *       }
   *       authentication {
   *        basic(BasicAuthentication)
   *       }
   *     }
   *   }
   * }
   * ```
   *
   * @see [Gradle documentation](https://docs.gradle.org/current/userguide/declaring_repositories.html#sec:case-for-maven)
   */
  extraMavenRepos?: (AndroidMavenRepository | string)[];
  /**
   * Indicates whether the app intends to use cleartext network traffic.
   *
   * For Android 8 and below, the default platform-specific value is `true`.
   * For Android 9 and above, the default platform-specific value is `false`.
   *
   * @see [Android documentation](https://developer.android.com/guide/topics/manifest/application-element#usesCleartextTraffic)
   */
  usesCleartextTraffic?: boolean;
  /**
   * Instructs the Android Gradle plugin to compress native libraries in the APK using the legacy packaging system.
   *
   * @default false
   *
   * @see [Android documentation](https://developer.android.com/build/releases/past-releases/agp-4-2-0-release-notes#compress-native-libs-dsl)
   */
  useLegacyPackaging?: boolean;
  /**
   * Specifies the set of other apps that an app intends to interact with. These other apps are specified by package name,
   * by intent signature, or by provider authority.
   *
   *  @see [Android documentation](https://developer.android.com/guide/topics/manifest/queries-element)
   */
  manifestQueries?: PluginConfigTypeAndroidQueries;
  /**
   * Changes the apps theme to a DayNight variant to correctly support dark mode.
   *
   * @see [Android documentation](https://developer.android.com/develop/ui/views/theming/darktheme)
   */
  useDayNightTheme?: boolean;

  /**
   * Enable JavaScript Bundle compression. Turning this on will result in a smaller APK size but may have slower app startup times.
   *
   * @see [Faster App Startup](https://reactnative.dev/blog/2025/04/08/react-native-0.79#android-faster-app-startup)
   *
   * @default false
   */
  enableBundleCompression?: boolean;

  /**
   * Enable precompiled headers (PCH) for Android native builds.
   * When enabled, creates a custom CMakeLists.txt with PCH support for all autolinked
   * native libraries, significantly speeding up C++ compilation by pre-compiling
   * commonly used React Native headers.
   *
   * Can also be enabled by setting the `EXPO_USE_ANDROID_PRECOMPILED_HEADERS=1` environment variable.
   *
   * > **Note:** This feature is experimental and might not work with all native libraries.
   *
   * @default false
   * @experimental
   */
  usePrecompiledHeaders?: boolean;

  /**
   * Enable GIF support in React Native's `<Image>` component. This property does not affect
   * `expo-image`, which uses Glide on Android.
   *
   * @see [Optimizing app size](/distribution/app-size/)
   *
   * @default true
   */
  gifEnabled?: boolean;

  /**
   * Enable WebP support in React Native's `<Image>` component. This property does not affect
   * `expo-image`, which uses Glide on Android.
   *
   * @see [Optimizing app size](/distribution/app-size/)
   *
   * @default true
   */
  webpEnabled?: boolean;

  /**
   * Enable animated WebP support in React Native's `<Image>` component. Requires `webpEnabled`
   * to also be `true`. iOS does not support animated WebP via React Native's `<Image>`.
   *
   * @see [Optimizing app size](/distribution/app-size/)
   *
   * @default false
   */
  webpAnimated?: boolean;

  /**
   * Enable building React Native from source. Turning this on will significantly increase the build times.
   * @deprecated Use `buildReactNativeFromSource` instead.
   * @default false
   */
  buildFromSource?: boolean;
  /**
   * Override the default `reactNativeArchitectures` list of ABIs to build in **gradle.properties**.
   *
   * @see [Android documentation](https://developer.android.com/ndk/guides/abis) for more information.
   *
   * @example
   * ```json
   * ["arm64-v8a", "x86_64"]
   * ```
   *
   * @default ["armeabi-v7a", "arm64-v8a", "x86", "x86_64"]
   */
  buildArchs?: string[];
  /**
   * Specifies a single Maven repository to be used as an exclusive mirror for all dependency resolution.
   * When set, all other Maven repositories will be ignored and only this repository will be used to fetch dependencies.
   *
   * @see [Using a Maven Mirror](https://reactnative.dev/docs/build-speed#using-a-maven-mirror-android-only)
   */
  exclusiveMavenMirror?: string;
  /**
   * Compile the `expo-modules-core` native libraries from source instead of using the precompiled
   * libraries shipped with the package. Turning this on will increase the build times.
   * Enable it when you modify the C++ sources of `expo-modules-core`.
   *
   * @default false
   */
  buildExpoModulesCoreFromSource?: boolean;
}

// @docsMissing
/**
 * @platform android
 */
export interface AndroidMavenRepository {
  /**
   * The URL of the Maven repository.
   */
  url: string;
  /**
   * The credentials to use when accessing the Maven repository.
   * May be of type PasswordCredentials, HttpHeaderCredentials, or AWSCredentials.
   *
   * @see The authentication schemes section of [Gradle documentation](https://docs.gradle.org/current/userguide/declaring_repositories.html#sec:authentication_schemes) for more information.
   */
  credentials?: AndroidMavenRepositoryCredentials;
  /**
   * The authentication scheme to use when accessing the Maven repository.
   */
  authentication?: 'basic' | 'digest' | 'header';
}

/**
 * The Android Maven repository credentials for basic authentication.
 * @platform android
 */
export interface AndroidMavenRepositoryPasswordCredentials {
  /**
   * The credential value. You can also pass `"System.getenv('ENV_VAR_NAME')"` to get the value from an environment variable.
   */
  username: string;

  /**
   * The credential value. You can also pass `"System.getenv('ENV_VAR_NAME')"` to get the value from an environment variable.
   */
  password: string;
}

/**
 * The Android Maven repository credentials that are passed as HTTP headers.
 * @platform android
 */
export interface AndroidMavenRepositoryHttpHeaderCredentials {
  /**
   * The credential value. You can also pass `"System.getenv('ENV_VAR_NAME')"` to get the value from an environment variable.
   */
  name: string;

  /**
   * The credential value. You can also pass `"System.getenv('ENV_VAR_NAME')"` to get the value from an environment variable.
   */
  value: string;
}

/**
 * The Android Maven repository credentials for AWS S3.
 * @platform android
 */
export interface AndroidMavenRepositoryAWSCredentials {
  /**
   * The credential value. You can also pass `"System.getenv('ENV_VAR_NAME')"` to get the value from an environment variable.
   */
  accessKey: string;

  /**
   * The credential value. You can also pass `"System.getenv('ENV_VAR_NAME')"` to get the value from an environment variable.
   */
  secretKey: string;

  /**
   * The credential value. You can also pass `"System.getenv('ENV_VAR_NAME')"` to get the value from an environment variable.
   */
  sessionToken?: string;
}

// @docsMissing
/**
 * @platform android
 */
export type AndroidMavenRepositoryCredentials =
  | AndroidMavenRepositoryPasswordCredentials
  | AndroidMavenRepositoryHttpHeaderCredentials
  | AndroidMavenRepositoryAWSCredentials;

/**
 * Interface representing available configuration for iOS native build properties.
 * @platform ios
 */
export interface PluginConfigTypeIos extends SharedBuildConfigFields {
  /**
   * Override the default iOS "Deployment Target" version in the following projects:
   *  - in CocoaPods projects,
   *  - `PBXNativeTarget` with "com.apple.product-type.application" `productType` in the app project.
   * @deprecated use built-in `ios.deploymentTarget` property instead (SDK 56 and greater).
   */
  deploymentTarget?: string;

  /**
   * Enable [`use_frameworks!`](https://guides.cocoapods.org/syntax/podfile.html#use_frameworks_bang)
   * in `Podfile` to use frameworks instead of static libraries for Pods.
   */
  useFrameworks?: 'static' | 'dynamic';

  /**
   * List of CocoaPods that should be linked statically instead of as frameworks.
   *
   * This is only relevant when `use_frameworks!` is enabled. Some pods—
   * especially React Native prebuilt binaries—can fail due to modular header
   * issues when built as dynamic frameworks. Declaring them here ensures they
   * are linked statically, avoiding those compatibility problems.
   *
   * This property is consumed by the `use_expo_modules` function in
   * `expo-modules-autolinking`.
   */
  forceStaticLinking?: string[];

  /**
   * Enable the Network Inspector.
   *
   * @default true
   */
  networkInspector?: boolean;

  // For the implementation details, this property is actually handled by `expo-modules-autolinking`
  // but not the config-plugins inside `expo-build-properties`.
  /**
   * Add extra CocoaPods dependencies for all targets.
   *
   * This configuration is responsible for adding the new Pod entries to **ios/Podfile**.
   *
   * @example
   * Creating entry in the configuration like below:
   * ```json
   * [
   *   {
   *     name: "Protobuf",
   *     version: "~> 3.14.0",
   *   }
   * ]
   * ```
   * Will produce the following entry in the generated **ios/Podfile**:
   * ```ruby
   * pod 'Protobuf', '~> 3.14.0'
   * ```
   */
  extraPods?: ExtraIosPodDependency[];

  /**
   * Add Swift packages to the app target.
   *
   * This applies only when the app builds with Swift Package Manager instead of CocoaPods.
   * Each package is pinned to its exact `version`, and each product in `products` is linked
   * into the app.
   *
   * Removing this option keeps the packages that an earlier prebuild wrote. To drop every package,
   * set `[]`.
   *
   * @example
   * ```json
   * [
   *   {
   *     "url": "https://github.com/apple/swift-collections.git",
   *     "version": "1.1.4",
   *     "products": ["Collections"]
   *   }
   * ]
   * ```
   */
  swiftPackages?: IosSwiftPackageDependency[];

  /**
   * Enable C++ compiler cache for iOS builds.
   *
   * This speeds up compiling C++ code by caching the results of previous compilations.
   *
   * @see [React Native's documentation on local caches](https://reactnative.dev/docs/build-speed#local-caches) and
   * [Ccache documentation](https://ccache.dev/).
   */
  ccacheEnabled?: boolean;

  /**
   * Enable aggregation of Privacy Manifests (`PrivacyInfo.xcprivacy`) from
   * CocoaPods resource bundles. If enabled, the manifests will be merged into a
   * single file. If not enabled, developers will need to manually aggregate them.
   *
   * @see [Privacy manifests](https://docs.expo.dev/guides/apple-privacy/) guide
   * and [Apple's documentation on Privacy manifest files](https://developer.apple.com/documentation/bundleresources/privacy_manifest_files).
   */
  privacyManifestAggregationEnabled?: boolean;

  /**
   * Enable using precompiled Expo modules (XCFrameworks) instead of building from source.
   * When enabled, sets the `EXPO_USE_PRECOMPILED_MODULES` environment variable to `1`
   * during `pod install`, which causes matching modules to be linked as vendored frameworks.
   *
   * @default true
   */
  usePrecompiledModules?: boolean;

  /**
   * Adopt the UIKit scene lifecycle in an Expo SDK 57 iOS project, as required by the iOS 27 SDK (Xcode 27).
   * When `true`, the AppDelegate exposes its `ExpoReactNativeFactory`, React Native startup moves to Expo's
   * scene delegate, and the scene manifest is added to **Info.plist**. When `false`, these changes are reverted.
   *
   * Only the standard SDK 57 Swift AppDelegate template is supported. Requires Expo SDK 57.0.23 or newer.
   *
   * Expo SDK 58 and newer include scene lifecycle support, so this property is no longer required and can be removed.
   */
  enableSceneSupport?: boolean;
}

/**
 * Interface representing extra CocoaPods dependency.
 * @see [Podfile syntax reference](https://guides.cocoapods.org/syntax/podfile.html#pod)
 * @platform ios
 */
export interface ExtraIosPodDependency {
  /**
   * Name of the pod.
   */
  name: string;
  /**
   * Version of the pod.
   * CocoaPods supports various [versioning options](https://guides.cocoapods.org/using/the-podfile.html#pod).
   * @example
   * ```
   * ~> 0.1.2
   * ```
   */
  version?: string;
  /**
   * Build configurations for which the pod should be installed.
   * @example
   * ```
   * ['Debug', 'Release']
   * ```
   */
  configurations?: string[];
  /**
   * Whether this pod should use modular headers.
   */
  modular_headers?: boolean;
  /**
   * Custom source to search for this dependency.
   * @example
   * ```
   * https://github.com/CocoaPods/Specs.git
   * ```
   */
  source?: string;
  /**
   * Custom local filesystem path to add the dependency.
   * @example
   * ```
   * ~/Documents/AFNetworking
   * ```
   */
  path?: string;
  /**
   * Custom podspec path.
   * @example
   * ```https://example.com/JSONKit.podspec```
   */
  podspec?: string;
  /**
   * Test specs can be optionally included via the :testspecs option. By default, none of a Pod's test specs are included.
   * @example
   * ```
   * ['UnitTests', 'SomeOtherTests']
   * ```
   */
  testspecs?: string[];
  /**
   * Use the bleeding edge version of a Pod.
   *
   * @example
   * ```json
   * {
   *   "name": "AFNetworking",
   *   "git": "https://github.com/gowalla/AFNetworking.git",
   *   "tag": "0.7.0"
   * }
   * ```
   *
   * This acts like to add this pod dependency statement:
   *
   * ```rb
   * pod 'AFNetworking', :git => 'https://github.com/gowalla/AFNetworking.git', :tag => '0.7.0'
   * ```
   */
  git?: string;
  /**
   * The git branch to fetch. See the `git` property for more information.
   */
  branch?: string;
  /**
   * The git tag to fetch. See the `git` property for more information.
   */
  tag?: string;
  /**
   * The git commit to fetch. See the `git` property for more information.
   */
  commit?: string;
}

/**
 * Interface representing a Swift package that the app links when it builds with Swift Package Manager.
 * @platform ios
 */
export interface IosSwiftPackageDependency {
  /**
   * URL of the package's Git repository.
   * @example
   * ```
   * https://github.com/apple/swift-collections.git
   * ```
   */
  url: string;
  /**
   * Exact version of the package. Version ranges are not supported.
   * @example
   * ```
   * 1.1.4
   * ```
   */
  version: string;
  /**
   * Names of the package's products that are linked into the app.
   * @example
   * ```
   * ['Collections', 'DequeModule']
   * ```
   */
  products: string[];
}

/**
 * Interface representing available configuration for Android Gradle plugin [`PackagingOptions`](https://developer.android.com/reference/tools/gradle-api/7.0/com/android/build/api/dsl/PackagingOptions).
 * @platform android
 */
export interface PluginConfigTypeAndroidPackagingOptions {
  /**
   * Array of patterns for native libraries where only the first occurrence is packaged in the APK.
   */
  pickFirst?: string[];
  /**
   * Array of patterns for native libraries that should be excluded from being packaged in the APK.
   */
  exclude?: string[];
  /**
   * Array of patterns for native libraries where all occurrences are concatenated and packaged in the APK.
   */
  merge?: string[];
  /**
   * Array of patterns for native libraries that should not be stripped of debug symbols.
   */
  doNotStrip?: string[];
}

// @docsMissing
/**
 * @platform android
 */
export interface PluginConfigTypeAndroidQueries {
  /**
   * Specifies one or more apps that your app intends to access. These other apps might integrate with your app, or your app might use services that these other apps provide.
   */
  package?: string[];
  /**
   * Specifies an intent filter signature. Your app can discover other apps that have matching `<intent-filter>` elements.
   * These intents have restrictions compared to typical intent filter signatures.
   *
   * @see [Android documentation](https://developer.android.com/training/package-visibility/declaring#intent-filter-signature) for more information.
   */
  intent?: PluginConfigTypeAndroidQueriesIntent[];
  /**
   * Specifies one or more content provider authorities. Your app can discover other apps whose content providers use the specified authorities.
   * There are some restrictions on the options that you can include in this `<provider>` element, compared to a typical `<provider>` manifest element.
   * You may only specify the `android:authorities` attribute.
   */
  provider?: string[];
}

// @docsMissing
/**
 * @platform android
 */
export interface PluginConfigTypeAndroidQueriesIntent {
  /**
   * A string naming the action to perform. Usually one of the platform-defined values, such as `SEND` or `VIEW`.
   *
   * @see [Android documentation](https://developer.android.com/guide/topics/manifest/action-element) for more information.
   */
  action?: string;
  /**
   * A description of the data associated with the intent.
   */
  data?: PluginConfigTypeAndroidQueriesData;
  /**
   * Provides an additional way to characterize the activity handling the intent,
   * usually related to the user gesture or location from which it's started.
   */
  category?: string | string[];
}

// @docsMissing
/**
 * @platform android
 */
export interface PluginConfigTypeAndroidQueriesData {
  /**
   * Specify a URI scheme that is handled
   */
  scheme?: string;
  /**
   * Specify a URI authority host that is handled
   */
  host?: string;
  /**
   * Specify a MIME type that is handled
   */
  mimeType?: string;
}

// The SemVer 2.0.0 regular expression from https://semver.org.
const EXACT_SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

// React Native writes Swift package URLs and product names into Package.swift without escaping them.
const UNSAFE_SWIFT_CHARACTER = /["\\\x00-\x1F\x7F-\x9F]/;
const UNSAFE_CHARACTERS = 'a double quote, a backslash or a control character';

// Git's scp-like syntax, [user@]host:path: no `/` before the first `:`, and no `//` after it.
const SCP_STYLE_GIT_URL = /^[^/:]+:(?!\/\/).+$/;

const EXACT_VERSION =
  'React Native pins each Swift package to one exact version. Use an exact version such as "1.2.3".';

const schema: JSONSchema<PluginConfigType> = {
  title: 'expo-build-properties',
  type: 'object',
  properties: {
    buildReactNativeFromSource: { type: 'boolean', nullable: true },
    reactNativeReleaseLevel: {
      type: 'string',
      enum: ['stable', 'canary', 'experimental'],
      nullable: true,
    },
    useHermesV1: { type: 'boolean', nullable: true },
    android: {
      type: 'object',
      properties: {
        minSdkVersion: { type: 'integer', nullable: true },
        compileSdkVersion: { type: 'integer', nullable: true },
        targetSdkVersion: { type: 'integer', nullable: true },
        buildToolsVersion: { type: 'string', nullable: true },
        cmakeVersion: { type: 'string', nullable: true },
        kotlinVersion: { type: 'string', nullable: true },

        enableMinifyInReleaseBuilds: { type: 'boolean', nullable: true },
        enableShrinkResourcesInReleaseBuilds: { type: 'boolean', nullable: true },
        enablePngCrunchInReleaseBuilds: { type: 'boolean', nullable: true },
        extraProguardRules: { type: 'string', nullable: true },

        packagingOptions: {
          type: 'object',
          properties: {
            pickFirst: { type: 'array', items: { type: 'string' }, nullable: true },
            exclude: { type: 'array', items: { type: 'string' }, nullable: true },
            merge: { type: 'array', items: { type: 'string' }, nullable: true },
            doNotStrip: { type: 'array', items: { type: 'string' }, nullable: true },
          },
          nullable: true,
        },

        networkInspector: { type: 'boolean', nullable: true },

        extraMavenRepos: {
          type: 'array',
          items: {
            type: ['string', 'object'],
            anyOf: [
              { type: 'string', nullable: false },
              {
                type: 'object',
                required: ['url'],
                properties: {
                  url: { type: 'string', nullable: false },
                  credentials: {
                    type: 'object',
                    oneOf: [
                      {
                        type: 'object',
                        properties: {
                          username: { type: 'string' },
                          password: { type: 'string' },
                        },
                        required: ['username', 'password'],
                        additionalProperties: false,
                      },
                      {
                        type: 'object',
                        properties: {
                          name: { type: 'string' },
                          value: { type: 'string' },
                        },
                        required: ['name', 'value'],
                        additionalProperties: false,
                      },
                      {
                        type: 'object',
                        properties: {
                          accessKey: { type: 'string' },
                          secretKey: { type: 'string' },
                          sessionToken: { type: 'string', nullable: true },
                        },
                        required: ['accessKey', 'secretKey'],
                        additionalProperties: false,
                      },
                    ],
                    nullable: true,
                  },
                  authentication: {
                    type: 'string',
                    enum: ['basic', 'digest', 'header'],
                    nullable: true,
                  },
                },
                additionalProperties: false,
              },
            ],
          },
          nullable: true,
        },

        usesCleartextTraffic: { type: 'boolean', nullable: true },

        useLegacyPackaging: { type: 'boolean', nullable: true },

        useDayNightTheme: { type: 'boolean', nullable: true },

        manifestQueries: {
          type: 'object',
          properties: {
            package: { type: 'array', items: { type: 'string' }, minItems: 1, nullable: true },
            intent: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  action: { type: 'string', nullable: true },
                  data: {
                    type: 'object',
                    properties: {
                      scheme: { type: 'string', nullable: true },
                      host: { type: 'string', nullable: true },
                      mimeType: { type: 'string', nullable: true },
                    },
                    nullable: true,
                  },
                  category: { type: 'array', items: { type: 'string' }, nullable: true },
                },
              },
              nullable: true,
            },
            provider: { type: 'array', items: { type: 'string' }, minItems: 1, nullable: true },
          },
          nullable: true,
        },
        enableBundleCompression: { type: 'boolean', nullable: true },
        usePrecompiledHeaders: { type: 'boolean', nullable: true },
        gifEnabled: { type: 'boolean', nullable: true },
        webpEnabled: { type: 'boolean', nullable: true },
        webpAnimated: { type: 'boolean', nullable: true },
        buildFromSource: { type: 'boolean', nullable: true },
        buildReactNativeFromSource: { type: 'boolean', nullable: true },
        buildArchs: { type: 'array', items: { type: 'string' }, nullable: true },
        exclusiveMavenMirror: { type: 'string', nullable: true },
        buildExpoModulesCoreFromSource: { type: 'boolean', nullable: true },
        reactNativeReleaseLevel: {
          type: 'string',
          enum: ['stable', 'canary', 'experimental'],
          nullable: true,
        },
        useHermesV1: { type: 'boolean', nullable: true },
      },
      nullable: true,
    },
    ios: {
      type: 'object',
      properties: {
        deploymentTarget: { type: 'string', pattern: '\\d+\\.\\d+', nullable: true },
        useFrameworks: { type: 'string', enum: ['static', 'dynamic'], nullable: true },
        forceStaticLinking: { type: 'array', items: { type: 'string' }, nullable: true },

        networkInspector: { type: 'boolean', nullable: true },
        ccacheEnabled: { type: 'boolean', nullable: true },
        privacyManifestAggregationEnabled: { type: 'boolean', nullable: true },

        extraPods: {
          type: 'array',
          items: {
            type: 'object',
            required: ['name'],
            properties: {
              name: { type: 'string' },
              version: { type: 'string', nullable: true },
              configurations: { type: 'array', items: { type: 'string' }, nullable: true },
              modular_headers: { type: 'boolean', nullable: true },
              source: { type: 'string', nullable: true },
              path: { type: 'string', nullable: true },
              podspec: { type: 'string', nullable: true },
              testspecs: { type: 'array', items: { type: 'string' }, nullable: true },
              git: { type: 'string', nullable: true },
              branch: { type: 'string', nullable: true },
              tag: { type: 'string', nullable: true },
              commit: { type: 'string', nullable: true },
            },
          },
          nullable: true,
        },
        // `swiftPackageProblem` checks the url, the version and the product names, with messages
        // that a schema error cannot give.
        swiftPackages: {
          type: 'array',
          items: {
            type: 'object',
            required: ['url', 'products'],
            properties: {
              url: { type: 'string' },
              version: {},
              products: { type: 'array', items: { type: 'string' } },
            },
            additionalProperties: false,
          },
          nullable: true,
        },
        buildReactNativeFromSource: { type: 'boolean', nullable: true },
        reactNativeReleaseLevel: {
          type: 'string',
          enum: ['stable', 'canary', 'experimental'],
          nullable: true,
        },
        useHermesV1: { type: 'boolean', nullable: true },
        usePrecompiledModules: { type: 'boolean', nullable: true },
        enableSceneSupport: { type: 'boolean', nullable: true },
      },
      nullable: true,
    },
  },
};

// note(Kudo): For the implementation, we check items one by one because Ajv does not well support custom error message.
/**
 * Checks if specified versions meets Expo minimal supported versions.
 * Will throw error message whenever there are invalid versions.
 *
 * @param config The validated config passed from Ajv.
 * @ignore
 */
function maybeThrowInvalidVersions(config: PluginConfigType) {
  const checkItems = [
    {
      name: 'android.minSdkVersion',
      configVersion: config.android?.minSdkVersion,
      minimalVersion: EXPO_SDK_MINIMAL_SUPPORTED_VERSIONS.android.minSdkVersion,
    },
    {
      name: 'android.compileSdkVersion',
      configVersion: config.android?.compileSdkVersion,
      minimalVersion: EXPO_SDK_MINIMAL_SUPPORTED_VERSIONS.android.compileSdkVersion,
    },
    {
      name: 'android.targetSdkVersion',
      configVersion: config.android?.targetSdkVersion,
      minimalVersion: EXPO_SDK_MINIMAL_SUPPORTED_VERSIONS.android.targetSdkVersion,
    },
    {
      name: 'android.kotlinVersion',
      configVersion: config.android?.kotlinVersion,
      minimalVersion: EXPO_SDK_MINIMAL_SUPPORTED_VERSIONS.android.kotlinVersion,
    },
    {
      name: 'ios.deploymentTarget',
      configVersion: config.ios?.deploymentTarget,
      minimalVersion: EXPO_SDK_MINIMAL_SUPPORTED_VERSIONS.ios.deploymentTarget,
    },
  ];

  for (const { name, configVersion, minimalVersion } of checkItems) {
    if (
      typeof configVersion === 'number' &&
      typeof minimalVersion === 'number' &&
      configVersion < minimalVersion
    ) {
      throw new Error(`\`${name}\` needs to be at least version ${minimalVersion}.`);
    }
    if (
      typeof configVersion === 'string' &&
      typeof minimalVersion === 'string' &&
      semver.lt(semver.coerce(configVersion) ?? '0.0.0', semver.coerce(minimalVersion) ?? '0.0.0')
    ) {
      throw new Error(`\`${name}\` needs to be at least version ${minimalVersion}.`);
    }
  }
}

/**
 * The name Swift Package Manager derives for the package at `location`: the last component of its
 * normalized path, without `.git`. It must match `swiftPMIdentity` in expo's
 * scripts/spm/manifests.js, which lowercases this name into the package's identity.
 */
function swiftPMPackageName(location: string): string {
  const localPath = location.startsWith('file://') ? location.slice('file://'.length) : location;
  const normalized = localPath.startsWith('/') ? path.posix.resolve(localPath) : location;
  const trimmed = normalized.endsWith('/') ? normalized.slice(0, -1) : normalized;
  const lastComponent = trimmed.slice(trimmed.lastIndexOf('/') + 1);
  return lastComponent.endsWith('.git') ? lastComponent.slice(0, -'.git'.length) : lastComponent;
}

/**
 * Why the Swift package at `field` is unusable, or null when it is usable. The checks and their
 * order match `swiftPackageProblem` in expo's scripts/spm/plugin.js, which reads the packages back.
 */
function swiftPackageProblem(
  field: string,
  { url, version, products }: { url: string; version: unknown; products: string[] }
): string | null {
  if (UNSAFE_SWIFT_CHARACTER.test(url)) {
    return `\`${field}.url\` contains ${UNSAFE_CHARACTERS}. React Native writes the URL into Package.swift without escaping it. Use a URL without these characters.`;
  }
  const urlIs = `\`${field}.url\` is ${JSON.stringify(url)}`;
  if (/\s/.test(url)) {
    return `${urlIs}, which contains whitespace. Swift Package Manager fetches each package from its URL, and a URL cannot contain whitespace. Remove the whitespace, or encode each space as "%20".`;
  }
  if (!SCP_STYLE_GIT_URL.test(url) && !URL.canParse(url)) {
    return `${urlIs}, which is neither a URL nor a Git SSH address. Swift Package Manager fetches each package from its URL. Use a URL such as "https://github.com/owner/repo.git" or a Git SSH address such as "git@github.com:owner/repo.git".`;
  }
  if (swiftPMPackageName(url) === '') {
    return `${urlIs}, which ends without a package name. Swift Package Manager names each package by the last component of its URL. End the URL with the repository name, such as "https://github.com/owner/repo.git".`;
  }
  if (typeof version !== 'string') {
    return `\`${field}.version\` is missing or is not a string. ${EXACT_VERSION}`;
  }
  if (!EXACT_SEMVER.test(version)) {
    return `\`${field}.version\` is ${JSON.stringify(version)}, which is not an exact version. ${EXACT_VERSION}`;
  }
  if (products.length === 0) {
    return `\`${field}.products\` is empty. React Native links only the listed products into the app, so the package would add nothing. List at least one product the package declares, such as "Collections".`;
  }
  const unusable = products.findIndex(
    (product) => product === '' || UNSAFE_SWIFT_CHARACTER.test(product)
  );
  if (unusable !== -1) {
    return `\`${field}.products[${unusable}]\` is empty or contains ${UNSAFE_CHARACTERS}. React Native writes each product name into Package.swift without escaping it. Use the name of a product the package declares, such as "Collections".`;
  }
  return null;
}

function maybeThrowInvalidSwiftPackages(config: PluginConfigType) {
  config.ios?.swiftPackages?.forEach((swiftPackage, index) => {
    const problem = swiftPackageProblem(`ios.swiftPackages[${index}]`, swiftPackage);
    if (problem != null) {
      throw new Error(problem);
    }
  });
}

/** Handle deprecated enableProguardInReleaseBuilds */
const fixupDeprecatedEnableProguardInReleaseBuilds = (config: unknown) => {
  if (
    config &&
    typeof config === 'object' &&
    'android' in config &&
    config.android &&
    typeof config.android === 'object'
  ) {
    const androidConfig = config.android as PluginConfigTypeAndroid & Record<string, unknown>;
    if (androidConfig.enableProguardInReleaseBuilds != null) {
      if (androidConfig.enableMinifyInReleaseBuilds === undefined) {
        androidConfig.enableMinifyInReleaseBuilds = !!androidConfig.enableProguardInReleaseBuilds;
      }
    }
  }
};

/**
 * @ignore
 */
export function validateConfig(config: unknown): PluginConfigType {
  fixupDeprecatedEnableProguardInReleaseBuilds(config);
  validate(schema, config);
  maybeThrowInvalidVersions(config);
  maybeThrowInvalidSwiftPackages(config);

  if (
    config.android?.enableShrinkResourcesInReleaseBuilds === true &&
    config.android?.enableMinifyInReleaseBuilds !== true
  ) {
    throw new Error(
      '`android.enableShrinkResourcesInReleaseBuilds` requires `android.enableMinifyInReleaseBuilds` to be enabled.'
    );
  }

  return config;
}
