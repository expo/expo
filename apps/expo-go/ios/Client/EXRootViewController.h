// Copyright 2015-present 650 Industries. All rights reserved.

#import "EXViewController.h"

@interface EXRootViewController : EXViewController

- (void)setInitialHomeURL:(NSURL *)url;

/// Whether the 0.3 s animation to another app or to Home runs. A move to an app in that time is dropped.
@property (nonatomic, readonly, assign) BOOL isAnimatingAppTransition;

@end
