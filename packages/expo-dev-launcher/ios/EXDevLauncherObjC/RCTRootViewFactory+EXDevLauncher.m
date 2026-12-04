// Copyright 2015-present 650 Industries. All rights reserved.

#import "RCTRootViewFactory+EXDevLauncher.h"

@implementation RCTRootViewFactory (EXDevLauncher)

- (BOOL)expoDevLauncherHasReactHost
{
  return self.reactHost != nil;
}

- (void)expoDevLauncherReleaseReactHost
{
  self.reactHost = nil;
}

@end
