// Copyright 2015-present 650 Industries. All rights reserved.
#import "EXDevMenuAppInfo.h"
#if __has_include(<EXDevMenu/EXDevMenu-Swift.h>)
#import <EXDevMenu/EXDevMenu-Swift.h>
#elif __has_include(<EXDevMenu-Swift.h>)
#import <EXDevMenu-Swift.h>
#else
@import EXDevMenu;
#endif

@import EXManifests;

@implementation EXDevMenuAppInfo

+(NSDictionary *)getAppInfo
{
  NSMutableDictionary *appInfo = [NSMutableDictionary new];

  NSString *appIcon = [EXDevMenuAppInfo getAppIcon];
  NSString *runtimeVersion = nil;
  NSString *sdkVersion = nil;
  NSString *appVersion = [EXDevMenuAppInfo getFormattedAppVersion];
  NSString *appName = [[NSBundle mainBundle] objectForInfoDictionaryKey: @"CFBundleDisplayName"] ?: [[NSBundle mainBundle] objectForInfoDictionaryKey: @"CFBundleExecutable"];

  DevMenuManager *manager = [DevMenuManager shared];

  if (manager.currentManifest != nil) {
    appName = [manager.currentManifest name] ?: appName;
    appVersion = [manager.currentManifest version] ?: appVersion;

    NSString *manifestIcon = [manager.currentManifest iosAppIconUrl];
    if (manifestIcon.length > 0) {
      appIcon = manifestIcon;
    }

    if ([manager.currentManifest isKindOfClass:[EXManifestsExpoUpdatesManifest class]]) {
      NSString *manifestRuntimeVersion = [(EXManifestsExpoUpdatesManifest *)manager.currentManifest runtimeVersion];
      if (manifestRuntimeVersion.length > 0) {
        runtimeVersion = manifestRuntimeVersion;
      }
    }

    NSString *manifestSdkVersion = [manager.currentManifest expoGoSDKVersion];
    if (manifestSdkVersion.length > 0) {
      sdkVersion = manifestSdkVersion;
    }
  }

  NSString *engine;
#if USE_HERMES
  engine = @"Hermes";
#elif USE_QUICKJS
  engine = @"QuickJS";
#else
  engine = @"JSC";
#endif

  NSString *hostUrl = [manager.currentManifestURL absoluteString];
  if (hostUrl.length == 0) {
    hostUrl = nil;
  }

  appInfo[@"appName"] = appName;
  if (appIcon.length > 0) {
    appInfo[@"appIcon"] = appIcon;
  }
  appInfo[@"appVersion"] = appVersion;
  if (runtimeVersion != nil) {
    appInfo[@"runtimeVersion"] = runtimeVersion;
  }
  if (sdkVersion != nil) {
    appInfo[@"sdkVersion"] = sdkVersion;
  }
  if (hostUrl != nil) {
    appInfo[@"hostUrl"] = hostUrl;
  }
  appInfo[@"engine"] = engine;

  return appInfo;
}

+(NSString *)getAppIcon
{
  NSString *appIcon = nil;
  NSString *appIconName = nil;
  // For some projects, the CFBundlePrimaryIcon value can be a string, leading to a crash
  // We wrap this in a try/catch to prevent the crash
  @try {
    appIconName = [[[[[[NSBundle mainBundle] infoDictionary] objectForKey:@"CFBundleIcons"] objectForKey:@"CFBundlePrimaryIcon"] objectForKey:@"CFBundleIconFiles"]  lastObject];
  } @catch(NSException *_e) {}

  if (appIconName != nil) {
    NSString *resourcePath = [[NSBundle mainBundle] resourcePath];
    NSString *appIconPath = [resourcePath stringByAppendingPathComponent:[appIconName stringByAppendingPathExtension:@"png"]];
    appIcon = [@"file://" stringByAppendingString:appIconPath];
  }

  return appIcon;
}

+(NSString *)getFormattedAppVersion
{
  NSString *shortVersion = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"CFBundleShortVersionString"];
  NSString *buildVersion = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"CFBundleVersion"];
  if (shortVersion && buildVersion) {
    return [NSString stringWithFormat:@"%@ (%@)", shortVersion, buildVersion];
  }
  return shortVersion ?: buildVersion ?: @"Unknown";
}

@end
