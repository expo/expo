
#import "ExpoGoReactNativeFactory.h"
#import "ExpoAppInstance.h"
#import "Expo_Go-Swift.h"
#import <RCTAppSetupUtils.h>
#import <React/CoreModulesPlugins.h>
#import <ExpoModulesCore/EXHostWrapper.h>
#import <ExpoModulesCore/EXReactSchedulerDispatch.h>
#import <ExpoModulesCore-Swift.h>
#import <react/renderer/runtimescheduler/RuntimeSchedulerBinding.h>

#if __has_include(<react_native_webview/RNCWebViewImpl.h>)
#import <react_native_webview/RNCWebViewImpl.h>
#define EXPO_HAS_RNC_WEBVIEW 1
#elif __has_include(<RNCWebViewImpl.h>)
#import <RNCWebViewImpl.h>
#define EXPO_HAS_RNC_WEBVIEW 1
#endif


@implementation ExpoGoReactNativeFactory

+ (void)_registerWebViewScopeProviderIfNeeded
{
#if EXPO_HAS_RNC_WEBVIEW
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    [RNCWebViewImpl setScopeProvider:^RNCWebViewScopeConfig * _Nullable{
      if (![NSThread isMainThread]) {
        return nil;
      }
      EXWebViewScope *scope = [EXWebViewScopeRegistry currentScopeForNewViews];
      if (!scope) {
        return nil;
      }
      RNCWebViewScopeConfig *config = [RNCWebViewScopeConfig new];
      config.websiteDataStoreIdentifier = scope.websiteDataStoreIdentifier;
      config.disallowSharedCookies = scope.disallowSharedCookies;
      config.canAccessFileURL = ^BOOL(NSURL *url) {
        return [scope canAccessFileURL:url];
      };
      config.canAllowReadAccessToURL = ^BOOL(NSURL *url) {
        return [scope canAllowReadAccessToURL:url];
      };
      return config;
    }];
  });
#endif
}

- (instancetype)initWithDelegate:(id<RCTReactNativeFactoryDelegate>)delegate
{
  if (self = [super initWithDelegate:delegate]) {
    [ExpoGoReactNativeFactory _registerWebViewScopeProviderIfNeeded];
  }
  return self;
}

- (Class)getModuleClassFromName:(const char *)name
{
  if([self.delegate respondsToSelector:@selector(getModuleClassFromName:)]) {
    return [self.delegate getModuleClassFromName:name];
  }
  return RCTCoreModulesClassProvider(name);
}

- (id<RCTTurboModule>)getModuleInstanceFromClass:(Class)moduleClass
{
  if ([self.delegate respondsToSelector:@selector(getModuleInstanceFromClass:)]) {
    return [self.delegate getModuleInstanceFromClass:moduleClass];
  }
  return RCTAppSetupDefaultModuleFromClass(moduleClass, self.delegate.dependencyProvider);
}

- (NSArray<id<RCTBridgeModule>> *)extraModulesForBridge:(RCTBridge *)bridge {
  if ([self.delegate respondsToSelector:@selector(extraModulesForBridge:)]) {
    return [self.delegate extraModulesForBridge:bridge];
  }
  return @[];
}

- (void)loadBundleAtURL:(NSURL *)sourceURL onProgress:(RCTSourceLoadProgressBlock)onProgress onComplete:(RCTSourceLoadBlock)loadCallback {
  if ([self.delegate respondsToSelector:@selector(loadBundleAtURL:onProgress:onComplete:)]) {
    [self.delegate loadBundleAtURL:sourceURL onProgress:onProgress onComplete:loadCallback];
  }
}

- (NSArray<NSString *> *)unstableModulesRequiringMainQueueSetup
{
  NSArray<NSString *> *modules = RCTAppSetupUnstableModulesRequiringMainQueueSetup(self.delegate.dependencyProvider);
  return [modules filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"SELF != %@", @"SampleTurboModule"]];
}

- (void)hostDidStart:(nonnull RCTHost *)host {
  if ([self.delegate respondsToSelector:@selector(hostDidStart:)]) {
    [self.delegate hostDidStart:host];
  }
}

- (void)host:(nonnull RCTHost *)host didInitializeRuntime:(facebook::jsi::Runtime &)runtime
{
  [ExpoGoReactNativeFactory _registerWebViewScopeProviderIfNeeded];
  ExpoAppInstance *appInstance = (ExpoAppInstance *)self.delegate;
  EXAppContext *appContext = [appInstance createExpoGoAppContext];

  // See ExpoReactNativeFactory.mm for the rationale behind passing the React
  // runtime scheduler + dispatch trampoline alongside the runtime pointer.
  auto binding = facebook::react::RuntimeSchedulerBinding::getBinding(runtime);
  auto scheduler = binding ? binding->getRuntimeScheduler() : nullptr;
  void *schedulerHandle = expo::createReactSchedulerHandle(scheduler);

  [appContext setRuntime:&runtime
               scheduler:schedulerHandle
            dispatchTask:schedulerHandle ? reinterpret_cast<const void *>(&expo::dispatchOnReactScheduler) : nullptr];
  EXHostWrapper *hostWrapper = [[EXHostWrapper alloc] initWithHost:host];
  [appContext setHostWrapper:hostWrapper];
  if ([appInstance respondsToSelector:@selector(observeWebViewMounting:)]) {
    [appInstance observeWebViewMounting:hostWrapper];
  }

  [appContext registerNativeModules];
}

@end
