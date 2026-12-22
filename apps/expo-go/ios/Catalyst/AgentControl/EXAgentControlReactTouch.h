// Copyright 2015-present 650 Industries. All rights reserved.

#import <UIKit/UIKit.h>

#if TARGET_OS_MACCATALYST && DEBUG

NS_ASSUME_NONNULL_BEGIN

/// Sends a React Native touch start and touch end through the touch event emitter of a Fabric component
/// view, the way RCTSurfaceTouchHandler does for a UITouch. The JS responder system, and Pressable with
/// it, sees a press. It makes no UITouch or UIEvent.
NS_SWIFT_NAME(AgentControlReactTouch)
@interface EXAgentControlReactTouch : NSObject

- (instancetype)init NS_UNAVAILABLE;

/// The component view that the touch goes to.
@property (nonatomic, readonly) UIView *componentView;

/// Touches `view` at `point`, in the coordinates of `view`. The touch goes to the nearest Fabric component
/// view that is `view` or one of its ancestors, as RCTSurfaceTouchHandler does for the view under a finger.
/// Returns that component view, or nil, and sends nothing, when there is none inside a React Native surface.
+ (nullable UIView *)tapView:(UIView *)view atPoint:(CGPoint)point NS_SWIFT_NAME(tap(_:at:));

/// Sends the touch start of a tap at the same place as `tapView:atPoint:`, and holds the touch until `end`.
+ (nullable EXAgentControlReactTouch *)beginTouchOnView:(UIView *)view
                                               atPoint:(CGPoint)point NS_SWIFT_NAME(begin(on:at:));

/// Sends the touch end. Later calls do nothing.
- (void)end;

@end

NS_ASSUME_NONNULL_END

#endif
