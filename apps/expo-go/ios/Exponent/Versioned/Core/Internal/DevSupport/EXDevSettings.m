// Copyright 2015-present 650 Industries. All rights reserved.

#import "EXDevSettings.h"
#import "EXDevSettingsDataSource.h"

// redefined from RCTDevMenu.mm
NSString *const kRCTDevSettingShakeToShowDevMenu = @"shakeToShow";
NSString *const kRCTDevSettingLiveReloadEnabled = @"liveReloadEnabled";
NSString *const kRCTDevSettingHotLoadingEnabled = @"hotLoadingEnabled";

@implementation EXDevSettings {
  BOOL _isInitializing;
}

@synthesize bridge = _bridge;

+ (NSString *)moduleName { return @"RCTDevSettings"; }

- (instancetype)initWithScopeKey:(NSString *)scopeKey isDevelopment:(BOOL)isDevelopment
{
  NSDictionary *defaultValues = @{
                                  kRCTDevSettingShakeToShowDevMenu: @YES,
                                  kRCTDevSettingHotLoadingEnabled: @YES,
                                  kRCTDevSettingLiveReloadEnabled: @NO,
                                  };
  EXDevSettingsDataSource *dataSource = [[EXDevSettingsDataSource alloc] initWithDefaultValues:defaultValues
                                                                         forScopeKey:scopeKey
                                                                                 isDevelopment:isDevelopment];
  return [super initWithDataSource:dataSource];
}

- (void)initialize
{
  _isInitializing = YES;
  [super initialize];
  _isInitializing = NO;
}

// RCTDevSettings registers its own "reload" and "devMenu" handlers in -initialize. Skip them,
// because EXReactAppManager handles both commands and React Native would open a second dev menu.
- (RCTHandlerToken)addNotificationHandler:(RCTNotificationHandler)handler
                                    queue:(dispatch_queue_t)queue
                                forMethod:(NSString *)method
{
  if (_isInitializing && ([method isEqualToString:@"reload"] || [method isEqualToString:@"devMenu"])) {
    return 0;
  }
  return [super addNotificationHandler:handler queue:queue forMethod:method];
}

@end
