
#import "ExpoGoReactNativeFactory.h"
#import "ExpoAppInstance.h"
#import "Expo_Go-Swift.h"
#import <React_RCTAppDelegate/RCTAppSetupUtils.h>
#import <React/CoreModulesPlugins.h>
#import <ExpoModulesCore/EXHostWrapper.h>
#import <ExpoModulesCore/EXReactSchedulerDispatch.h>
#import <ExpoModulesCore/ExpoModulesCore-Swift.h>
#import <react/renderer/runtimescheduler/RuntimeSchedulerBinding.h>

#if __has_include(<react_native_webview/RNCWebViewImpl.h>)
#import <react_native_webview/RNCWebViewImpl.h>
#elif __has_include(<RNCWebViewImpl.h>)
#import <RNCWebViewImpl.h>
#else
#error "RNCWebViewImpl.h is required for Expo Go WebView scoping"
#endif


@implementation ExpoGoReactNativeFactory

+ (void)_registerWebViewScopeProvider
{
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    [RNCWebViewImpl setScopeProvider:^RNCWebViewScopeConfig * _Nonnull{
      RNCWebViewScopeConfig *config = [RNCWebViewScopeConfig new];
      config.disallowSharedCookies = YES;

      EXWebViewScope *scope = [NSThread isMainThread]
        ? [EXWebViewScopeRegistry currentScopeForNewViews]
        : nil;
      if (!scope) {
        config.useNonPersistentDataStore = YES;
        config.canAccessFileURL = ^BOOL(NSURL *url) {
          return !url.isFileURL;
        };
        return config;
      }

      config.websiteDataStoreIdentifier = scope.websiteDataStoreIdentifier;
      config.canAccessFileURL = ^BOOL(NSURL *url) {
        return [scope canAccessFileURL:url];
      };
      return config;
    }];
  });
}

- (instancetype)initWithDelegate:(id<RCTReactNativeFactoryDelegate>)delegate
{
  if (self = [super initWithDelegate:delegate]) {
    [ExpoGoReactNativeFactory _registerWebViewScopeProvider];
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
  [appInstance observeWebViewMounting:hostWrapper];

  [appContext registerNativeModules];
}

@end

#ifdef DEBUG

@interface RNCWebViewImpl (ExpoGoWebViewScopeTesting)
- (WKWebViewConfiguration *)setUpWkWebViewConfig;
- (BOOL)isSharedCookiesEffective;
- (nullable NSURL *)normalizedScopedFileURL:(NSURL *)url;
- (NSURL *)sanitizedReadAccessURLForFileURL:(NSURL *)fileURL
                    allowingReadAccessToURL:(nullable NSString *)allowingReadAccessToURL;
- (nullable NSURL *)sanitizedHTMLBaseURL:(nullable NSURL *)baseURL;
- (void)visitSource;
- (void)                  webView:(WKWebView *)webView
  decidePolicyForNavigationAction:(WKNavigationAction *)navigationAction
                  decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler;
@end

@interface EXFakeWKNavigationAction : NSObject
@property (nonatomic, copy) NSURLRequest *mockRequest;
@end

@implementation EXFakeWKNavigationAction
- (NSURLRequest *)request
{
  return self.mockRequest;
}
- (WKNavigationType)navigationType
{
  return WKNavigationTypeOther;
}
- (WKFrameInfo *)targetFrame
{
  return nil;
}
@end

@implementation EXWebViewScopeTestSupport

+ (void)registerWebViewScopeProvider
{
  [ExpoGoReactNativeFactory _registerWebViewScopeProvider];
}

+ (RNCWebViewImpl *)_configuredWebViewImpl
{
  [self registerWebViewScopeProvider];
  RNCWebViewImpl *view = [[RNCWebViewImpl alloc] initWithFrame:CGRectZero];
  RNCWebViewScopeProvider provider = [RNCWebViewImpl scopeProvider];
  view.scopeConfig = provider ? provider() : nil;
  return view;
}

+ (NSDictionary<NSString *, id> *)providerSnapshotForURL:(NSURL *)url
{
  [self registerWebViewScopeProvider];
  RNCWebViewScopeProvider provider = [RNCWebViewImpl scopeProvider];
  RNCWebViewScopeConfig *config = provider ? provider() : nil;
  if (!config) {
    return @{};
  }
  NSMutableDictionary<NSString *, id> *result = [@{
    @"useNonPersistentDataStore": @(config.useNonPersistentDataStore),
    @"disallowSharedCookies": @(config.disallowSharedCookies),
    @"canAccessURL": @(config.canAccessFileURL ? config.canAccessFileURL(url) : YES),
  } mutableCopy];
  if (config.websiteDataStoreIdentifier) {
    result[@"websiteDataStoreIdentifier"] = config.websiteDataStoreIdentifier.UUIDString;
  }
  return result;
}

+ (NSDictionary<NSString *, id> *)dataStorePropertiesFromProvider
{
  RNCWebViewImpl *view = [self _configuredWebViewImpl];
  WKWebViewConfiguration *wkConfig = [view setUpWkWebViewConfig];
  WKWebsiteDataStore *store = wkConfig.websiteDataStore;
  NSMutableDictionary<NSString *, id> *result = [@{
    @"isPersistent": @(store.isPersistent),
  } mutableCopy];
  if (@available(iOS 17.0, *)) {
    if (store.identifier) {
      result[@"identifier"] = store.identifier.UUIDString;
    }
  }
  return result;
}

+ (NSURL *)sanitizedReadAccessURLForFileURL:(NSURL *)fileURL
                    allowingReadAccessToURL:(nullable NSString *)allowingReadAccessToURL
{
  RNCWebViewImpl *view = [self _configuredWebViewImpl];
  return [view sanitizedReadAccessURLForFileURL:fileURL allowingReadAccessToURL:allowingReadAccessToURL];
}

+ (nullable NSURL *)sanitizedHTMLBaseURL:(nullable NSURL *)baseURL
{
  RNCWebViewImpl *view = [self _configuredWebViewImpl];
  return [view sanitizedHTMLBaseURL:baseURL];
}

+ (nullable NSURL *)normalizedScopedFileURL:(NSURL *)url
{
  RNCWebViewImpl *view = [self _configuredWebViewImpl];
  return [view normalizedScopedFileURL:url];
}

+ (NSDictionary<NSString *, id> *)visitBlockedFileSourceWithURLString:(NSString *)urlString
{
  RNCWebViewImpl *view = [self _configuredWebViewImpl];
  __block NSDictionary *capturedError = nil;
  view.onLoadingError = ^(NSDictionary *body) {
    capturedError = [body copy];
  };
  view.source = @{ @"uri": urlString };
  [view visitSource];
  return capturedError ?: @{};
}

+ (NSDictionary<NSString *, id> *)decidePolicyForFileNavigationWithURL:(NSURL *)url
{
  RNCWebViewImpl *view = [self _configuredWebViewImpl];
  __block NSDictionary *capturedError = nil;
  view.onLoadingError = ^(NSDictionary *body) {
    capturedError = [body copy];
  };
  EXFakeWKNavigationAction *action = [EXFakeWKNavigationAction new];
  action.mockRequest = [NSURLRequest requestWithURL:url];
  __block NSInteger policyValue = -1;
  WKWebView * _Nullable nilWebView = nil;
  [view webView:nilWebView
decidePolicyForNavigationAction:(WKNavigationAction *)action
                  decisionHandler:^(WKNavigationActionPolicy policy) {
                    policyValue = policy;
                  }];
  NSMutableDictionary<NSString *, id> *result = [@{
    @"cancelled": @(policyValue == WKNavigationActionPolicyCancel),
  } mutableCopy];
  if (capturedError) {
    result[@"error"] = capturedError;
  }
  return result;
}

+ (BOOL)isSharedCookiesEffectiveWhenEnabled
{
  RNCWebViewImpl *view = [self _configuredWebViewImpl];
  view.sharedCookiesEnabled = YES;
  return [view isSharedCookiesEffective] || [view isSharedCookiesEffective];
}

@end

#endif
