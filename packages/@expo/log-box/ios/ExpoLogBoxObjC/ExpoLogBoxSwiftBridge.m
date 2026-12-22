// SwiftPM compiles Objective-C++ with C++ modules off, and puts the generated ExpoLogBox-Swift.h on
// no include path, so ExpoRedBoxSwap.mm cannot reach the Swift module. This file can, and calls it
// for ExpoRedBoxSwap.mm.
#if SWIFT_PACKAGE
#import <ExpoLogBoxSettings/ExpoLogBoxSettings.h>
#endif

#if SWIFT_PACKAGE && EXPO_UNSTABLE_LOG_BOX && !TARGET_OS_TV && __has_include(<UIKit/UIKit.h>)

#import <UIKit/UIKit.h>
#import <React/RCTJSStackFrame.h>
@import ExpoLogBox;

UIViewController *ExpoLogBoxMakeHostingController(NSString *message,
                                                  NSArray<RCTJSStackFrame *> *stack,
                                                  NSURL *bundleURL)
{
  if (!ExpoLogBoxScreenProvider.hasResources) {
    NSLog(@"[ExpoLogBox] The app has no ExpoLogBox.bundle, so React Native shows its own red box. "
          @"Likely cause: EXPO_UNSTABLE_LOG_BOX was turned on after the last `setup-apple-spm.js update`, "
          @"which adds the build phases that build and copy the bundle. Run "
          @"`node <path to react-native>/scripts/setup-apple-spm.js update` from the app root, then build again. "
          @"If the phases exist, check the build log for an ExpoLogBox phase that failed.");
    return nil;
  }
  return [ExpoLogBoxScreenProvider makeHostingControllerWithMessage:message
                                                              stack:stack
                                                          bundleURL:bundleURL];
}

#endif
