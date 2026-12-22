// Copyright 2015-present 650 Industries. All rights reserved.

#import "EXAgentControlReactTouch.h"

#if TARGET_OS_MACCATALYST && DEBUG

#import <QuartzCore/QuartzCore.h>
#import <React/RCTConversions.h>
#import <React/RCTSurfaceTouchHandler.h>
#import <React/RCTTouchableComponentViewProtocol.h>
#import <react/renderer/components/view/TouchEventEmitter.h>

using namespace facebook::react;

// RCTSurfaceTouchHandler gives real touches the identifiers 0 to 16, and the JS touch history holds
// 20, so this identifier cannot collide with a touch that the user makes at the same time.
static const int EXAgentControlTouchIdentifier = 17;

@implementation EXAgentControlReactTouch {
  SharedTouchEventEmitter _eventEmitter;
  Touch _touch;
  BOOL _hasEnded;
}

+ (nullable UIView *)tapView:(UIView *)view atPoint:(CGPoint)point
{
  EXAgentControlReactTouch *touch = [self beginTouchOnView:view atPoint:point];
  [touch end];
  return touch.componentView;
}

+ (nullable EXAgentControlReactTouch *)beginTouchOnView:(UIView *)view atPoint:(CGPoint)point
{
  UIView *componentView = view;
  while (componentView != nil && ![componentView conformsToProtocol:@protocol(RCTTouchableComponentViewProtocol)]) {
    componentView = componentView.superview;
  }
  if (componentView == nil) {
    return nil;
  }
  RCTSurfaceTouchHandler *touchHandler = nil;
  UIView *rootComponentView = [self rootComponentViewOf:componentView touchHandler:&touchHandler];
  if (rootComponentView == nil) {
    return nil;
  }

  CGPoint offsetPoint = [view convertPoint:point toView:componentView];
  SharedTouchEventEmitter eventEmitter =
      [(id<RCTTouchableComponentViewProtocol>)componentView touchEventEmitterAtPoint:offsetPoint];
  if (!eventEmitter) {
    return nil;
  }

  CGPoint rootPoint = [componentView convertPoint:offsetPoint toView:rootComponentView];
  CGPoint screenPoint = [rootComponentView convertPoint:rootPoint
                                      toCoordinateSpace:rootComponentView.window.screen.coordinateSpace];
  CGPoint viewOriginOffset = touchHandler.viewOriginOffset;

  // A known limit: unlike RCTSurfaceTouchHandler, the events leave out touches that the user makes at
  // the same time, so a multi-touch gesture in progress sees only this touch.
  Touch touch = {};
  touch.offsetPoint = {offsetPoint.x, offsetPoint.y};
  touch.pagePoint = {rootPoint.x + viewOriginOffset.x, rootPoint.y + viewOriginOffset.y};
  touch.screenPoint = {screenPoint.x, screenPoint.y};
  touch.identifier = EXAgentControlTouchIdentifier;
  touch.target = (Tag)componentView.tag;

  EXAgentControlReactTouch *reactTouch = [[self alloc] initWithComponentView:componentView
                                                                eventEmitter:eventEmitter
                                                                       touch:touch];
  [reactTouch stampTouch];
  TouchEvent start = {};
  start.touches.insert(reactTouch->_touch);
  start.changedTouches.insert(reactTouch->_touch);
  start.targetTouches.insert(reactTouch->_touch);
  eventEmitter->onTouchStart(start);
  return reactTouch;
}

- (instancetype)initWithComponentView:(UIView *)componentView
                         eventEmitter:(SharedTouchEventEmitter)eventEmitter
                                touch:(Touch)touch
{
  if (self = [super init]) {
    _componentView = componentView;
    _eventEmitter = eventEmitter;
    _touch = touch;
  }
  return self;
}

- (void)end
{
  if (_hasEnded) {
    return;
  }
  _hasEnded = YES;
  [self stampTouch];
  // RCTSurfaceTouchHandler leaves an ended touch out of `touches` only.
  TouchEvent end = {};
  end.changedTouches.insert(_touch);
  end.targetTouches.insert(_touch);
  _eventEmitter->onTouchEnd(end);
}

/// UITouch.timestamp counts seconds since the system started, as CACurrentMediaTime does.
/// RCTSurfaceTouchHandler converts that value the same way.
- (void)stampTouch
{
  NSTimeInterval uptime = CACurrentMediaTime();
  _touch.timestamp = uptime;
  _touch.timeStamp = RCTHighResTimeStampFromSeconds(uptime);
}

/// The view that the surface's touch handler is attached to. Page coordinates are relative to it.
+ (nullable UIView *)rootComponentViewOf:(UIView *)view touchHandler:(RCTSurfaceTouchHandler **)touchHandler
{
  for (UIView *ancestor = view; ancestor != nil; ancestor = ancestor.superview) {
    for (UIGestureRecognizer *recognizer in ancestor.gestureRecognizers) {
      if ([recognizer isKindOfClass:[RCTSurfaceTouchHandler class]]) {
        *touchHandler = (RCTSurfaceTouchHandler *)recognizer;
        return ancestor;
      }
    }
  }
  return nil;
}

@end

#endif
