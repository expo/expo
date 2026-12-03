// Copyright 2026-present 650 Industries. All rights reserved.

#import <Foundation/Foundation.h>

@interface EXLocationMotionActivityLoader : NSObject
@end

@implementation EXLocationMotionActivityLoader

// The companion registers its provider itself, so ExpoLocation does not need to know the
// companion's class name. This is a design choice; a lazy NSClassFromString lookup in
// ExpoLocation would also work. Swift has no +load, so this Objective-C class does it.
// The class is looked up by name because a SwiftPM Clang target cannot import the
// generated header of the Swift target it depends on.
+ (void)load
{
  Class registration = NSClassFromString(@"EXLocationMotionActivityRegistration");
  SEL registerProvider = NSSelectorFromString(@"registerProvider");
  if ([registration respondsToSelector:registerProvider]) {
    ((void (*)(id, SEL))[registration methodForSelector:registerProvider])(registration, registerProvider);
  }
}

@end
