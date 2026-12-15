// Copyright 2015-present 650 Industries. All rights reserved.

#import "EXAppState.h"
#import "EXDevSettings.h"
#import "EXDisabledDevLoadingView.h"
#import "EXExpoPerfMonitor.h"
#import "EXDisabledRedBox.h"
#import "EXVersionManagerObjC.h"
#import "EXTest.h"

#import <string.h>

#import <React/RCTAssert.h>
#import <React/RCTDevMenu.h>
#import <React/RCTDevSettings.h>
#import <React/RCTExceptionsManager.h>
#import <React/RCTBundleURLProvider.h>
#import <React/RCTLog.h>
#import <React/RCTRedBox.h>
#import <React/RCTPackagerConnection.h>
#import <React/RCTUtils.h>
#import <React/RCTDataRequestHandler.h>
#import <React/RCTFileRequestHandler.h>
#import <React/RCTHTTPRequestHandler.h>
#import <React/RCTNetworking.h>
#import <React/RCTLocalAssetImageLoader.h>
#import <React/RCTGIFImageDecoder.h>
#import <React/RCTImageLoader.h>
#import <React/RCTInspectorDevServerHelper.h>
#import <React/CoreModulesPlugins.h>
#import <React/RCTReloadCommand.h>

#import <ExpoModulesCore/EXModuleRegistryHolderReactModule.h>
#import <ReactCommon/RCTTurboModuleManager.h>


// When `use_frameworks!` is used, the generated Swift header is inside modules.
// Otherwise, it's available only locally with double-quoted imports.
#if __has_include(<EXManifests/EXManifests-Swift.h>)
#import <EXManifests/EXManifests-Swift.h>
#else
#import "EXManifests-Swift.h"
#endif

// Import 3rd party modules that need to be scoped.
#if __has_include(<RNCAsyncStorage/RNCAsyncStorage.h>)
#import <RNCAsyncStorage/RNCAsyncStorage.h>
#endif

#if __has_include(<RNCWebViewManager.h>)
#import <RNCWebViewManager.h>
#endif

#import "EXScopedModuleRegistry.h"
#import "EXScopedModuleRegistryAdapter.h"
#import "EXScopedModuleRegistryDelegate.h"

#import "Expo_Go-Swift.h"

#if TARGET_OS_MACCATALYST
#import <React/RCTAccessibilityManager.h>
#import <React/RCTDeviceInfo.h>

@interface RCTDeviceInfo (EXMacWindow)
// Private in React Native. It reads the dimensions again and sends `didUpdateDimensions` when they
// changed. React Native has no public way to say that the dimensions of a provider changed.
- (void)interfaceFrameDidChange;
@end

// `Dimensions` of a project on the Mac: the size that the Mac window gives the project. React Native
// measures the key window, which is another window while an alert shows, and as large as the Mac
// window then. The project's window is not that size either while Home shows in it.
static NSDictionary *EXMacProjectWindowDimensions(RCTDeviceInfo *deviceInfo)
{
  UIWindow *window = EXMacWindowController.shared.projectWindow;
  if (window == nil) {
    return nil;
  }
  RCTAccessibilityManager *accessibilityManager =
      (RCTAccessibilityManager *)[deviceInfo.moduleRegistry moduleForName:"AccessibilityManager"];
  NSNumber *fontScale = @(accessibilityManager ? accessibilityManager.multiplier : 1.0);
  UIScreen *screen = window.screen;
  NSNumber *scale = @(screen.scale);
  CGSize windowSize = EXMacWindowController.shared.projectSize;
  if (CGSizeEqualToSize(windowSize, CGSizeZero)) {
    // The Mac window has not laid out a project yet.
    windowSize = window.bounds.size;
  }
  CGSize screenSize = screen.bounds.size;
  return @{
    @"window" : @{@"width" : @(windowSize.width), @"height" : @(windowSize.height), @"scale" : scale, @"fontScale" : fontScale},
    @"screen" : @{@"width" : @(screenSize.width), @"height" : @(screenSize.height), @"scale" : scale, @"fontScale" : fontScale},
  };
}
#endif

RCT_EXTERN NSDictionary<NSString *, NSDictionary *> *EXGetScopedModuleClasses(void);
RCT_EXTERN void EXRegisterScopedModule(Class, ...);

@interface EXVersionManagerObjC ()

@property (nonatomic, strong) NSDictionary *params;
@property (nonatomic, strong) EXManifestsManifest *manifest;
@property (nonatomic, strong, nullable) EXVersionedNetworkInterceptor *networkInterceptor;

// Legacy
@property (nonatomic, strong) EXModuleRegistry *legacyModuleRegistry;

@end

@implementation EXVersionManagerObjC

/**
 * Uses a params dict since the internal workings may change over time, but we want to keep the interface the same.
 *  Expected params:
 *    NSDictionary *constants
 *    NSURL *initialUri
 *    @BOOL isDeveloper
 *    @BOOL isStandardDevMenuAllowed
 *    @EXTestEnvironment testEnvironment
 *    NSDictionary *services
 *
 * Kernel-only:
 *    EXKernel *kernel
 *    id exceptionsManagerDelegate
 */
- (nonnull instancetype)initWithParams:(nonnull NSDictionary *)params
                              manifest:(nonnull EXManifestsManifest *)manifest
                          fatalHandler:(void (^ _Nonnull)(NSError * _Nullable))fatalHandler
                           logFunction:(nonnull RCTLogFunction)logFunction
                          logThreshold:(RCTLogLevel)logThreshold
{
  if (self = [super init]) {
    _params = params;
    _manifest = manifest;
  }
  return self;
}

+ (void)load
{
  // Register scoped 3rd party modules. Some of them are separate pods that
  // don't have access to EXScopedModuleRegistry and so they can't register themselves.
#if __has_include(<RNCWebViewManager.h>)
  EXRegisterScopedModule([RNCWebViewManager class], EX_KERNEL_SERVICE_NONE, nil);
#endif
}

- (void)hostDidStart:(NSURL *)bundleURL
{
  if ([self _isDevModeEnabledForHost:bundleURL]) {
    RCTBundleURLProvider *settings = [RCTBundleURLProvider sharedSettings];
    settings.packagerScheme = ([bundleURL.scheme isEqualToString:@"https"] || [bundleURL.scheme isEqualToString:@"exps"]) ? @"https" : @"http";

    RCTInspectorPackagerConnection *inspectorPackagerConnection = [RCTInspectorDevServerHelper connectWithBundleURL:bundleURL];

    NSDictionary<NSString *, id> *buildProps = [self.manifest getPluginPropertiesWithPackageName:@"expo-build-properties"];
    NSNumber *enableNetworkInterceptor = [[buildProps objectForKey:@"ios"] objectForKey:@"unstable_networkInspector"];
    if (enableNetworkInterceptor == nil || [enableNetworkInterceptor boolValue] != NO) {
      self.networkInterceptor = [[EXVersionedNetworkInterceptor alloc] initWithBundleUrl:bundleURL];
    }
  }
}

- (void)hostFinishedLoading:(id)host
{
  // Override the "Reload" button from Redbox to reload the app from manifest
  // Keep in mind that it is possible this will return a EXDisabledRedBox
  RCTRedBox *redBox = (RCTRedBox *)[[host moduleRegistry] moduleForName:"RedBox"];
  [redBox setOverrideReloadAction:^{
    [[NSNotificationCenter defaultCenter] postNotificationName:@"EXReloadActiveAppRequest" object:nil];
  }];
}

- (void)invalidate {
  self.networkInterceptor = nil;
}

- (RCTDevSettings *) devSettings:(id)host {
  return (RCTDevSettings *)[self _moduleInstanceForHost:host named:@"DevSettings"];
}

#pragma mark - Dev menu

- (NSDictionary<NSString *, NSString *> *)devMenuItemsForHost:(id)host
{
  RCTDevSettings *devSettings = [self devSettings:host];
  BOOL isDevModeEnabled = YES;
  NSMutableDictionary *items = [NSMutableDictionary new];

  if (isDevModeEnabled) {
    items[@"dev-inspector"] = @{
      @"label": devSettings.isElementInspectorShown ? @"Hide Element Inspector" : @"Show Element Inspector",
      @"isEnabled": @YES
    };
  } else {
    items[@"dev-inspector"] = @{
      @"label": @"Element Inspector Unavailable",
      @"isEnabled": @NO
    };
  }

  items[@"dev-remote-debug"] = @{
    @"label": @"Open DevTools",
    @"isEnabled": @YES
  };

  if (devSettings.isHotLoadingAvailable && isDevModeEnabled) {
    items[@"dev-hmr"] = @{
      @"label": (devSettings.isHotLoadingEnabled) ? @"Disable Fast Refresh" : @"Enable Fast Refresh",
      @"isEnabled": @YES,
    };
  } else {
    items[@"dev-hmr"] =  @{
      @"label": @"Fast Refresh Unavailable",
      @"isEnabled": @NO,
      @"detail": @"Use the Reload button above to reload when in production mode. Switch back to development mode to use Fast Refresh."
    };
  }

  id perfMonitor = [self _moduleInstanceForHost:host named:@"PerfMonitor"];
  if (perfMonitor && isDevModeEnabled) {
    items[@"dev-perf-monitor"] = @{
      @"label": devSettings.isPerfMonitorShown ? @"Hide Performance Monitor" : @"Show Performance Monitor",
      @"isEnabled": @YES,
    };
  } else {
    items[@"dev-perf-monitor"] = @{
      @"label": @"Performance Monitor Unavailable",
      @"isEnabled": @NO,
    };
  }

  return items;
}

- (void)selectDevMenuItemWithKey:(NSString *)key host:(id)host bundleURL:(NSURL *)bundleURL
{
  RCTAssertMainQueue();
  RCTDevSettings *devSettings = [self devSettings:host];
  if ([key isEqualToString:@"dev-reload"]) {
    // bridge could be an RCTBridge of any version and we need to cast it since ARC needs to know
    // the return type
    RCTTriggerReloadCommandListeners(@"Dev menu - reload");
  } else if ([key isEqualToString:@"dev-remote-debug"]) {
    [RCTInspectorDevServerHelper openDebugger:bundleURL
                             withErrorMessage:@"Failed to open debugger. Please check that the dev server is running and reload the app."];
  } else if ([key isEqualToString:@"dev-profiler"]) {
    devSettings.isProfilingEnabled = !devSettings.isProfilingEnabled;
  } else if ([key isEqualToString:@"dev-hmr"]) {
    devSettings.isHotLoadingEnabled = !devSettings.isHotLoadingEnabled;
  } else if ([key isEqualToString:@"dev-inspector"]) {
    [devSettings toggleElementInspector];
  } else if ([key isEqualToString:@"dev-perf-monitor"]) {
    id perfMonitor = [self _moduleInstanceForHost:host named:@"PerfMonitor"];
    if (perfMonitor) {
      if (devSettings.isPerfMonitorShown) {
        [perfMonitor hide];
        devSettings.isPerfMonitorShown = NO;
      } else {
        [perfMonitor show];
        devSettings.isPerfMonitorShown = YES;
      }
    }
  }
}

- (void)showDevMenuForHost:(id)host
{
  RCTAssertMainQueue();
  id devMenu = [self _moduleInstanceForHost:host named:@"DevMenu"];
  if ([devMenu respondsToSelector:@selector(show)]) {
    [((RCTDevMenu *)devMenu) show];
  }
}

- (void)togglePerformanceMonitorForHost:(id)host
{
  RCTDevSettings *devSettings = [self devSettings:host];
  id perfMonitor = [self _moduleInstanceForHost:host named:@"PerfMonitor"];
  if (perfMonitor) {
    if (devSettings.isPerfMonitorShown) {
      [perfMonitor hide];
      devSettings.isPerfMonitorShown = NO;
    } else {
      [perfMonitor show];
      devSettings.isPerfMonitorShown = YES;
    }
  }
}

- (void)toggleElementInspectorForHost:(id)host
{
  RCTDevSettings *devSettings = [self devSettings:host];
  [devSettings toggleElementInspector];
}

#pragma mark - internal

- (BOOL)_isDevModeEnabledForHost:(NSURL *)bundleURL
{
  return ([RCTGetURLQueryParam(bundleURL, @"dev") boolValue] || _manifest.isDevelopmentMode);
}

- (id<RCTTurboModule>)_moduleInstanceForHost:(id)host named:(NSString *)name
{
  const char *cName = [name UTF8String];
  id module = [[host moduleRegistry] moduleForName:cName];
  if (module && strcmp(cName, "PerfMonitor") == 0 && [module respondsToSelector:@selector(updateHost:)]) {
    [module updateHost:host];
  }
  return module;
}

- (NSArray *)extraModules
{
  NSDictionary *params = _params;
  NSDictionary *services = params[@"services"];
  NSMutableArray *extraModules = [NSMutableArray new];

  // add scoped modules
  [extraModules addObjectsFromArray:[self _newScopedModulesForServices:services params:params]];

  if (params[@"testEnvironment"]) {
    EXTestEnvironment testEnvironment = (EXTestEnvironment)[params[@"testEnvironment"] unsignedIntegerValue];
    if (testEnvironment != EXTestEnvironmentNone) {
      EXTest *testModule = [[EXTest alloc] initWithEnvironment:testEnvironment];
      [extraModules addObject:testModule];
    }
  }

  [extraModules addObject:[self getModuleInstanceFromClass:[self getModuleClassFromName:"DevSettings"]]];
  id exceptionsManager = [self getModuleInstanceFromClass:RCTExceptionsManagerCls()];
  if (exceptionsManager) {
    [extraModules addObject:exceptionsManager];
  }
  [extraModules addObject:[self getModuleInstanceFromClass:[self getModuleClassFromName:"RedBox"]]];
  
  return extraModules;
}

- (NSArray *)_newScopedModulesForServices:(NSDictionary *)services params:(NSDictionary *)params
{
  NSMutableArray *result = [NSMutableArray array];
  NSDictionary<NSString *, NSDictionary *> *EXScopedModuleClasses = EXGetScopedModuleClasses();
  if (EXScopedModuleClasses) {
    [EXScopedModuleClasses enumerateKeysAndObjectsUsingBlock:^(NSString * _Nonnull scopedModuleClassName, NSDictionary * _Nonnull kernelServiceClassNames, BOOL * _Nonnull stop) {
      NSMutableDictionary *moduleServices = [[NSMutableDictionary alloc] init];
      for (id kernelServiceClassName in kernelServiceClassNames) {
        NSString *kernelSerivceName = kernelServiceClassNames[kernelServiceClassName];
        id service = ([kernelSerivceName isEqualToString:EX_KERNEL_SERVICE_NONE]) ? [NSNull null] : services[kernelSerivceName];
        moduleServices[kernelServiceClassName] = service;
      }

      id scopedModule;
      Class scopedModuleClass = NSClassFromString(scopedModuleClassName);
      if (moduleServices.count > 1) {
        scopedModule = [[scopedModuleClass alloc] initWithExperienceStableLegacyId:self.manifest.stableLegacyId
                                                                          scopeKey:self.manifest.scopeKey
                                                                      easProjectId:self.manifest.easProjectId
                                                            kernelServiceDelegates:moduleServices
                                                                            params:params];
      } else if (moduleServices.count == 0) {
        scopedModule = [[scopedModuleClass alloc] initWithExperienceStableLegacyId:self.manifest.stableLegacyId
                                                                          scopeKey:self.manifest.scopeKey
                                                                      easProjectId:self.manifest.easProjectId
                                                             kernelServiceDelegate:nil
                                                                            params:params];
      } else {
        scopedModule = [[scopedModuleClass alloc] initWithExperienceStableLegacyId:self.manifest.stableLegacyId
                                                                          scopeKey:self.manifest.scopeKey
                                                                      easProjectId:self.manifest.easProjectId
                                                             kernelServiceDelegate:moduleServices[[moduleServices allKeys][0]]
                                                                            params:params];
      }

      if (scopedModule) {
        [result addObject:scopedModule];
      }
    }];
  }
  return result;
}

- (Class)getModuleClassFromName:(const char *)name
{
  if (strcmp(name, "DevSettings") == 0) {
    return EXDevSettings.class;
  }
  if (strcmp(name, "PerfMonitor") == 0) {
    return EXExpoPerfMonitor.class;
  }
  if (strcmp(name, "RedBox") == 0) {
    if (![_params[@"isDeveloper"] boolValue]) {
      // user-facing (not debugging).
      // additionally disable RCTRedBox
      return EXDisabledRedBox.class;
    }
  }
  return RCTCoreModulesClassProvider(name);
}

- (id<RCTTurboModule>)getModuleInstanceFromClass:(Class)moduleClass
{
  // Standard
  if (moduleClass == RCTImageLoader.class) {
    return [[moduleClass alloc] initWithRedirectDelegate:nil loadersProvider:^NSArray<id<RCTImageURLLoader>> *(RCTModuleRegistry *) {
      return @[[RCTLocalAssetImageLoader new]];
    } decodersProvider:^NSArray<id<RCTImageDataDecoder>> *(RCTModuleRegistry *) {
      return @[[RCTGIFImageDecoder new]];
    }];
  } else if (moduleClass == RCTNetworking.class) {
    return [[moduleClass alloc] initWithHandlersProvider:^NSArray<id<RCTURLRequestHandler>> *(RCTModuleRegistry *) {
      return @[
        [RCTHTTPRequestHandler new],
        [RCTDataRequestHandler new],
        [RCTFileRequestHandler new],
      ];
    }];
  }

#if TARGET_OS_MACCATALYST
  if (moduleClass == RCTDeviceInfo.class) {
    __block __weak RCTDeviceInfo *weakDeviceInfo = nil;
    RCTDeviceInfo *deviceInfo = [[RCTDeviceInfo alloc] initWithDimensionsProvider:^NSDictionary * {
      return EXMacProjectWindowDimensions(weakDeviceInfo);
    }];
    weakDeviceInfo = deviceInfo;
    // React Native observes `frame` only on the window that was key when this module started.
    if ([deviceInfo respondsToSelector:@selector(interfaceFrameDidChange)]) {
      [[NSNotificationCenter defaultCenter] addObserver:deviceInfo
                                               selector:@selector(interfaceFrameDidChange)
                                                   name:EXMacWindowController.projectSizeDidChangeNotification
                                                 object:nil];
    }
    return (id<RCTTurboModule>)deviceInfo;
  }
#endif

  // Expo-specific
  if (moduleClass == EXDevSettings.class) {
    BOOL isDevelopment = ![self _isOpeningHomeInProductionMode] && [_params[@"isDeveloper"] boolValue];
    return [[moduleClass alloc] initWithScopeKey:self.manifest.scopeKey isDevelopment:isDevelopment];
  } else if (moduleClass == RCTExceptionsManagerCls()) {
    id exceptionsManagerDelegate = _params[@"exceptionsManagerDelegate"];
    if (exceptionsManagerDelegate) {
      return [[moduleClass alloc] initWithDelegate:exceptionsManagerDelegate];
    } else {
      RCTLogWarn(@"No exceptions manager provided when building extra modules.");
    }
  }
#if __has_include(<RNCAsyncStorage/RNCAsyncStorage.h>)
  else if (moduleClass == RNCAsyncStorage.class) {
    NSString *documentDirectory;
    if (_params[@"fileSystemDirectories"]) {
      documentDirectory = _params[@"fileSystemDirectories"][@"documentDirectory"];
    } else {
      NSArray<NSString *> *documentPaths = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES);
      documentDirectory = [documentPaths objectAtIndex:0];
    }
    NSString *localStorageDirectory = [documentDirectory stringByAppendingPathComponent:@"RCTAsyncLocalStorage"];
    return [[moduleClass alloc] initWithStorageDirectory:localStorageDirectory];
  }
#endif

  return [moduleClass new];
}

- (BOOL)_isOpeningHomeInProductionMode
{
  return _params[@"browserModuleClass"] && !self.manifest.developer;
}

@end
