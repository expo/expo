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
  return [ExpoLogBoxScreenProvider makeHostingControllerWithMessage:message
                                                              stack:stack
                                                          bundleURL:bundleURL];
}

#endif
