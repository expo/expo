// Copyright 2015-present 650 Industries. All rights reserved.

#import <React/RCTDefines.h>

#if DEBUG && RCT_DEV_MENU && TARGET_OS_IOS

#import <React/RCTAppearance.h>
#import <React/RCTDevLoadingView.h>
#import <React/RCTDevLoadingViewSetEnabled.h>
#import <React/RCTInvalidating.h>
#import <React/RCTJavaScriptLoader.h>
#import <React/RCTUtils.h>

#if __has_include(<Expo/Expo-Swift.h>)
#import <Expo/Expo-Swift.h>
#elif __has_include("Expo-Swift.h")
#import "Expo-Swift.h"
#else
@import Expo;
#endif

static const NSTimeInterval EXInitialMessageDelay = 0.2;

/**
 * React Native's dev loading view module, with its messages shown in the capsule that React Native 0.90 gives them.
 * Its behavior follows `RCTDevLoadingView` in React Native 0.90.
 */
NS_EXTENSION_UNAVAILABLE_IOS("The dev loading banner shows only in the host app")
@interface EXDevLoadingView : RCTDevLoadingView <RCTInvalidating>
@end

@implementation EXDevLoadingView {
  EXDevBanner *_banner;
  dispatch_block_t _initialMessageBlock;
  BOOL _invalidated;
}

+ (NSString *)moduleName
{
  return @"DevLoadingView";
}

- (instancetype)init
{
  if (self = [super init]) {
    _banner = [EXDevBanner new];
  }
  return self;
}

- (void)invalidate
{
  RCTExecuteOnMainQueue(^{
    self->_invalidated = YES;
    [self clearInitialMessageDelay];
    [self->_banner dismissImmediately];
  });
}

- (void)dealloc
{
  [self clearInitialMessageDelay];
  EXDevBanner *banner = _banner;
  RCTExecuteOnMainQueue(^{
    [banner dismissImmediately];
  });
}

- (void)showMessage:(NSString *)message
              color:(UIColor *)color
    backgroundColor:(UIColor *)backgroundColor
      dismissButton:(BOOL)dismissButton
{
  if (!RCTDevLoadingViewGetEnabled() || message.length == 0 || color == nil || backgroundColor == nil) {
    return;
  }
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self->_invalidated || RCTRunningInTestEnvironment()) {
      return;
    }
    [self->_banner showMessage:message color:color backgroundColor:backgroundColor dismissButton:dismissButton];
  });
}

- (void)hide
{
  if (!RCTDevLoadingViewGetEnabled()) {
    return;
  }
  [self clearInitialMessageDelay];
  dispatch_async(dispatch_get_main_queue(), ^{
    [self->_banner hide];
  });
}

- (void)showWithURL:(NSURL *)URL
{
  if (URL.fileURL) {
    [self showOfflineMessage];
    return;
  }
  [self showInitialMessageDelayed:^{
    [self showProgressMessage:[NSString stringWithFormat:@"Loading from %@\u2026", RCT_PACKAGER_NAME]];
  }];
}

- (void)updateProgress:(RCTLoadingProgress *)progress
{
  if (!progress) {
    return;
  }
  [self clearInitialMessageDelay];
  dispatch_async(dispatch_get_main_queue(), ^{
    [self showProgressMessage:[progress description]];
  });
}

- (void)showInitialMessageDelayed:(dispatch_block_t)initialMessage
{
  _initialMessageBlock = dispatch_block_create((dispatch_block_flags_t)0, initialMessage);
  dispatch_after(
      dispatch_time(DISPATCH_TIME_NOW, EXInitialMessageDelay * NSEC_PER_SEC),
      dispatch_get_main_queue(),
      _initialMessageBlock);
}

- (void)clearInitialMessageDelay
{
  if (_initialMessageBlock != nil) {
    dispatch_block_cancel(_initialMessageBlock);
    _initialMessageBlock = nil;
  }
}

- (void)showProgressMessage:(NSString *)message
{
  if (_banner.isVisible) {
    [_banner updateMessage:message];
    return;
  }
  BOOL isDark = [self isDarkModeEnabled];
  UIColor *color = isDark ? [UIColor colorWithHue:208 saturation:0.03 brightness:.14 alpha:1] : UIColor.whiteColor;
  UIColor *backgroundColor = isDark ? [UIColor colorWithWhite:0.98 alpha:1] : [UIColor colorWithWhite:0.25 alpha:1];
  [self showMessage:message color:color backgroundColor:backgroundColor dismissButton:NO];
}

- (void)showOfflineMessage
{
  BOOL isDark = [self isDarkModeEnabled];
  [self showMessage:[NSString stringWithFormat:@"Connect to %@ to develop JavaScript.", RCT_PACKAGER_NAME]
                color:isDark ? UIColor.blackColor : UIColor.whiteColor
      backgroundColor:isDark ? UIColor.whiteColor : UIColor.blackColor
        dismissButton:NO];
}

- (BOOL)isDarkModeEnabled
{
  return [RCTColorSchemePreference(nil) isEqualToString:@"dark"];
}

@end

#endif
