// Copyright 2025-present 650 Industries. All rights reserved.

#import <Expo/ExpoReactNativeFactory.h>
#import <ExpoModulesCore/EXAppContextProtocol.h>
#import <ExpoModulesCore/EXHostWrapper.h>

// When using xcframeworks, the generated Swift
// header is inside ExpoModulesCore module. Otherwise, it's available only
// locally with double-quoted imports.
#if __has_include(<ExpoModulesCore/ExpoModulesCore-Swift.h>)
#import <ExpoModulesCore/ExpoModulesCore-Swift.h>
#elif !EXPO_MODULES_CORE_FROM_SOURCE
#import "ExpoModulesCore-Swift.h"
#else
// SwiftPM builds ExpoModulesCore from source without exposing its generated header
// to Objective-C++. Keep in sync with `AppContext.swift`.
@interface EXAppContext : NSObject <EXAppContextProtocol>
- (void)setRuntime:(nonnull void *)runtimePointer
         scheduler:(nullable void *)scheduler
      dispatchTask:(nullable const void *)dispatchTask;
- (void)setHostWrapper:(nonnull EXHostWrapper *)wrapper;
@end
#endif

#import <React/RCTDevLoadingView.h>
#import <ReactCommon/RCTHost.h>
#import <ReactCommon/RCTTurboModuleManager.h>
#import <react/renderer/runtimescheduler/RuntimeSchedulerBinding.h>
#import <ExpoModulesCore/EXReactSchedulerDispatch.h>

#if RCT_DEV_MENU && TARGET_OS_IOS
@interface RCTReactNativeFactory () <RCTTurboModuleManagerDelegate>
@end
#endif

@implementation EXReactNativeFactory {
  EXAppContext *_appContext;
}

#if RCT_DEV_MENU && TARGET_OS_IOS

#pragma mark - RCTTurboModuleManagerDelegate

- (Class)getModuleClassFromName:(const char *)name
{
  Class moduleClass = [super getModuleClassFromName:name];
  if (moduleClass == RCTDevLoadingView.class) {
    return NSClassFromString(@"EXDevLoadingView") ?: moduleClass;
  }
  return moduleClass;
}

#endif

#pragma mark - RCTHostDelegate

#if TARGET_OS_OSX
// TODO: remove when bumping react-native-macos to 0.85
- (void)hostDidStart:(nonnull RCTHost *)host
{
  host.runtimeDelegate = self;
}
#endif

// [JS thread]
- (void)host:(nonnull RCTHost *)host didInitializeRuntime:(facebook::jsi::Runtime &)runtime
{
  // Bind this callback to the context it creates. The factory is created once in
  // `application:didFinishLaunchingWithOptions:` and outlives any single `RCTHost`,
  // so a reload can run this callback for the incoming host while the outgoing
  // host's callback is still in flight on its own JS thread. Reading the shared ivar
  // back after that point can hand this callback the other callback's context, and
  // decorating objects created for one Hermes runtime against another runtime's
  // `AppContext.runtime` faults inside JSI.
  EXAppContext *appContext = [[EXAppContext alloc] init];
  _appContext = appContext;

  // Resolve the React runtime scheduler so ExpoModulesJSI can dispatch work onto
  // the JS thread. Doing it here (rather than inside the xcframework) keeps
  // React-runtimescheduler symbols out of the prebuilt ExpoModulesJSI.framework.
  // That matters for source-built RN, where those symbols are hidden after link
  // and unreachable via -undefined dynamic_lookup.
  //
  // The handle references the scheduler weakly, so dispatching after the React
  // instance tore it down (e.g. on reload) drops the task instead of calling
  // into freed memory. See `EXReactSchedulerDispatch.h`.
  //
  // If RN didn't install a RuntimeSchedulerBinding for some reason, pass nullptr
  // for both. AppContext.setRuntime falls back to a synchronous no-op scheduler
  // so the app still launches; modules that require async dispatch can gate on
  // `JavaScriptRuntime.supportsAsyncScheduling`.
  auto binding = facebook::react::RuntimeSchedulerBinding::getBinding(runtime);
  auto scheduler = binding ? binding->getRuntimeScheduler() : nullptr;
  void *schedulerHandle = expo::createReactSchedulerHandle(scheduler);

  [appContext setRuntime:&runtime
               scheduler:schedulerHandle
            dispatchTask:schedulerHandle ? reinterpret_cast<const void *>(&expo::dispatchOnReactScheduler) : nullptr];
  [appContext setHostWrapper:[[EXHostWrapper alloc] initWithHost:host]];

  [appContext registerNativeModules];
}

@end
