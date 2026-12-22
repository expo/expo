#import <React/RCTBundleURLProvider.h>
#import <React/RCTRootView.h>
#import <React/RCTDevLoadingViewSetEnabled.h>
#import <React/RCTDevMenu.h>
#import <React/RCTDevSettings.h>
#import <React/RCTAppearance.h>
#import <React/RCTConstants.h>
#import <React/RCTKeyCommands.h>

#import "EXDevLauncherController.h"
#import "EXDevLauncherManifestParser.h"
#import "EXDevLauncherRCTDevSettings.h"
#import "EXDevLauncherUpdatesHelper.h"

#if __has_include(<EXDevLauncher/EXDevLauncher-Swift.h>)
// For cocoapods framework, the generated swift header will be inside EXDevLauncher module
#import <EXDevLauncher/EXDevLauncher-Swift.h>
#elif __has_include(<EXDevLauncher-Swift.h>)
#import <EXDevLauncher-Swift.h>
#else
@import EXDevLauncher;
#endif

@import EXManifests;
@import EXDevMenu;

#ifdef EX_DEV_LAUNCHER_VERSION
#define STRINGIZE(x) #x
#define STRINGIZE2(x) STRINGIZE(x)

#define VERSION @ STRINGIZE2(EX_DEV_LAUNCHER_VERSION)
#endif

static const NSTimeInterval EXDevLauncherDefaultRequestTimeout = 10.0;

@interface EXDevLauncherController ()

@property (nonatomic, strong) NSDictionary *launchOptions;
@property (nonatomic, strong) NSURL *sourceUrl;
@property (nonatomic, assign) BOOL shouldPreferUpdatesInterfaceSourceUrl;
@property (nonatomic, strong) EXManifestsManifest *manifest;
@property (nonatomic, strong) NSURL *manifestURL;
@property (nonatomic, strong) NSURL *possibleManifestURL;
@property (nonatomic, strong) EXDevLauncherErrorManager *errorManager;
@property (nonatomic, strong) EXDevLauncherInstallationIDHelper *installationIDHelper;
@property (nonatomic, strong, nullable) EXDevLauncherNetworkInterceptor *networkInterceptor;
@property (nonatomic, strong) DevLauncherViewController *devLauncherViewController;
@property (nonatomic, strong) NSURL *lastOpenedAppUrl;
@property (nonatomic, strong) DevLauncherDevMenuDelegate *devMenuDelegate;
@property (nonatomic, strong) NSString *defaultLaunchURLString;
@property (nonatomic, strong) NSURL *defaultLaunchURL;
@property (nonatomic) BOOL useDefaultLaunchUrlFallback;

@end


@implementation EXDevLauncherController

+ (instancetype)sharedInstance
{
  static EXDevLauncherController *theController;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    if (!theController) {
      theController = [[EXDevLauncherController alloc] init];
    }
  });
  return theController;
}

- (instancetype)init {
  if (self = [super init]) {
    self.recentlyOpenedAppsRegistry = [EXDevLauncherRecentlyOpenedAppsRegistry new];
    self.pendingDeepLinkRegistry = [EXDevLauncherPendingDeepLinkRegistry new];
    self.errorManager = [[EXDevLauncherErrorManager alloc] initWithController:self];
    self.installationIDHelper = [EXDevLauncherInstallationIDHelper new];
    self.shouldPreferUpdatesInterfaceSourceUrl = NO;

    self.devMenuDelegate = [[DevLauncherDevMenuDelegate alloc] initWithController:self];
    [[DevMenuManager shared] setDelegate:self.devMenuDelegate];

    self.defaultLaunchURLString = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"DEV_CLIENT_DEFAULT_LAUNCHER_URL"];
    self.useDefaultLaunchUrlFallback = self.defaultLaunchURLString.length != 0;
    self.defaultLaunchURL = [NSURL URLWithString:self.defaultLaunchURLString];

    NSNumber *tryToLaunchLastBundle = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"DEV_CLIENT_TRY_TO_LAUNCH_LAST_BUNDLE"];
    [[NSUserDefaults standardUserDefaults] registerDefaults:@{
      @"EXDevLauncherTryToLaunchLastBundle": tryToLaunchLastBundle ?: @YES
    }];
  }
  return self;
}

+ (NSString * _Nullable)version {
#ifdef VERSION
  return VERSION;
#endif
  return nil;
}

- (void)clearRecentlyOpenedApps
{
  return [_recentlyOpenedAppsRegistry clearRegistry];
}

- (NSArray<NSDictionary<NSString *, id> *> *)recentlyOpenedApps
{
  return [_recentlyOpenedAppsRegistry recentlyOpenedApps];
}

- (BOOL)switchAppRegistryComponentTo:(NSString *)moduleName
{
  return [self.delegate switchAppRegistryComponentTo:moduleName];
}

- (nullable NSString *)rootViewModuleName
{
  return self.delegate.rootViewModuleName;
}

#if !TARGET_OS_OSX
- (NSDictionary<UIApplicationLaunchOptionsKey, NSObject*> *)getLaunchOptions;
{
  NSMutableDictionary *launchOptions = [self.launchOptions ?: @{} mutableCopy];
  NSURL *deepLink = [self.pendingDeepLinkRegistry consumePendingDeepLink];

  if (deepLink) {
    // Passes pending deep link to initialURL if any
    launchOptions[UIApplicationLaunchOptionsURLKey] = deepLink;
  } else {
    // The pending deep link has already been consumed by an earlier React host. Strip the URL
    // from the cached launchOptions so a subsequent React host
    launchOptions[UIApplicationLaunchOptionsURLKey] = nil;
  }

  if ([launchOptions[UIApplicationLaunchOptionsUserActivityDictionaryKey][UIApplicationLaunchOptionsUserActivityTypeKey] isEqualToString:NSUserActivityTypeBrowsingWeb]) {
    // Strips universal launch link if it is from https://expo-development-client/?url=...
    // That would make dev-launcher acts like a normal app, though this case should rarely happen.
    NSUserActivity *userActivity = launchOptions[UIApplicationLaunchOptionsUserActivityDictionaryKey][@"UIApplicationLaunchOptionsUserActivityKey"];
    if (userActivity.webpageURL && [EXDevLauncherURLHelper isDevLauncherURL:userActivity.webpageURL]) {
      userActivity.webpageURL = nil;
    }
  }

  return launchOptions;
}
#else
- (NSDictionary *)getLaunchOptions
{
  NSMutableDictionary *launchOptions = [self.launchOptions ?: @{} mutableCopy];
  NSURL *deepLink = [self.pendingDeepLinkRegistry consumePendingDeepLink];

  if (deepLink) {
    // Passes pending deep link to initialURL if any
    launchOptions[NSApplicationLaunchUserNotificationKey] = deepLink;
  }

  return launchOptions;
}
#endif

- (EXManifestsManifest *)appManifest
{
  return self.manifest;
}

- (NSURL * _Nullable)appManifestURL
{
  return self.manifestURL;
}

- (nullable NSURL *)appManifestURLWithFallback
{
  if (_manifestURL) {
    return _manifestURL;
  }
  return _possibleManifestURL;
}


- (UIWindow *)currentWindow
{
#if !TARGET_OS_OSX
  for (UIWindow *window in UIApplication.sharedApplication.windows) {
    if (window.isKeyWindow) {
      return window;
    }
  }
  return nil;
#else
  return NSApplication.sharedApplication.keyWindow;
#endif
}

+ (void)disablePackagerServerAccess
{
#if RCT_DEV_MENU | RCT_PACKAGER_LOADING_FUNCTIONALITY
  // Guarded because the function isn't declared in builds without packager support
  // (matches the guard in React/Base/RCTBundleURLProvider.h).
  RCTBundleURLProviderAllowPackagerServerAccess(NO);
#endif
}

- (void)start:(id<EXDevLauncherControllerDelegate>)delegate launchOptions:(NSDictionary * _Nullable)launchOptions
{
  [EXDevLauncherController disablePackagerServerAccess];

  _delegate = delegate;
  _launchOptions = launchOptions;
  NSDictionary *lastOpenedApp = [self.recentlyOpenedAppsRegistry mostRecentApp];
  if (lastOpenedApp != nil) {
    _lastOpenedAppUrl = [NSURL URLWithString:lastOpenedApp[@"url"]];
  }
  EXDevLauncherUncaughtExceptionHandler.isInstalled = true;

  void (^navigateToLauncher)(NSError *) = ^(NSError *error) {
    __weak typeof(self) weakSelf = self;
    dispatch_async(dispatch_get_main_queue(), ^{
      typeof(self) self = weakSelf;
      if (!self) {
        return;
      }

      [self navigateToLauncher];
    });
  };

  void (^launchDefaultUrlFallbackOrNavigateToLauncher)(NSError *) = ^(NSError *error) {
    __weak typeof(self) weakSelf = self;
    dispatch_async(dispatch_get_main_queue(), ^{
      typeof(self) self = weakSelf;
      if (!self) {
        return;
      }

      [self launchDefaultUrlFallbackOrNavigateToLauncher];
    });
  };

  // When a local bundle is available, skip trying to reload the last-opened app.
  // The autoload logic in DevLauncherViewController.viewDidLoad will load it instead.
  // Without this guard, loadApp's error handler would call navigateToLauncher and
  // invalidate the bridge that loadLocalBundle created, causing a JSI crash.
  if ([[NSBundle mainBundle] URLForResource:@"main" withExtension:@"jsbundle"] != nil) {
    [self navigateToLauncher];
    return;
  }

#if TARGET_OS_SIMULATOR
  BOOL hasGrantedNetworkPermission = YES;
#else
  BOOL hasGrantedNetworkPermission = [[NSUserDefaults standardUserDefaults] boolForKey:@"expo.devlauncher.hasGrantedNetworkPermission"];
#endif

  NSURL* initialUrl = [EXDevLauncherController initialUrlFromProcessInfo];
  if (initialUrl && hasGrantedNetworkPermission) {
    // `--initialUrl` can carry the `__expo_device_*` params like a deep link does. `loadApp` drops
    // every `__expo_*` param, so the device code does not reach the dev server or the saved URLs.
    [EXDevLauncherDeviceLogin handle:initialUrl];
    [self loadApp:initialUrl withProjectUrl:nil onSuccess:nil onError:navigateToLauncher];
    return;
  }

  // Default registered from the config plugin in init; the Settings toggle overrides it.
  BOOL shouldTryToLaunchLastOpenedBundle = [[NSUserDefaults standardUserDefaults] boolForKey:@"EXDevLauncherTryToLaunchLastBundle"];
  BOOL useDefaultLaunchUrlFallback = self.useDefaultLaunchUrlFallback;

  if (!hasGrantedNetworkPermission) {
    shouldTryToLaunchLastOpenedBundle = NO;
    useDefaultLaunchUrlFallback = NO;
  }
  
  if (_lastOpenedAppUrl != nil && shouldTryToLaunchLastOpenedBundle && [launchOptions objectForKey:@"UIApplicationLaunchOptionsURLKey"] == nil) {
    // When launch to the last opened url, the previous url could be unreachable because of LAN IP changed.
    // We use a shorter timeout to prevent black screen when loading for an unreachable server.
    [self loadApp:_lastOpenedAppUrl withProjectUrl:nil withTimeout:EXDevLauncherDefaultRequestTimeout onSuccess:nil onError:launchDefaultUrlFallbackOrNavigateToLauncher];
    return;
  }

  if (useDefaultLaunchUrlFallback) {
    [self launchDefaultUrlFallbackOrNavigateToLauncher];
  } else {
    [self navigateToLauncher];
  }
}

- (void)launchDefaultUrlFallbackOrNavigateToLauncher {
  void (^navigateToLauncher)(NSError *) = ^(NSError *error) {
    __weak typeof(self) weakSelf = self;
    dispatch_async(dispatch_get_main_queue(), ^{
      typeof(self) self = weakSelf;
      if (!self) {
        return;
      }

      [self navigateToLauncher];
    });
  };

  if (self.useDefaultLaunchUrlFallback) {
    [self loadApp: self.defaultLaunchURL withProjectUrl:nil withTimeout:EXDevLauncherDefaultRequestTimeout onSuccess:nil onError:navigateToLauncher];
  }

  [self navigateToLauncher];
}

- (void)navigateToLauncher
{
  NSAssert([NSThread isMainThread], @"This function must be called on main thread");

  [self invalidateDevMenuApp];

  self.networkInterceptor = nil;

#if !TARGET_OS_OSX
  [self _applyUserInterfaceStyle:UIUserInterfaceStyleUnspecified];
#endif

  // Reset app react host
  [self.delegate destroyReactInstance];

  // Tell expo-linking to clear its cached initial URL so the next React host doesn't pick up
  // the deep link that originally launched the previous app.
  [[NSNotificationCenter defaultCenter] postNotificationName:@"ExpoLinkingClearInitialURL" object:self];

  if (_devLauncherViewController != nil) {
    [_devLauncherViewController resetHostingController];
  }
}

- (BOOL)onDeepLink:(NSURL *)url options:(NSDictionary *)options
{
  if ([EXDevLauncherFingerprintCheck handle:url]) {
    return YES;
  }

  if (![EXDevLauncherURLHelper isDevLauncherURL:url]) {
    return [self _handleExternalDeepLink:url options:options];
  }

  // The dev menu params apply to every launcher command, with or without a `__expo_url`.
  [[DevMenuManager shared] applyLaunchParamsFromURL:url];
  [EXDevLauncherURLHelper applyDevMenuPreferencesIfNeeded:url];
  [EXDevLauncherDeviceLogin handle:url];

  if (![EXDevLauncherURLHelper hasUrlQueryParam:url]) {
    NSURL *externalDeepLink = [EXDevLauncherURLHelper externalDeepLinkFromLauncherURL:url];
    if (externalDeepLink) {
      // e.g. `myapp://login?__expo_disable_fab=1`: the reserved params are applied above, the app
      // receives the rest as its initial URL. While the app is already running, the linking
      // subscribers still deliver the original URL; `unwrapDevLaunchURL` in expo-linking drops
      // the reserved params on the JS side.
      return [self _handleExternalDeepLink:externalDeepLink options:options];
    }
    if ([self isAppRunning] && ![EXDevLauncherURLHelper isLegacyLauncherURL:url]) {
      // e.g. `exp+slug://?__expo_disable_fab=1` while a project is open: the params are applied
      // above and there is nothing to open, so keep the project running.
      return true;
    }
    // edgecase: this is a dev launcher url but it doesn't specify what url to open
    // fallback to navigating to the launcher home screen
    [self launchDefaultUrlFallbackOrNavigateToLauncher];
    return true;
  }

  [self loadApp:url onSuccess:nil onError:^(NSError *error) {
    __weak typeof(self) weakSelf = self;
    dispatch_async(dispatch_get_main_queue(), ^{
      typeof(self) self = weakSelf;
      if (!self) {
        return;
      }

      EXDevLauncherUrl *devLauncherUrl = [[EXDevLauncherUrl alloc] init:url];
      NSURL *appUrl = devLauncherUrl.url;
      NSString *errorMessage = [NSString stringWithFormat:@"Failed to load app from %@ with error: %@", appUrl.absoluteString, error.localizedDescription];
      EXDevLauncherAppError *appError = [[EXDevLauncherAppError alloc] initWithMessage:errorMessage stack:nil];
      [self.errorManager showError:appError];
    });
  }];

  return true;
}

- (BOOL)_handleExternalDeepLink:(NSURL *)url options:(NSDictionary *)options
{
  if ([self isAppRunning]) {
    return false;
  }

  self.pendingDeepLinkRegistry.pendingDeepLink = url;
  return true;
}

- (nullable NSURL *)sourceUrl
{
  if (_shouldPreferUpdatesInterfaceSourceUrl && _updatesInterface && ((id<EXUpdatesDevLauncherInterface>)_updatesInterface).launchAssetURL) {
    return ((id<EXUpdatesDevLauncherInterface>)_updatesInterface).launchAssetURL;
  }
  return _sourceUrl;
}

- (BOOL)isEASUpdateURL:(NSURL *)url
{
  return [url.host isEqualToString:@"u.expo.dev"];
}

-(void)loadApp:(NSURL *)url onSuccess:(void (^ _Nullable)(void))onSuccess onError:(void (^ _Nullable)(NSError *error))onError
{
  [self loadApp:url withProjectUrl:nil onSuccess:onSuccess onError:onError];
}

- (void)loadApp:(NSURL *)url
 withProjectUrl:(NSURL * _Nullable)projectUrl
      onSuccess:(void (^ _Nullable)(void))onSuccess
        onError:(void (^ _Nullable)(NSError *error))onError
{
  [self loadApp:url
 withProjectUrl:projectUrl
    withTimeout:EXDevLauncherDefaultRequestTimeout
      onSuccess:onSuccess
        onError:onError];
}

/**
 * This method is the external entry point into loading an app with the dev launcher (e.g. via the
 * dev launcher UI or a deep link). It takes a URL, determines what type of server it points to
 * (react-native-cli, expo-cli, or published project), downloads a manifest if there is one,
 * downloads all the project's assets (via expo-updates) in the case of a published project, and
 * then calls `_initAppWithUrl:bundleUrl:manifest:` if successful.
 */
- (void)loadApp:(NSURL *)url
 withProjectUrl:(NSURL * _Nullable)projectUrl
    withTimeout:(NSTimeInterval)requestTimeout
      onSuccess:(void (^ _Nullable)(void))onSuccess
        onError:(void (^ _Nullable)(NSError *error))onError
{
#if RCT_DEV_MENU | RCT_PACKAGER_LOADING_FUNCTIONALITY
  // A dev server has been chosen — re-allow packager access (denied at launcher boot in
  // `start:launchOptions:`). Replaces the RCTBundleURLProvider.guessPackagerHost swizzle.
  RCTBundleURLProviderAllowPackagerServerAccess(YES);
#endif

  EXDevLauncherUrl *devLauncherUrl = [[EXDevLauncherUrl alloc] init:url];
  NSURL *expoUrl = devLauncherUrl.url;
  _possibleManifestURL = expoUrl;
  BOOL isEASUpdate = [self isEASUpdateURL:expoUrl];

  // an update url requires a matching projectUrl
  // if one isn't provided, default to the configured project url in Expo.plist
  if (isEASUpdate && projectUrl == nil && _updatesInterface) {
    NSString *projectUrlString = [_updatesInterface.updateURL absoluteString] ?: @"";
    projectUrl = [NSURL URLWithString:projectUrlString];
  }

  // if there is no project url and its not an updates url, the project url can be the same as the app url
  if (!isEASUpdate && projectUrl == nil) {
    projectUrl = expoUrl;
  }

  [EXDevLauncherURLHelper disableOnboardingPopupIfNeeded:url];
  [EXDevLauncherURLHelper disableOnboardingPopupIfNeeded:expoUrl];

  [[DevMenuManager shared] applyLaunchParamsFromURL:url];

  NSString *runtimeVersion = @"";
  if (_updatesInterface) {
    runtimeVersion = _updatesInterface.runtimeVersion ?: @"";
  }
  NSString *installationID = [_installationIDHelper getOrCreateInstallationID];

  NSDictionary *updatesConfiguration = [EXDevLauncherUpdatesHelper createUpdatesConfigurationWithURL:expoUrl
                                                                                          projectURL:projectUrl
                                                                                      runtimeVersion:runtimeVersion
                                                                                      installationID:installationID];

  void (^launchReactNativeApp)(void) = ^{
    self->_shouldPreferUpdatesInterfaceSourceUrl = NO;
    RCTDevLoadingViewSetEnabled(NO);
    [self.recentlyOpenedAppsRegistry appWasOpened:[expoUrl absoluteString] queryParams:devLauncherUrl.queryParams manifest:nil];
    if ([expoUrl.path isEqual:@"/"] || [expoUrl.path isEqual:@""]) {
      NSString *bundlePath = [NSString stringWithFormat:@"index.bundle?platform=%@&dev=true&minify=false", RCTPlatformName];
      [self _initAppWithUrl:expoUrl bundleUrl:[NSURL URLWithString:bundlePath relativeToURL:expoUrl] manifest:nil];
    } else {
      [self _initAppWithUrl:expoUrl bundleUrl:expoUrl manifest:nil];
    }
    if (onSuccess) {
      onSuccess();
    }
  };

  void (^launchExpoApp)(NSURL *, EXManifestsManifest *) = ^(NSURL *bundleURL, EXManifestsManifest *manifest) {
    NSURL *resolvedBundleURL = [EXDevLauncherURLHelper bundleURL:bundleURL withResolvedPlatform:RCTPlatformName];
    self->_shouldPreferUpdatesInterfaceSourceUrl = !manifest.isUsingDeveloperTool;
    RCTDevLoadingViewSetEnabled(manifest.isUsingDeveloperTool);
    [self.recentlyOpenedAppsRegistry appWasOpened:[expoUrl absoluteString] queryParams:devLauncherUrl.queryParams manifest:manifest];
    [self _initAppWithUrl:expoUrl bundleUrl:resolvedBundleURL manifest:manifest];
    if (onSuccess) {
      onSuccess();
    }
  };

  if (_updatesInterface) {
    [_updatesInterface reset];
  }

  EXDevLauncherManifestParser *manifestParser = [[EXDevLauncherManifestParser alloc]
                                                 initWithURL:expoUrl
                                                 installationID:installationID
                                                 session:[NSURLSession sharedSession]
                                                 requestTimeout:requestTimeout];

  void (^onIsManifestURL)(BOOL) = ^(BOOL isManifestURL) {
    if (!isManifestURL) {
      // assume this is a direct URL to a bundle hosted by metro
      launchReactNativeApp();
      return;
    }

    if ([self->_updatesInterface isValidUpdatesConfiguration:updatesConfiguration] != YES) {
      [manifestParser tryToParseManifest:^(EXManifestsManifest *manifest) {
        if (!manifest.isUsingDeveloperTool) {
          onError([NSError errorWithDomain:@"DevelopmentClient" code:1 userInfo:@{NSLocalizedDescriptionKey: @"expo-updates is not properly installed or integrated. In order to load published projects with this development client, follow all installation and setup instructions for both the expo-dev-client and expo-updates packages."}]);
          return;
        }
        launchExpoApp([NSURL URLWithString:manifest.bundleUrl], manifest);
      } onError:onError];
      return;
    }

    [self->_updatesInterface fetchUpdateWithConfiguration:updatesConfiguration onManifest:^BOOL(NSDictionary *manifest) {
      EXManifestsManifest *devLauncherManifest = [EXManifestsManifestFactory manifestForManifestJSON:manifest];
      if (devLauncherManifest.isUsingDeveloperTool) {
        // launch right away rather than continuing to load through EXUpdates
        launchExpoApp([NSURL URLWithString:devLauncherManifest.bundleUrl], devLauncherManifest);
        return NO;
      }
      return YES;
    } progress:^(NSUInteger successfulAssetCount, NSUInteger failedAssetCount, NSUInteger totalAssetCount) {
      // do nothing for now
    } success:^(NSDictionary * _Nullable manifest) {
      if (manifest) {
        launchExpoApp(((id<EXUpdatesDevLauncherInterface>)self->_updatesInterface).launchAssetURL, [EXManifestsManifestFactory manifestForManifestJSON:manifest]);
      }
    } error:onError];
  };

  __block BOOL shouldRetry = YES;
  [manifestParser isManifestURLWithCompletion:onIsManifestURL onError:^(NSError * _Nonnull error) {
    // Try to retry if the network connection was rejected because of the lack of the lan network permission.
    NSString *host = expoUrl.host;

    if (shouldRetry && ([host hasPrefix:@"192.168."] || [host hasPrefix:@"172."] || [host hasPrefix:@"10."])) {
      shouldRetry = NO;
      [manifestParser isManifestURLWithCompletion:onIsManifestURL onError:onError];
      return;
    }

    if (onError) {
      onError(error);
    }
  }];
}

/**
 * Internal helper method for this class, which takes a bundle URL and (optionally) a manifest and
 * launches the app in the bridge and UI.
 *
 * The bundle URL may point to a locally downloaded file (for published projects) or a remote
 * packager server (for locally hosted projects in development).
 */
- (void)_initAppWithUrl:(NSURL *)appUrl bundleUrl:(NSURL *)bundleUrl manifest:(EXManifestsManifest * _Nullable)manifest
{
  self.manifest = manifest;
  self.manifestURL = appUrl;
  _possibleManifestURL = nil;
  __block UIColor *backgroundColor = [EXDevLauncherManifestHelper hexStringToColor:manifest.iosOrRootBackgroundColor];

  __weak __typeof(self) weakSelf = self;
  dispatch_async(dispatch_get_main_queue(), ^{
    if (!weakSelf) {
      return;
    }
    __typeof(self) self = weakSelf;

    UIWindow *window = self.currentWindow;

    self.sourceUrl = bundleUrl;

#if RCT_DEV
    // Release the old interceptor first: its deinit clears the shared delegate that the new one sets.
    self.networkInterceptor = nil;
    if ([EXDevLauncherNetworkInspectorSettings isEnabledWithInfoDictionary:NSBundle.mainBundle.infoDictionary]) {
      self.networkInterceptor = [[EXDevLauncherNetworkInterceptor alloc] initWithBundleUrl:bundleUrl];
    }
#endif

#if !TARGET_OS_OSX
    UIUserInterfaceStyle userInterfaceStyle = [EXDevLauncherManifestHelper exportManifestUserInterfaceStyle:manifest.userInterfaceStyle];
    [self _applyUserInterfaceStyle:userInterfaceStyle];

    // Fix for the community react-native-appearance.
    // RNC appearance checks the global trait collection and doesn't have another way to override the user interface.
    // So we swap `currentTraitCollection` with one from the root view controller.
    // Note that the root view controller will have the correct value of `userInterfaceStyle`.
    if (userInterfaceStyle != UIUserInterfaceStyleUnspecified) {
      UITraitCollection.currentTraitCollection = [window.rootViewController.traitCollection copy];
    }
#endif

    [self.delegate devLauncherController:self didStartWithSuccess:YES];

    [self setDevMenuAppBridge];

    if (backgroundColor) {
#if !TARGET_OS_OSX
      window.rootViewController.view.backgroundColor = backgroundColor;
#endif
      window.backgroundColor = backgroundColor;
    }
  });
}

- (void)loadLocalBundleOnSuccess:(void (^ _Nullable)(void))onSuccess onError:(void (^ _Nullable)(NSError *error))onError
{
  NSNumber *embeddedBundleEnabled = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"EXDevClientEmbeddedBundle"];
  if (![embeddedBundleEnabled boolValue]) {
    if (onError) {
      onError([NSError errorWithDomain:@"DevelopmentClient"
                                  code:1
                              userInfo:@{NSLocalizedDescriptionKey: @"Embedded bundle loading is not enabled. Set 'embeddedBundle: true' in your dev-client plugin config."}]);
    }
    return;
  }

  NSURL *bundleUrl = [[NSBundle mainBundle] URLForResource:@"main" withExtension:@"jsbundle"];
  if (!bundleUrl) {
    if (onError) {
      onError([NSError errorWithDomain:@"DevelopmentClient"
                                  code:1
                              userInfo:@{NSLocalizedDescriptionKey: @"No embedded bundle found. Make sure a 'main.jsbundle' is included in the app bundle."}]);
    }
    return;
  }

  RCTDevLoadingViewSetEnabled(NO);
  [self _initAppWithUrl:bundleUrl bundleUrl:bundleUrl manifest:nil];
  self.manifestURL = nil;
  if (onSuccess) {
    onSuccess();
  }
}

- (BOOL)isAppRunning
{
  return [self.delegate isReactInstanceValid];
}

#if !TARGET_OS_OSX
/**
 * Temporary `expo-splash-screen` fix.
 *
 * The dev-launcher's bridge doesn't contain unimodules. So the module shows a splash screen but never hides.
 * For now, we just remove the splash screen view when the launcher is loaded.
 */
- (void)onAppContentDidAppear
{
  dispatch_async(dispatch_get_main_queue(), ^{
    NSArray<UIView *> *views = [self.currentWindow.rootViewController.view subviews];
    for (UIView *view in views) {
      if ([NSStringFromClass([view class]) containsString:@"SplashScreen"]) {
        [view removeFromSuperview];
      }
    }
  });
}

- (void)_applyUserInterfaceStyle:(UIUserInterfaceStyle)userInterfaceStyle
{
  NSString *colorSchema = nil;
  if (userInterfaceStyle == UIUserInterfaceStyleDark) {
    colorSchema = @"dark";
  } else if (userInterfaceStyle == UIUserInterfaceStyleLight) {
    colorSchema = @"light";
  }

  // change RN appearance
  RCTOverrideAppearancePreference(colorSchema);
}
#endif

-(NSDictionary *)getBuildInfo
{
  NSMutableDictionary *buildInfo = [NSMutableDictionary new];

  NSString *appIcon = [self getAppIcon];
  NSString *runtimeVersion = @"";
  if (_updatesInterface) {
    runtimeVersion = _updatesInterface.runtimeVersion ?: @"";
  }

  NSString *appVersion = [self getFormattedAppVersion];
  NSString *appName = [[NSBundle mainBundle] objectForInfoDictionaryKey: @"CFBundleDisplayName"] ?: [[NSBundle mainBundle] objectForInfoDictionaryKey: @"CFBundleExecutable"];

  NSString *sdkVersion = nil;
  if (self.manifest != nil) {
    NSDictionary *expoConfig = [self.manifest expoClientConfigRootObject];
    id sdk = expoConfig[@"sdkVersion"];
    if ([sdk isKindOfClass:[NSString class]]) {
      sdkVersion = (NSString *)sdk;
    } else {
      NSDictionary *rawManifest = [self.manifest rawManifestJSON];
      id sdkFromManifest = rawManifest[@"sdkVersion"];
      if ([sdkFromManifest isKindOfClass:[NSString class]]) {
        sdkVersion = (NSString *)sdkFromManifest;
      }
    }
  }

  [buildInfo setObject:appName forKey:@"appName"];
  [buildInfo setObject:appIcon forKey:@"appIcon"];
  [buildInfo setObject:appVersion forKey:@"appVersion"];
  [buildInfo setObject:runtimeVersion forKey:@"runtimeVersion"];
  if (sdkVersion) {
    [buildInfo setObject:sdkVersion forKey:@"sdkVersion"];
  }

  NSString *appExpirationDate = [self getAppExpirationDate];
  if (appExpirationDate) {
    [buildInfo setObject:appExpirationDate forKey:@"appExpirationDate"];
  }

  return buildInfo;
}

-(nullable NSString *)getAppExpirationDate
{ 
  // App Store and Simulator builds don't have mobileprovision
  NSString *path = [[NSBundle mainBundle] pathForResource:@"embedded" ofType:@"mobileprovision"];
  if (!path) {
    return nil;
  }
 
  NSError *error;
  NSString *profileString = [NSString stringWithContentsOfFile:path encoding:NSASCIIStringEncoding error:&error];
  if (!profileString) {
    return nil;
  }

  NSScanner *scanner = [NSScanner scannerWithString:profileString];
  if (![scanner scanUpToString:@"<?xml version=\"1.0\" encoding=\"UTF-8\"?>" intoString:nil]) {
    return nil;
  }

  NSString *plistString;
  if (![scanner scanUpToString:@"</plist>" intoString:&plistString]) {
    return nil;
  }
  plistString = [plistString stringByAppendingString:@"</plist>"];

  NSData *plistData = [plistString dataUsingEncoding:NSUTF8StringEncoding];
  id plist = [NSPropertyListSerialization propertyListWithData:plistData
                                                       options:NSPropertyListImmutable
                                                        format:NULL
                                                         error:NULL];
  NSDate *expiration = [plist isKindOfClass:[NSDictionary class]] ? plist[@"ExpirationDate"] : nil;
  if (![expiration isKindOfClass:[NSDate class]]) {
    return nil;
  }

  NSCalendar *calendar = [NSCalendar currentCalendar];
  NSDate *today = [calendar startOfDayForDate:[NSDate date]];
  NSDate *expirationDay = [calendar startOfDayForDate:expiration];
  NSInteger days = [calendar components:NSCalendarUnitDay fromDate:today toDate:expirationDay options:0].day;

  NSString *relative; 
  if (days == 0) {
    relative = @"today";
  } else if (days == 1) {
    relative = @"1 day";
  } else {
    relative = [NSString stringWithFormat:@"%ld days", (long)days];
  }

  return relative;
}

-(NSString *)getAppIcon
{
  NSString *appIcon = @"";
  NSString *appIconName = nil;
  @try {
    appIconName = [[[[[[NSBundle mainBundle] infoDictionary] objectForKey:@"CFBundleIcons"] objectForKey:@"CFBundlePrimaryIcon"] objectForKey:@"CFBundleIconFiles"]  lastObject];
  } @catch(NSException *_e) {}

  if (appIconName != nil) {
    NSString *resourcePath = [[NSBundle mainBundle] resourcePath];
    NSString *appIconPath = [[resourcePath stringByAppendingPathComponent:appIconName] stringByAppendingString:@".png"];
    appIcon = [@"file://" stringByAppendingString:appIconPath];
  }

  return appIcon;
}

-(NSString *)getFormattedAppVersion
{
  NSString *shortVersion = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"CFBundleShortVersionString"];
  NSString *buildVersion = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"CFBundleVersion"];
  NSString *appVersion = [NSString stringWithFormat:@"%@ (%@)", shortVersion, buildVersion];
  return appVersion;
}

-(void)copyToClipboard:(NSString *)content {
#if TARGET_OS_OSX
  NSPasteboard *pasteboard = [NSPasteboard generalPasteboard];
  [pasteboard setString:(content ?: @"") forType:NSPasteboardTypeString];
#elif !TARGET_OS_TV
  UIPasteboard *clipboard = [UIPasteboard generalPasteboard];
  clipboard.string = (content ?: @"");
#endif
}

- (void)setDevMenuAppBridge
{
  DevMenuManager *manager = [DevMenuManager shared];

  if (self.manifest != nil) {
    [manager updateCurrentManifest:self.manifest manifestURL:self.manifestURL];
  } else {
    [manager updateCurrentManifest:nil manifestURL:nil];
  }
}

- (void)invalidateDevMenuApp
{
  DevMenuManager *manager = [DevMenuManager shared];
  [manager updateCurrentManifest:nil manifestURL:nil];
  [manager setAppContext:nil];
}

-(NSDictionary *)getUpdatesConfig: (nullable NSDictionary *) constants
{
  NSMutableDictionary *updatesConfig = [NSMutableDictionary new];

  NSString *runtimeVersion = @"";
  if (_updatesInterface) {
    runtimeVersion = _updatesInterface.runtimeVersion ?: @"";
  }

  // the project url field is added to app.json.updates when running `eas update:configure`
  // the `u.expo.dev` determines that it is the modern manifest protocol
  NSURL *updateURL = _updatesInterface ? _updatesInterface.updateURL : nil;
  NSString *projectUrl = @"";
  if (_updatesInterface) {
    projectUrl = [[self.manifest updatesInfo] valueForKey:@"url"] ?: @"";
    if (projectUrl.length == 0 && updateURL) {
      projectUrl = updateURL.absoluteString ?: @"";
    }
  }

  NSURL *url = projectUrl.length > 0 ? [NSURL URLWithString:projectUrl] : updateURL;

  BOOL isModernManifestProtocol = [[url host] isEqualToString:@"u.expo.dev"] || [[url host] isEqualToString:@"staging-u.expo.dev"];
  BOOL expoUpdatesInstalled = EXDevLauncherController.sharedInstance.updatesInterface != nil;

  NSString *appId = [constants valueForKeyPath:@"manifest.extra.eas.projectId"] ?: [self.manifest easProjectId];
  if (appId.length == 0 && updateURL) {
    NSString *possibleAppId = updateURL.lastPathComponent ?: @"";
    if (possibleAppId.length == 0 && updateURL.pathComponents.count > 0) {
      possibleAppId = updateURL.pathComponents.lastObject ?: @"";
    }
    if (possibleAppId.length > 0 && ![possibleAppId isEqualToString:@"/"]) {
      appId = possibleAppId;
    }
  }
  BOOL hasAppId = appId.length > 0;

  BOOL usesEASUpdates = isModernManifestProtocol && expoUpdatesInstalled && hasAppId;

  [updatesConfig setObject:runtimeVersion forKey:@"runtimeVersion"];

  if (usesEASUpdates) {
    [updatesConfig setObject:appId forKey:@"appId"];
    [updatesConfig setObject:projectUrl forKey:@"projectUrl"];
  }

  [updatesConfig setObject:@(usesEASUpdates) forKey:@"usesEASUpdates"];

  return updatesConfig;
}

- (void)updatesExternalInterfaceDidRequestRelaunch:(id<EXUpdatesDevLauncherInterface> _Nonnull)updatesExternalInterface {
  NSURL * _Nullable appUrl = self.appManifestURLWithFallback;
  if (!appUrl) {
    return;
  }
  [self loadApp:appUrl onSuccess:nil onError:nil];
}

+ (NSURL *)initialUrlFromProcessInfo
{
  NSProcessInfo *processInfo = [NSProcessInfo processInfo];
  NSArray *arguments = [processInfo arguments];
  BOOL nextIsUrl = NO;

  for (NSString *arg in arguments) {
    if (nextIsUrl) {
      NSURL *url = [NSURL URLWithString:arg];
      if (url) {
        return url;
      }
    }
    if ([arg isEqualToString:@"--initialUrl"]) {
      nextIsUrl = YES;
    }
  }
  return nil;
}

- (UIViewController *)createRootViewController
{
  if (_devLauncherViewController == nil){
    _devLauncherViewController = [[DevLauncherViewController alloc] init];
  }
  return _devLauncherViewController;
}

- (void)setRootView:(UIView *)rootView toRootViewController:(UIViewController *)rootViewController
{
  rootViewController.view = rootView;
}

@end
