// Copyright 2015-present 650 Industries. All rights reserved.

#import <Foundation/Foundation.h>

#if __has_include(<React-RCTAppDelegate/RCTRootViewFactory.h>)
#import <React-RCTAppDelegate/RCTRootViewFactory.h>
#elif __has_include(<React_RCTAppDelegate/RCTRootViewFactory.h>)
#import <React_RCTAppDelegate/RCTRootViewFactory.h>
#else
#import <React/RCTRootViewFactory.h>
#endif

NS_ASSUME_NONNULL_BEGIN

// Swift drops `reactHost` because `RCTHost` is only forward-declared in RCTRootViewFactory.h.
@interface RCTRootViewFactory (EXDevLauncher)

@property (nonatomic, readonly) BOOL expoDevLauncherHasReactHost;

- (void)expoDevLauncherReleaseReactHost;

@end

NS_ASSUME_NONNULL_END
