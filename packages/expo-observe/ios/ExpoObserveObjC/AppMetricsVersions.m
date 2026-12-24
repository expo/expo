// Copyright 2025-present 650 Industries. All rights reserved.

#import <ExpoObserve/AppMetricsVersions.h>

// SwiftPM defines the versions in this header as string literals. CocoaPods passes them as
// compiler flags, which reach the source as raw tokens.
#if __has_include(<ExpoObserveSettings/ExpoObserveSettings.h>)
// Only the header's definitions count. It leaves EXPO_EAS_BUILD_ID out when there is no EAS build
// ID, and a definition from a compiler flag must not stand in for it.
#undef REACT_NATIVE_VERSION
#undef EXPO_SDK_VERSION
#undef EXPO_OBSERVE_VERSION
#undef EXPO_EAS_BUILD_ID
#import <ExpoObserveSettings/ExpoObserveSettings.h>

#define REACT_NATIVE_VERSION_STRING REACT_NATIVE_VERSION
#define EXPO_SDK_VERSION_STRING EXPO_SDK_VERSION
#define EXPO_OBSERVE_VERSION_STRING EXPO_OBSERVE_VERSION
#define EXPO_EAS_BUILD_ID_STRING EXPO_EAS_BUILD_ID
#else
#define STRINGIZE(x) #x
#define STRINGIZE2(x) STRINGIZE(x)

#define REACT_NATIVE_VERSION_STRING STRINGIZE2(REACT_NATIVE_VERSION)
#define EXPO_SDK_VERSION_STRING STRINGIZE2(EXPO_SDK_VERSION)
#define EXPO_OBSERVE_VERSION_STRING STRINGIZE2(EXPO_OBSERVE_VERSION)
#define EXPO_EAS_BUILD_ID_STRING STRINGIZE2(EXPO_EAS_BUILD_ID)
#endif

@implementation AppMetricsVersions

+ (NSString *)reactNativeVersion
{
  return @REACT_NATIVE_VERSION_STRING;
}

+ (NSString *)expoSdkVersion
{
  return @EXPO_SDK_VERSION_STRING;
}

+ (NSString *)clientVersion
{
  return @EXPO_OBSERVE_VERSION_STRING;
}

+ (NSString *)easBuildId
{
#ifdef EXPO_EAS_BUILD_ID
  return @EXPO_EAS_BUILD_ID_STRING;
#else
  return nil;
#endif
}

@end
