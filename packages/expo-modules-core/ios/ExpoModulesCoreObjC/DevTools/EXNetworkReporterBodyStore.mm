// Copyright 2015-present 650 Industries. All rights reserved.

#import <ExpoModulesCore/EXNetworkReporterBodyStore.h>

#if TARGET_OS_OSX || TARGET_OS_TV

#import <React/RCTInspectorNetworkReporter.h>

@implementation EXNetworkReporterBodyStore

+ (void)storeTextResponseBody:(NSString *)text forRequestId:(NSString *)requestId
{
  // TODO: Remove this helper once react-native-macos and react-native-tvos include
  // `maybeStoreResponseBody:body:`: https://github.com/react/react-native/pull/60188
  [RCTInspectorNetworkReporter maybeStoreResponseBody:requestId data:(id)text base64Encoded:NO];
}

@end

#endif
