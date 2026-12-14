// Copyright 2018-present 650 Industries. All rights reserved.

#import <ExpoModulesCore/EXUIManager.h>
#import <ExpoModulesCore/EXInternalModule.h>
#import <ExpoModulesCore/EXAppLifecycleService.h>
#import <ExpoModulesCore/EXAppLifecycleListener.h>
#import <ExpoModulesCore/EXModuleRegistryConsumer.h>

@interface EXReactNativeAdapter : NSObject <EXInternalModule, EXAppLifecycleService, EXUIManager, EXModuleRegistryConsumer>

- (void)setBridge:(RCTBridge *)bridge;

@end
