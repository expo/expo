// Copyright 2025-present 650 Industries. All rights reserved.

#import <ExpoObserve/ObserveVersions.h>

// SwiftPM defines the version in this header as a string literal. CocoaPods passes it as a
// compiler flag, which reaches the source as raw tokens.
#if __has_include(<ExpoObserveSettings/ExpoObserveSettings.h>)
// Only the header's definitions count, not ones from compiler flags.
#undef REACT_NATIVE_VERSION
#undef EXPO_SDK_VERSION
#undef EXPO_OBSERVE_VERSION
#undef EXPO_EAS_BUILD_ID
#import <ExpoObserveSettings/ExpoObserveSettings.h>

#define EXPO_OBSERVE_VERSION_STRING EXPO_OBSERVE_VERSION
#else
#define STRINGIZE(x) #x
#define STRINGIZE2(x) STRINGIZE(x)

#define EXPO_OBSERVE_VERSION_STRING STRINGIZE2(EXPO_OBSERVE_VERSION)
#endif

@implementation ObserveVersions

+ (NSString *)clientVersion
{
  return @EXPO_OBSERVE_VERSION_STRING;
}

@end
