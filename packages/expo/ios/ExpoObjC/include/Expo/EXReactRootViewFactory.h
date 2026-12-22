// Copyright 2018-present 650 Industries. All rights reserved.

#pragma once

#import <ExpoModulesCore/Platform.h>
#import "RCTAppDelegateUmbrella.h"

NS_ASSUME_NONNULL_BEGIN

@class EXReactDelegate;

#if EXPO_MODULES_CORE_FROM_SOURCE
// Swift skips declarations that use a class it only sees forward-declared, as it does
// when SwiftPM builds ExpoModulesCore from source.
#define EX_REACT_DELEGATE id
#else
#define EX_REACT_DELEGATE EXReactDelegate *
#endif

NS_SWIFT_NAME(ExpoReactRootViewFactory)
@interface EXReactRootViewFactory : RCTRootViewFactory

@property (nonatomic, weak, nullable) EX_REACT_DELEGATE reactDelegate;
@property (nonatomic, copy) RCTBundleURLBlock fallbackBundleURLBlock;

/**
 Initializer for ExpoReactNativeFactory integration
 */
- (instancetype)initWithReactDelegate:(nullable EX_REACT_DELEGATE)reactDelegate
                        configuration:(RCTRootViewFactoryConfiguration *)configuration
           turboModuleManagerDelegate:(nullable id)turboModuleManagerDelegate;

/**
 Calls super `viewWithModuleName:initialProperties:launchOptions:` from `RCTRootViewFactory`.
 */
#if TARGET_OS_IOS || TARGET_OS_TV
- (UIView *)superViewWithModuleName:(NSString *)moduleName
                  initialProperties:(nullable NSDictionary *)initialProperties
                      launchOptions:(nullable NSDictionary *)launchOptions
                bundleConfiguration:(RCTBundleConfiguration *)bundleConfiguration
               devMenuConfiguration:(nullable RCTDevMenuConfiguration *)devMenuConfiguration;
#else
- (UIView *)superViewWithModuleName:(NSString *)moduleName
                  initialProperties:(nullable NSDictionary *)initialProperties
                      launchOptions:(nullable NSDictionary *)launchOptions
               devMenuConfiguration:(nullable RCTDevMenuConfiguration *)devMenuConfiguration;
#endif

@end

#undef EX_REACT_DELEGATE

NS_ASSUME_NONNULL_END
