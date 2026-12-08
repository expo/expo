// Copyright 2020-present 650 Industries. All rights reserved.

#import "EXAppFetcher.h"
#import "EXAppLoaderExpoUpdates.h"
#import "EXEnvironment.h"
#import "EXFileDownloader.h"
#import "EXKernel.h"
#import "EXKernelLinkingManager.h"
#import "EXManifestResource.h"
#import "EXUpdatesDatabaseManager.h"

#import "Expo_Go-Swift.h"

#import <React/RCTUtils.h>
#import <sys/utsname.h>

@import EXManifests;
@import EXUpdates;

NS_ASSUME_NONNULL_BEGIN

static NSString * const kSnackRuntimeProjectId = @"933fd9c0-1666-11e7-afca-d980795c5824";
// `stringByStandardizingPath` cuts a path at 1024 UTF-16 code units, and the cut can leave ".." at the end of the
// scoped folder path. This limit keeps the scoped folder paths far below that length.
static const NSUInteger kScopeKeyMaxLength = 255;

static BOOL isEASUpdateHost(NSString * _Nullable host)
{
  return [host isEqualToString:@"u.expo.dev"] || [host isEqualToString:@"staging-u.expo.dev"];
}

@interface EXAppLoaderExpoUpdates ()

@property (nonatomic, strong, nullable) NSURL *manifestUrl;
@property (nonatomic, strong, nullable) NSURL *httpManifestUrl;

@property (nonatomic, strong, nullable) EXManifestsManifest *confirmedManifest;
@property (nonatomic, strong, nullable) EXManifestsManifest *optimisticManifest;
@property (nonatomic, strong, nullable) NSData *bundle;
@property (nonatomic, assign) EXAppLoaderRemoteUpdateStatus remoteUpdateStatus;
@property (nonatomic, assign) BOOL shouldShowRemoteUpdateStatus;
@property (nonatomic, assign) BOOL isUpToDate;

/**
 * Stateful variable to let us prevent multiple simultaneous fetches from the development server.
 * This can happen when reloading a bundle with remote debugging enabled;
 * RN requests the bundle multiple times for some reason.
 */
@property (nonatomic, assign) BOOL isLoadingDevelopmentJavaScriptResource;

@property (nonatomic, strong, nullable) NSError *error;

@property (nonatomic, assign) BOOL shouldUseCacheOnly;

@property (nonatomic, strong) dispatch_queue_t appLoaderQueue;

@property (nonatomic, nullable) EXUpdatesConfig *config;
@property (nonatomic, nonnull) EXUpdatesLogger *logger;
@property (nonatomic, nullable) EXUpdatesSelectionPolicy *selectionPolicy;
@property (nonatomic, nullable) id<EXUpdatesAppLauncher> appLauncher;

@property (nonatomic, nullable) NSDate *startupStartTime;
@property (nonatomic, nullable) NSDate *startupEndTime;

@end

/**
 * Entry point to expo-updates in Expo Go and legacy standalone builds. Fulfills many of the
 * purposes of EXUpdatesAppController along with serving as an interface to the rest of the ExpoKit
 * kernel.
 *
 * Dynamically generates a configuration object with the correct scope key, and then, like
 * EXUpdatesAppController, delegates to an instance of EXUpdatesAppLoaderTask to start the process
 * of loading and launching an update, and responds appropriately depending on the callbacks that
 * are invoked.
 *
 * Multiple instances of EXAppLoaderExpoUpdates can exist at a time; instances are retained by
 * EXKernelAppRegistry (through EXKernelAppRecord).
 */
@implementation EXAppLoaderExpoUpdates

@synthesize manifestUrl = _manifestUrl;
@synthesize bundle = _bundle;
@synthesize remoteUpdateStatus = _remoteUpdateStatus;
@synthesize shouldShowRemoteUpdateStatus = _shouldShowRemoteUpdateStatus;
@synthesize config = _config;
@synthesize logger = _logger;
@synthesize selectionPolicy = _selectionPolicy;
@synthesize appLauncher = _appLauncher;
@synthesize isUpToDate = _isUpToDate;

- (instancetype)initWithManifestUrl:(NSURL *)url
{
  if (self = [super init]) {
    _logger = [[EXUpdatesLogger alloc] init];
    _manifestUrl = url;
    _httpManifestUrl = [EXAppLoaderExpoUpdates _httpUrlFromManifestUrl:_manifestUrl];
    _appLoaderQueue = dispatch_queue_create("host.exp.exponent.LoaderQueue", DISPATCH_QUEUE_SERIAL);
  }
  return self;
}

#pragma mark - getters and lifecycle

- (void)_reset
{
  _confirmedManifest = nil;
  _optimisticManifest = nil;
  _bundle = nil;
  _config = nil;
  _selectionPolicy = nil;
  _appLauncher = nil;
  _error = nil;
  _shouldUseCacheOnly = NO;
  _remoteUpdateStatus = kEXAppLoaderRemoteUpdateStatusChecking;
  _shouldShowRemoteUpdateStatus = YES;
  _isUpToDate = NO;
  _isLoadingDevelopmentJavaScriptResource = NO;
  _startupStartTime = nil;
  _startupEndTime = nil;
}

- (EXAppLoaderStatus)status
{
  if (_error) {
    return kEXAppLoaderStatusError;
  } else if (_bundle) {
    return kEXAppLoaderStatusHasManifestAndBundle;
  } else if (_optimisticManifest) {
    return kEXAppLoaderStatusHasManifest;
  }
  return kEXAppLoaderStatusNew;
}

- (nullable EXManifestsManifest *)manifest
{
  if (_confirmedManifest) {
    return _confirmedManifest;
  }
  if (_optimisticManifest) {
    return _optimisticManifest;
  }
  return nil;
}

- (nullable NSData *)bundle
{
  if (_bundle) {
    return _bundle;
  }
  return nil;
}

- (void)forceBundleReload
{
  if (self.status == kEXAppLoaderStatusNew) {
    @throw [NSException exceptionWithName:NSInternalInconsistencyException
                                   reason:@"Tried to load a bundle from an AppLoader with no manifest."
                                 userInfo:@{}];
  }
  NSAssert([self supportsBundleReload], @"Tried to force a bundle reload on a non-development bundle");
  if (self.isLoadingDevelopmentJavaScriptResource) {
    // prevent multiple simultaneous fetches from the development server.
    // this can happen when reloading a bundle with remote debugging enabled;
    // RN requests the bundle multiple times for some reason.
    // TODO: fix inside of RN
    return;
  }
  // Drop the bundle we already hold so `status` reports `kEXAppLoaderStatusHasManifest` until the
  // new one arrives. Otherwise the app manager sees `kEXAppLoaderStatusHasManifestAndBundle`,
  // finishes the reload with the old bundle, and the app runs one reload behind the dev server.
  _bundle = nil;
  [self _loadDevelopmentJavaScriptResource];
}

- (BOOL)supportsBundleReload
{
  if (_optimisticManifest) {
    return _optimisticManifest.isUsingDeveloperTool;
  }
  return NO;
}

#pragma mark - public

- (void)request
{
  [self _reset];
  if (_manifestUrl) {
    [self _beginRequest];
  }
}

- (void)requestFromCache
{
  [self _reset];
  _shouldUseCacheOnly = YES;
  if (_manifestUrl) {
    [self _beginRequest];
  }
}

- (nullable NSNumber *)launchDuration
{
  if (!_startupStartTime || !_startupEndTime) {
    return nil;
  }

  return @([_startupEndTime timeIntervalSinceDate:_startupStartTime] * 1000);
}

#pragma mark - EXUpdatesAppLoaderTaskDelegate

- (BOOL)appLoaderTask:(EXUpdatesAppLoaderTask *)appLoaderTask didLoadCachedUpdate:(EXUpdatesUpdate *)update
{
  [self _setShouldShowRemoteUpdateStatus:update.manifest];
  // if cached manifest was dev mode, or a previous run of this app failed due to a loading error, we want to make sure to check for remote updates
  if (update.manifest.isUsingDeveloperTool || [[EXKernel sharedInstance].serviceRegistry.errorRecoveryManager scopeKeyIsRecoveringFromError:update.manifest.scopeKey]) {
    return NO;
  }
  return YES;
}

- (void)appLoaderTask:(EXUpdatesAppLoaderTask *)appLoaderTask didStartLoadingUpdate:(nullable EXUpdatesUpdate *)update
{
  // expo-cli does not always respect our SDK version headers and respond with a compatible update or an error
  // so we need to check the compatibility here
  EXManifestResource *manifestResource = [[EXManifestResource alloc] initWithManifestUrl:_httpManifestUrl originalUrl:_manifestUrl];
  NSError *manifestCompatibilityError = [manifestResource verifyManifestSdkVersion:update.manifest];
  if (manifestCompatibilityError) {
    _error = manifestCompatibilityError;
    if (self.delegate) {
      [self.delegate appLoader:self didFailWithError:_error];
      return;
    }
  }

  // Require the CLI user to be signed in and match the Expo Go user (physical devices only).
  // Only enforced for dev-server manifests — published updates don't include
  // expoGo.username and are validated server-side.
#if !TARGET_OS_SIMULATOR
  BOOL isDevServer = update.manifest.isUsingDeveloperTool;
  NSString *manifestUsername = [update.manifest expoGoUsername];
  NSString *expoGoUsername = [[ExpoGoHomeBridge shared] authenticatedUsername];
  if (isDevServer && (manifestUsername == nil || [manifestUsername length] == 0)) {
    NSString *message;
    if (expoGoUsername != nil && [expoGoUsername length] > 0) {
      message = [NSString stringWithFormat:
        @"You're signed in to Expo Go as \"%@\", but not signed in to Expo CLI. Run \"npx expo login\" on your computer to sign in to Expo CLI as \"%@\" so you can open this project.",
        expoGoUsername, expoGoUsername];
    } else {
      message = @"You need to be signed in to Expo Go and Expo CLI to open your project. Run \"npx expo login\" on your computer to sign in with Expo CLI.";
    }
    _error = [NSError errorWithDomain:@"EXAppLoader"
                                 code:1026
                             userInfo:@{NSLocalizedDescriptionKey: message,
                                        EXShowTryAgainButtonKey: @YES}];
    if (self.delegate) { [self.delegate appLoader:self didFailWithError:_error]; }
    return;
  }
  if (isDevServer && (expoGoUsername == nil || ![manifestUsername isEqualToString:expoGoUsername])) {
    // _manifestUrl is what createNewApp was given, so it matches the key the linking manager set.
    BOOL hasPendingDeviceAuth = [[EXPendingDeviceLogin shared] hasPendingForProjectURL:_manifestUrl];
    NSURL *verificationURI = [[EXPendingDeviceLogin shared] verificationURIForProjectURL:_manifestUrl];
    NSString *message;
    if (hasPendingDeviceAuth) {
      // The QR asked for a sign in, so the account can be switched here rather than on a computer.
      NSString *codeSentence = verificationURI.host
        ? [NSString stringWithFormat:@"Expo Go will show you a code to enter at %@, then tap Try Again.", verificationURI.host]
        : @"Expo Go will show you a code and where to enter it, then tap Try Again.";
      if (expoGoUsername != nil && [expoGoUsername length] > 0) {
        message = [NSString stringWithFormat:
          @"This project belongs to \"%@\", and you're signed in to Expo Go as \"%@\". Sign in as \"%@\" to open it. %@",
          manifestUsername, expoGoUsername, manifestUsername, codeSentence];
      } else {
        message = [NSString stringWithFormat:
          @"This project belongs to \"%@\", and you're not signed in to Expo Go. Sign in as \"%@\" to open it. %@",
          manifestUsername, manifestUsername, codeSentence];
      }
      [[ExpoGoHomeBridge shared] offerDeviceLoginWithVerificationURI:verificationURI];
    } else if (expoGoUsername == nil || [expoGoUsername length] == 0) {
      message = [NSString stringWithFormat:
        @"You're signed in to Expo CLI as \"%@\", but not signed in to Expo Go. Sign in to Expo Go as \"%@\" to open this project.",
        manifestUsername, manifestUsername];
    } else {
      message = [NSString stringWithFormat:
        @"You're signed in to Expo CLI as \"%@\" and to Expo Go as \"%@\" — these accounts need to match to open this project.",
        manifestUsername, expoGoUsername];
    }
    NSMutableDictionary *userInfo = [@{NSLocalizedDescriptionKey: message,
                                       EXShowTryAgainButtonKey: @YES} mutableCopy];
    if (!hasPendingDeviceAuth) {
      userInfo[EXAccountMismatchUsernameKey] = manifestUsername;
    }
    _error = [NSError errorWithDomain:@"EXAppLoader" code:1027 userInfo:userInfo];
    if (self.delegate) { [self.delegate appLoader:self didFailWithError:_error]; }
    return;
  }
#endif

  _remoteUpdateStatus = kEXAppLoaderRemoteUpdateStatusDownloading;
  [self _setShouldShowRemoteUpdateStatus:update.manifest];
  EXManifestsManifest *processedManifest = [self _processManifestOfUpdate:update];
  if (processedManifest == nil) {
    return;
  }
  [self _setOptimisticManifest:processedManifest];
}

- (void)appLoaderTask:(EXUpdatesAppLoaderTask *)appLoaderTask didFinishWithLauncher:(id<EXUpdatesAppLauncher>)launcher isUpToDate:(BOOL)isUpToDate
{
  if (_error) {
    return;
  }

  _startupEndTime = [NSDate now];

  if (!_optimisticManifest) {
    EXManifestsManifest *processedManifest = [self _processManifestOfUpdate:launcher.launchedUpdate];
    if (processedManifest == nil) {
      return;
    }
    [self _setOptimisticManifest:processedManifest];
  }
  _isUpToDate = isUpToDate;
  _appLauncher = launcher;
  if (launcher.launchedUpdate.manifest.isUsingDeveloperTool) {
    // in dev mode, we need to set an optimistic manifest but nothing else
    return;
  }
  _confirmedManifest = [self _processManifestOfUpdate:launcher.launchedUpdate];
  if (_confirmedManifest == nil) {
    return;
  }
  _bundle = [NSData dataWithContentsOfURL:launcher.launchAssetUrl];
  BOOL isEasUpdate = isEASUpdateHost(_httpManifestUrl.host);
  if (!isEasUpdate && [EXAppLoaderExpoUpdates isHermesBundle:_bundle]) {
    EXManifestResource *manifestResource = [[EXManifestResource alloc] initWithManifestUrl:_httpManifestUrl originalUrl:_manifestUrl];
    _error = [manifestResource formatError:[NSError errorWithDomain:EXRuntimeErrorDomain code:0 userInfo:@{
      @"errorCode": @"EXPERIENCE_HERMES_BUNDLE_NOT_SUPPORTED",
    }]];
    if (self.delegate) {
      [self.delegate appLoader:self didFailWithError:_error];
    }
    return;
  }

  NSString *scopeKey = _confirmedManifest.scopeKey;
  NSData *interceptor = scopeKey ? [EXPatchedBundleRegistry interceptorForScopeKey:scopeKey] : nil;
  if (interceptor && _bundle) {
    NSMutableData *patched = [NSMutableData dataWithCapacity:interceptor.length + _bundle.length];
    [patched appendData:interceptor];
    [patched appendData:_bundle];
    _bundle = patched;
  }
  if (self.delegate) {
    [self.delegate appLoader:self didFinishLoadingManifest:_confirmedManifest bundle:_bundle];
  }
}

- (void)appLoaderTask:(EXUpdatesAppLoaderTask *)appLoaderTask didFinishWithError:(NSError *)error
{
  if (!_error) {
    _error = error;
    _startupEndTime = [NSDate now];

    // if the error payload conforms to the error protocol, we can parse it and display
    // a slightly nicer error message to the user
    id errorJson = [NSJSONSerialization JSONObjectWithData:[error.localizedDescription dataUsingEncoding:NSUTF8StringEncoding] options:kNilOptions error:nil];
    if (errorJson && [errorJson isKindOfClass:[NSDictionary class]]) {
      EXManifestResource *manifestResource = [[EXManifestResource alloc] initWithManifestUrl:_httpManifestUrl originalUrl:_manifestUrl];
      _error = [manifestResource formatError:[NSError errorWithDomain:EXNetworkErrorDomain code:error.code userInfo:errorJson]];
    }

    if (self.delegate) {
      [self.delegate appLoader:self didFailWithError:_error];
    }
  }
}

- (void)appLoaderTask:(EXUpdatesAppLoaderTask *)appLoaderTask didFinishBackgroundUpdateWithStatus:(EXUpdatesBackgroundUpdateStatus)status update:(nullable EXUpdatesUpdate *)update error:(nullable NSError *)error
{
  if (self.delegate) {
    [self.delegate appLoader:self didResolveUpdatedBundleWithManifest:update.manifest isFromCache:(status == EXUpdatesBackgroundUpdateStatusNoUpdateAvailable) error:error];
  }
}

- (void)appLoaderTaskDidFinishAllLoading:(EXUpdatesAppLoaderTask *)appLoaderTask {}

#pragma mark - internal

+ (BOOL)isHermesBundle:(NSData *)bundle
{
  // https://github.com/facebook/hermes/blob/ae8554141cd3d3f64eb98d70c97112fcc6143d34/include/hermes/BCGen/HBC/BytecodeFileFormat.h#L26-L27
  static const uint8_t kHermesMagic[] = { 0xc6, 0x1f, 0xbc, 0x03, 0xc1, 0x03, 0x19, 0x1f };
  if (bundle.length < sizeof(kHermesMagic)) {
    return NO;
  }
  return memcmp(bundle.bytes, kHermesMagic, sizeof(kHermesMagic)) == 0;
}

+ (NSURL *)_httpUrlFromManifestUrl:(NSURL *)url
{
  NSURLComponents *components = [NSURLComponents componentsWithURL:url resolvingAgainstBaseURL:YES];
  // if scheme is exps or https, use https. Else default to http
  if (components.scheme && ([components.scheme isEqualToString:@"exps"] || [components.scheme isEqualToString:@"https"])){
    components.scheme = @"https";
  } else {
    components.scheme = @"http";
  }
  NSMutableString *path = [((components.path) ? components.path : @"") mutableCopy];
  path = [[EXKernelLinkingManager stringByRemovingDeepLink:path] mutableCopy];
  components.path = path;
  return [components URL];
}

- (BOOL)_initializeDatabase
{
  EXUpdatesDatabaseManager *updatesDatabaseManager = [EXKernel sharedInstance].serviceRegistry.updatesDatabaseManager;
  BOOL success = updatesDatabaseManager.isDatabaseOpen;
  if (!updatesDatabaseManager.isDatabaseOpen) {
    success = [updatesDatabaseManager openDatabase];
  }

  if (!success) {
    _error = updatesDatabaseManager.error;
    if (self.delegate) {
      [self.delegate appLoader:self didFailWithError:_error];
    }
    return NO;
  } else {
    return YES;
  }
}

- (void)_beginRequest
{
  _startupStartTime = [NSDate now];

  // Check if we should use the embedded Snack runtime
  if ([self _shouldUseEmbeddedSnackRuntime]) {
    [self _loadEmbeddedSnackRuntime];
    return;
  }

  if (![self _initializeDatabase]) {
    return;
  }
  [self _startLoaderTask];
}

- (BOOL)_isSnackUrl
{
  NSString *urlString = _httpManifestUrl.absoluteString;
  return [urlString containsString:kSnackRuntimeProjectId];
}

- (BOOL)_shouldUseEmbeddedSnackRuntime
{
  if (![self _isSnackUrl]) {
    return NO;
  }

  return [EXBuildConstants sharedInstance].useEmbeddedSnackRuntime;
}

- (void)_loadEmbeddedSnackRuntime
{
  _shouldShowRemoteUpdateStatus = NO;

  // Load the embedded manifest.json
  NSString *manifestPath = [[NSBundle mainBundle] pathForResource:@"manifest" ofType:@"json" inDirectory:@"SnackRuntime"];
  if (!manifestPath) {
    _error = [NSError errorWithDomain:@"EXAppLoader"
                                 code:1000
                             userInfo:@{NSLocalizedDescriptionKey: @"Embedded Snack runtime manifest not found"}];
    if (self.delegate) {
      [self.delegate appLoader:self didFailWithError:_error];
    }
    return;
  }

  NSData *manifestData = [NSData dataWithContentsOfFile:manifestPath];
  if (!manifestData) {
    _error = [NSError errorWithDomain:@"EXAppLoader"
                                 code:1001
                             userInfo:@{NSLocalizedDescriptionKey: @"Failed to read embedded Snack runtime manifest"}];
    if (self.delegate) {
      [self.delegate appLoader:self didFailWithError:_error];
    }
    return;
  }

  NSError *jsonError;
  NSMutableDictionary *manifestJson = [[NSJSONSerialization JSONObjectWithData:manifestData options:NSJSONReadingMutableContainers error:&jsonError] mutableCopy];
  if (jsonError || !manifestJson) {
    _error = [NSError errorWithDomain:@"EXAppLoader"
                                 code:1002
                             userInfo:@{NSLocalizedDescriptionKey: @"Failed to parse embedded Snack runtime manifest"}];
    if (self.delegate) {
      [self.delegate appLoader:self didFailWithError:_error];
    }
    return;
  }

  // Load the bundle
  NSString *bundlePath = [[NSBundle mainBundle] pathForResource:@"snack-runtime" ofType:@"hbc" inDirectory:@"SnackRuntime"];
  if (!bundlePath) {
    _error = [NSError errorWithDomain:@"EXAppLoader"
                                 code:1003
                             userInfo:@{NSLocalizedDescriptionKey: @"Embedded Snack runtime bundle not found"}];
    if (self.delegate) {
      [self.delegate appLoader:self didFailWithError:_error];
    }
    return;
  }

  NSData *bundleData = [NSData dataWithContentsOfFile:bundlePath];
  if (!bundleData) {
    _error = [NSError errorWithDomain:@"EXAppLoader"
                                 code:1004
                             userInfo:@{NSLocalizedDescriptionKey: @"Failed to read embedded Snack runtime bundle"}];
    if (self.delegate) {
      [self.delegate appLoader:self didFailWithError:_error];
    }
    return;
  }

  // Update launchAsset.url to point to the actual local file path
  // ExpoUpdatesManifest.bundleUrl() reads from launchAsset.url
  NSURL *bundleUrl = [NSURL fileURLWithPath:bundlePath];
  NSMutableDictionary *launchAsset = [manifestJson[@"launchAsset"] mutableCopy] ?: [NSMutableDictionary new];
  launchAsset[@"url"] = bundleUrl.absoluteString;
  manifestJson[@"launchAsset"] = launchAsset;

  // Add required fields if not present
  if (!manifestJson[@"scopeKey"]) {
    manifestJson[@"scopeKey"] = [NSString stringWithFormat:@"@snack/embedded-%@", [EXVersions sharedInstance].sdkVersion];
  }
  if (!manifestJson[@"isVerified"]) {
    manifestJson[@"isVerified"] = @YES;
  }

  // Ensure extra.expoClient exists for SDK version detection
  NSMutableDictionary *extra = [manifestJson[@"extra"] mutableCopy] ?: [NSMutableDictionary new];
  NSMutableDictionary *expoClient = [extra[@"expoClient"] mutableCopy] ?: [NSMutableDictionary new];
  if (!expoClient[@"sdkVersion"]) {
    expoClient[@"sdkVersion"] = [EXVersions sharedInstance].sdkVersion;
  }
  if (!expoClient[@"name"]) {
    expoClient[@"name"] = @"Snack";
  }
  if (!expoClient[@"slug"]) {
    expoClient[@"slug"] = @"snack";
  }
  extra[@"expoClient"] = expoClient;
  extra[@"scopeKey"] = manifestJson[@"scopeKey"];
  manifestJson[@"extra"] = extra;

  EXManifestsManifest *manifest = [EXManifestsManifestFactory manifestForManifestJSON:manifestJson];

  // Create launcher with asset files map for JS to resolve embedded assets
  EXEmbeddedSnackLauncher *launcher = [[EXEmbeddedSnackLauncher alloc] initWithManifestJson:manifestJson bundleUrl:bundleUrl];
  _appLauncher = launcher;

  _startupEndTime = [NSDate now];
  _optimisticManifest = manifest;
  _confirmedManifest = manifest;
  _bundle = bundleData;
  _isUpToDate = YES;

  if (self.delegate) {
    [self.delegate appLoader:self didLoadOptimisticManifest:_optimisticManifest];
    [self.delegate appLoader:self didFinishLoadingManifest:_confirmedManifest bundle:_bundle];
  }
}

- (void)_startLoaderTask
{
  BOOL shouldCheckOnLaunch;
  NSNumber *launchWaitMs;
  if (_shouldUseCacheOnly) {
    shouldCheckOnLaunch = NO;
    launchWaitMs = @(0);
  } else {
    shouldCheckOnLaunch = YES;
    launchWaitMs = @(60000);
  }

  NSURL *httpManifestUrl = [[self class] _httpUrlFromManifestUrl:_manifestUrl];
  // expo-updates loads a stored update again when its request headers differ from the current ones, so a new challenge
  // in each request would make every EAS update look new. Projects on EAS Update have an owner and need no challenge.
  NSString *anonymousScopeKeyChallenge = isEASUpdateHost(httpManifestUrl.host) ? nil : [EXAnonymousScopeKey createChallenge];

  NSMutableDictionary *updatesConfig = [[NSMutableDictionary alloc] initWithDictionary:@{
    EXUpdatesConfig.EXUpdatesConfigUpdateUrlKey: httpManifestUrl.absoluteString,
    EXUpdatesConfig.EXUpdatesConfigScopeKeyKey: httpManifestUrl.absoluteString,
    EXUpdatesConfig.EXUpdatesConfigHasEmbeddedUpdateKey: @NO,
    EXUpdatesConfig.EXUpdatesConfigEnabledKey: @YES,
    EXUpdatesConfig.EXUpdatesConfigLaunchWaitMsKey: launchWaitMs,
    EXUpdatesConfig.EXUpdatesConfigCheckOnLaunchKey: shouldCheckOnLaunch ? EXUpdatesConfig.EXUpdatesConfigCheckOnLaunchValueAlways : EXUpdatesConfig.EXUpdatesConfigCheckOnLaunchValueNever,
    EXUpdatesConfig.EXUpdatesConfigRequestHeadersKey: [self _requestHeadersWithAnonymousScopeKeyChallenge:anonymousScopeKeyChallenge],
    EXUpdatesConfig.EXUpdatesConfigRuntimeVersionKey: [NSString stringWithFormat:@"exposdk:%@", [EXVersions sharedInstance].sdkVersion],
  }];

  // in Expo Go, embed the Expo Root Certificate and get the Expo Go intermediate certificate and development certificates
  // from the multipart manifest response part

  NSString *expoRootCertPath = [[NSBundle mainBundle] pathForResource:@"expo-root" ofType:@"pem"];
  if (!expoRootCertPath) {
    @throw [NSException exceptionWithName:NSInternalInconsistencyException
                                   reason:@"No expo-root certificate found in bundle"
                                 userInfo:@{}];
  }

  NSError *error;
  NSString *expoRootCert = [NSString stringWithContentsOfFile:expoRootCertPath encoding:NSUTF8StringEncoding error:&error];
  if (error) {
    expoRootCert = nil;
  }
  if (!expoRootCert) {
    @throw [NSException exceptionWithName:NSInternalInconsistencyException
                                   reason:@"Error reading expo-root certificate from bundle"
                                 userInfo:@{ @"underlyingError": error.localizedDescription }];
  }

  updatesConfig[EXUpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey] = expoRootCert;
  updatesConfig[EXUpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey] = @{
    @"keyid": @"expo-root",
    @"alg": @"rsa-v1_5-sha256",
  };
  updatesConfig[EXUpdatesConfig.EXUpdatesConfigCodeSigningIncludeManifestResponseCertificateChainKey] = @YES;
  updatesConfig[EXUpdatesConfig.EXUpdatesConfigCodeSigningAllowUnsignedManifestsKey] = @YES;

  // in Expo Go, ignore directives in manifest responses and require a manifest. the current directives
  // (no update available, roll back) don't have any practical use outside of standalone apps
  updatesConfig[EXUpdatesConfig.EXUpdatesConfigEnableExpoUpdatesProtocolV0CompatibilityModeKey] = @YES;

  NSError *configError;
  _config = [EXUpdatesConfig configFromDictionary:updatesConfig error:&configError];
  if (configError) {
    @throw [NSException exceptionWithName:NSInternalInconsistencyException
                                   reason:@"Error creating updates config"
                                 userInfo:@{ @"underlyingError": configError.localizedDescription }];
  }

  EXUpdatesDatabaseManager *updatesDatabaseManager = [EXKernel sharedInstance].serviceRegistry.updatesDatabaseManager;

  NSArray *sdkVersions = @[
    [EXVersions sharedInstance].sdkVersion,
    [NSString stringWithFormat:@"exposdk:%@", [EXVersions sharedInstance].sdkVersion],
    @"UNVERSIONED",
    @"exposdk:UNVERSIONED"
  ];
  _selectionPolicy = [[EXUpdatesSelectionPolicy alloc]
                      initWithLauncherSelectionPolicy:[[EXExpoGoLauncherSelectionPolicyFilterAware alloc] initWithSdkVersions:sdkVersions]
                      loaderSelectionPolicy:[[EXUpdatesLoaderSelectionPolicyFilterAware alloc] initWithConfig:_config]
                      reaperSelectionPolicy:[EXUpdatesReaperSelectionPolicyDevelopmentClient new]];

  EXUpdatesAppLoaderTask *loaderTask = [[EXUpdatesAppLoaderTask alloc] initWithConfig:_config
                                                                             database:updatesDatabaseManager.database
                                                                            directory:updatesDatabaseManager.updatesDirectory
                                                                      selectionPolicy:_selectionPolicy
                                                                        delegateQueue:_appLoaderQueue
                                                                               logger:_logger];
  loaderTask.delegate = self;
  [loaderTask start];
}

- (void)_runReaper
{
  if (_appLauncher.launchedUpdate) {
    EXUpdatesDatabaseManager *updatesDatabaseManager = [EXKernel sharedInstance].serviceRegistry.updatesDatabaseManager;
    [EXUpdatesReaper reapUnusedUpdatesWithConfig:_config
                                        database:updatesDatabaseManager.database
                                       directory:updatesDatabaseManager.updatesDirectory
                                 selectionPolicy:_selectionPolicy
                                  launchedUpdate:_appLauncher.launchedUpdate
                                          logger:_logger];
  }
}

- (void)_setOptimisticManifest:(EXManifestsManifest *)manifest
{
  _optimisticManifest = manifest;
  if (self.delegate) {
    [self.delegate appLoader:self didLoadOptimisticManifest:_optimisticManifest];
  }
}

- (void)_setShouldShowRemoteUpdateStatus:(EXManifestsManifest *)manifest
{
  // we don't want to show the cached experience alert when Updates.reloadAsync() is called
  if (_shouldUseCacheOnly) {
    _shouldShowRemoteUpdateStatus = NO;
    return;
  }

  if (manifest) {
    if (manifest.isDevelopmentSilentLaunch) {
      _shouldShowRemoteUpdateStatus = NO;
      return;
    }
  }
  _shouldShowRemoteUpdateStatus = YES;
}

- (void)_loadDevelopmentJavaScriptResource
{
  _isLoadingDevelopmentJavaScriptResource = YES;
  EXAppFetcher *appFetcher = [[EXAppFetcher alloc] initWithAppLoader:self];
  [appFetcher fetchJSBundleWithManifest:self.optimisticManifest cacheBehavior:EXCachedResourceNoCache timeoutInterval:kEXJSBundleTimeout progress:^(EXLoadingProgress *progress) {
    if (self.delegate) {
      [self.delegate appLoader:self didLoadBundleWithProgress:progress];
    }
  } success:^(NSData *bundle) {
    if ([EXAppLoaderExpoUpdates isHermesBundle:bundle]) {
      EXManifestResource *manifestResource = [[EXManifestResource alloc] initWithManifestUrl:self.httpManifestUrl originalUrl:self.manifestUrl];
      NSError *hermesError = [manifestResource formatError:[NSError errorWithDomain:EXRuntimeErrorDomain code:0 userInfo:@{
        @"errorCode": @"EXPERIENCE_HERMES_BUNDLE_NOT_SUPPORTED",
      }]];
      self.error = hermesError;
      self.isLoadingDevelopmentJavaScriptResource = NO;
      if (self.delegate) {
        [self.delegate appLoader:self didFailWithError:hermesError];
      }
      return;
    }
    self.isUpToDate = YES;
    self.bundle = bundle;
    self.isLoadingDevelopmentJavaScriptResource = NO;
    if (self.delegate) {
      [self.delegate appLoader:self didFinishLoadingManifest:self.optimisticManifest bundle:self.bundle];
    }
  } error:^(NSError *error) {
    self.error = error;
    self.isLoadingDevelopmentJavaScriptResource = NO;
    if (self.delegate) {
      [self.delegate appLoader:self didFailWithError:error];
    }
  }];
}

# pragma mark - manifest processing

- (nullable EXManifestsManifest *)_processManifestOfUpdate:(EXUpdatesUpdate *)update
{
  EXManifestsManifest *manifest = update.manifest;
  @try {
    if (![EXAppLoaderExpoUpdates _isScopeKeySafeAsPath:manifest.scopeKey]) {
      NSString *message = [NSString stringWithFormat:@"Expo Go could not open this project because its scope key \"%@\" is longer than %lu characters, has a control character, or is not a plain folder path, for example because it has an empty, \".\" or \"..\" path component. "
                           "Expo Go uses the scope key as a folder name, so this key could point outside the project's own folder. "
                           "Use a scope key of the form \"@owner/slug\".", manifest.scopeKey, (unsigned long)kScopeKeyMaxLength];
      return [self _failToProcessManifestWithMessage:message code:1028];
    }

    // expo-updates keeps the headers of the request that downloaded the update, so this is the challenge of that request.
    NSString *anonymousScopeKeyChallenge = update.requestHeaders[EXAnonymousScopeKey.challengeHeader];
    if ([EXAnonymousScopeKey isClaimedBy:manifest] &&
        ![EXAnonymousScopeKey isProvenBy:manifest challenge:anonymousScopeKeyChallenge manifestUrl:_httpManifestUrl]) {
      NSString *message = [NSString stringWithFormat:@"Expo Go could not open this project because the signature of its scope key \"%@\" is missing or not valid. "
                           "Expo Go gives a project without an owner its own storage only when the development server signs the manifest for this request. "
                           "Restart the development server with the latest version of Expo CLI, and open the project from the URL that it shows.", manifest.scopeKey];
      return [self _failToProcessManifestWithMessage:message code:1029];
    }

    NSMutableDictionary *mutableManifest = [manifest.rawManifestJSON mutableCopy];

    // set verified to false by default
    if (!mutableManifest[@"isVerified"]) {
      mutableManifest[@"isVerified"] = @(NO);
    }

    // if the app bypassed verification, the manifest is scoped to a random anonymous scope key,
    // or the dev server proved its anonymous scope key above, automatically verify it
    if (![mutableManifest[@"isVerified"] boolValue] &&
        ([EXAppLoaderExpoUpdates _isAnonymousExperience:manifest] || [EXAnonymousScopeKey isClaimedBy:manifest])) {
      mutableManifest[@"isVerified"] = @(YES);
    }

    // when the manifest is not verified at this point, make the scope key a salted and hashed version of the claimed scope key
    if (![mutableManifest[@"isVerified"] boolValue]) {
      NSString *currentScopeKeyAndSaltToHash = [NSString stringWithFormat:@"unverified-%@", manifest.scopeKey];
      NSString *currentScopeKeyHash = [currentScopeKeyAndSaltToHash hexEncodedSHA256];
      NSString *newScopeKey = [NSString stringWithFormat:@"%@-%@", currentScopeKeyAndSaltToHash, currentScopeKeyHash];
      if ([manifest isKindOfClass:EXManifestsExpoUpdatesManifest.class]) {
        NSDictionary *extra = mutableManifest[@"extra"] ?: @{};
        NSMutableDictionary *mutableExtra = [extra mutableCopy];
        mutableExtra[@"scopeKey"] = newScopeKey;
        mutableManifest[@"extra"] = mutableExtra;
      } else {
        mutableManifest[@"scopeKey"] = newScopeKey;
        mutableManifest[@"id"] = newScopeKey;
      }
    }

    return [EXManifestsManifestFactory manifestForManifestJSON:[mutableManifest copy]];
  }
  @catch (NSException *exception) {
    // Catch parsing errors related to invalid or unexpected manifest properties. For example, if a manifest
    // is missing the `id` property, it'll raise an exception which we want to forward to the user so they
    // can adjust their manifest JSON accordingly.
    _error = [NSError errorWithDomain:@"ExpoParsingManifest"
                                             code:1025
                                         userInfo:@{NSLocalizedDescriptionKey: [@"Failed to parse manifest JSON: " stringByAppendingString:exception.reason] }];
    if (self.delegate) {
      [self.delegate appLoader:self didFailWithError:_error];
    }
  }
  return nil;
}

- (nullable EXManifestsManifest *)_failToProcessManifestWithMessage:(NSString *)message code:(NSInteger)code
{
  _error = [NSError errorWithDomain:@"ExpoParsingManifest" code:code userInfo:@{NSLocalizedDescriptionKey: message}];
  if (self.delegate) {
    [self.delegate appLoader:self didFailWithError:_error];
  }
  return nil;
}

+ (BOOL)_isAnonymousExperience:(EXManifestsManifest *)manifest
{
  return [manifest.scopeKey hasPrefix:@"@anonymous/"];
}

+ (BOOL)_isScopeKeySafeAsPath:(NSString *)scopeKey
{
  NSCharacterSet *asciiControlCharacters = [NSCharacterSet characterSetWithRange:NSMakeRange(0, 0x20)];
  if (scopeKey.length > kScopeKeyMaxLength || [scopeKey rangeOfCharacterFromSet:asciiControlCharacters].location != NSNotFound) {
    return NO;
  }
  // `EXReactAppManager` builds the scoped folders with `stringByAppendingPathComponent:` and `stringByStandardizingPath`.
  // Accept the key only when they give exactly "<folder>/<scope key>". A component check is not enough: for example,
  // `componentsSeparatedByString:` does not split at a "/" that a combining character follows, but the path functions do.
  NSString *folder = @"/ExponentExperienceData";
  NSString *scopedFolder = [[folder stringByAppendingPathComponent:scopeKey] stringByStandardizingPath];
  return [scopedFolder isEqualToString:[NSString stringWithFormat:@"%@/%@", folder, scopeKey]];
}

#pragma mark - headers

- (NSDictionary *)_requestHeadersWithAnonymousScopeKeyChallenge:(nullable NSString *)anonymousScopeKeyChallenge
{
  NSDictionary *requestHeaders = @{
      @"Exponent-SDK-Version": [self _sdkVersions],
      @"Exponent-Accept-Signature": @"true",
      @"Exponent-Platform": @"ios",
      @"Exponent-Version": [[NSBundle mainBundle] objectForInfoDictionaryKey:@"CFBundleShortVersionString"],
      @"Expo-Client-Environment": [self _clientEnvironment],
      @"Expo-Updates-Environment": [self _clientEnvironment],
      @"User-Agent": [self _userAgentString],
      @"Expo-Client-Release-Type": [EXClientReleaseType clientReleaseType]
  };

  NSMutableDictionary *requestHeadersMutable = [requestHeaders mutableCopy];
  [requestHeadersMutable addEntriesFromDictionary:[self forwardedHeadersForURL:[[self class] _httpUrlFromManifestUrl:_manifestUrl]]];
  requestHeadersMutable[EXAnonymousScopeKey.challengeHeader] = anonymousScopeKeyChallenge;

  NSString *sessionSecret = [[EXSession sharedInstance] sessionSecret];
  if (sessionSecret) {
    requestHeadersMutable[@"Expo-Session"] = sessionSecret;
  }

  return requestHeadersMutable;
}

- (NSDictionary *)forwardedHeadersForURL:(NSURL *)url
{
  NSURLComponents *components = [NSURLComponents componentsWithURL:url resolvingAgainstBaseURL:NO];
  if (!components.host || !components.scheme) {
    return @{};
  }

  NSString *authority = components.port ? [NSString stringWithFormat:@"%@:%@", components.host, components.port] : components.host;
  NSMutableDictionary *headers = @{
    @"Forwarded": [NSString stringWithFormat:@"host=\"%@\";proto=%@", authority, components.scheme],
    @"X-Forwarded-Host": authority,
    @"X-Forwarded-Proto": components.scheme,
  }.mutableCopy;
  return headers;
}

- (NSString *)_userAgentString
{
  struct utsname systemInfo;
  uname(&systemInfo);
  NSString *deviceModel = [NSString stringWithCString:systemInfo.machine encoding:NSUTF8StringEncoding];
  return [NSString stringWithFormat:@"Exponent/%@ (%@; %@ %@; Scale/%.2f; %@)",
          [[NSBundle mainBundle] objectForInfoDictionaryKey:@"CFBundleShortVersionString"],
          deviceModel,
          [UIDevice currentDevice].systemName,
          [UIDevice currentDevice].systemVersion,
          [UIScreen mainScreen].scale,
          [NSLocale autoupdatingCurrentLocale].localeIdentifier];
}

- (NSString *)_clientEnvironment
{
  return @"EXPO_DEVICE";
#if TARGET_IPHONE_SIMULATOR
  return @"EXPO_SIMULATOR";
#endif
}

- (NSString *)_sdkVersions
{
  return [EXVersions sharedInstance].sdkVersion;
}

@end

NS_ASSUME_NONNULL_END
