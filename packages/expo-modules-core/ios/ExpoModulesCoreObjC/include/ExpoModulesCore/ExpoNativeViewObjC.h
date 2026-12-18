// Copyright 2026-present 650 Industries. All rights reserved.

#import <ExpoModulesCore/Platform.h>
#import <ExpoModulesCore/EXViewEventEmitting.h>
#import <ExpoModulesCore/EXViewPropsDecoding.h>

#ifdef __cplusplus

#import <React/RCTViewComponentView.h> // Allows non-umbrella since it's coming from React-RCTFabric

/**
 The Fabric component view of the views of Expo Modules v2. Unlike `ExpoFabricViewObjC`, it
 uses the `expo::views` types: `NewComponentDescriptor` creates its shadow nodes, and its props are
 `NewViewProps` with the props that the Swift decoder decoded.
 */
@interface ExpoNativeViewObjC : RCTViewComponentView
@end

#else

// Interface visible in Swift. Swift sees the class as a `UIView` subclass, while the C++ implementation
// inherits from `RCTViewComponentView`. See `ExpoFabricViewObjC.h`.
#if TARGET_OS_OSX
#import <React/RCTUIKit.h>
@interface ExpoNativeViewObjC : RCTUIView
#else
@interface ExpoNativeViewObjC : UIView
#endif

/*
 * Called for mounting (attaching) a child component view inside `self` component view.
 * Declared in main interface (not category) so Swift subclasses can override.
 */
- (void)mountChildComponentView:(nonnull UIView *)childComponentView index:(NSInteger)index;

/*
 * Called for unmounting (detaching) a child component view from `self` component view.
 * Declared in main interface (not category) so Swift subclasses can override.
 */
- (void)unmountChildComponentView:(nonnull UIView *)childComponentView index:(NSInteger)index;

@end

#endif // __cplusplus

/**
 Measures the content of a view for Yoga: returns the size of the view for its decoded props (an unretained
 `DecodedViewProps`, or `NULL` when no props of the view were decoded yet), up to `maximumSize`. A dimension without a
 limit has an infinite maximum. `fontSizeMultiplier` is the multiplier of font sizes for the accessibility text size.
 Yoga calls it on the thread that lays out the tree, so it must be thread-safe.
 */
typedef CGSize (^EXViewMeasureContentBlock)(
  const void *_Nullable decodedProps,
  CGSize maximumSize,
  CGFloat fontSizeMultiplier
);

// Addition to the interface that is visible in both Swift and Objective-C
@interface ExpoNativeViewObjC (ExpoNativeViewInterface) <EXViewEventEmitting>

/**
 Called on the main thread when Fabric mounts new props, with the decoded props that the props hold
 (an unretained `DecodedViewProps`), or `NULL` when no props of the view were decoded yet. Implemented in
 `ExpoNativeView.swift`. It's nonisolated in Swift, so the call skips Swift's runtime check of the main
 actor, which costs more than the rest of an update.
 */
- (void)updateDecodedProps:(nullable const void *)decodedProps NS_SWIFT_NONISOLATED;

/**
 The multiplier of font sizes in the layout of the view, for the text size that the user chose in the system settings.
 Yoga measures a `MeasurableNativeView` with it, so that view draws its content with it too. When the multiplier
 changes, UIKit calls `layoutSubviews` of the view. It's 1 before the first layout, and always with React Native before
 0.87.
 */
@property (nonatomic, readonly) CGFloat fontSizeMultiplier;

/**
 Runs the block. The events that views of Expo Modules v2 dispatch on the current thread during the block are
 synchronous: React Native handles them, and mounts the updates of their handlers, before the current frame is
 displayed. Call it on the main thread. Swift code calls `ExpoNativeView.withSynchronousEvents(_:)` instead.
 */
+ (void)performWithSynchronousEvents:(NS_NOESCAPE void (^_Nonnull)(void))block
    NS_SWIFT_NAME(__withSynchronousEvents(_:));

#pragma mark - Component registration

/**
 Registers the given view class in the global `RCTComponentViewFactory` under its class name, as a
 component whose props the given decoder decodes. The class is registered once: its component
 descriptor keeps the decoder of the first registration, so its component handle stays the same after
 reloads. It does nothing when the class is already the component with another name.
 */
+ (void)registerComponentViewClass:(nonnull Class)viewClass
                      propsDecoder:(nonnull id<EXViewPropsDecoding>)propsDecoder NS_SWIFT_UI_ACTOR;

/**
 Registers the given view class in the global `RCTComponentViewFactory` as the component with the given name. The
 decoder is created with `makePropsDecoder` when the props of the view type are first decoded, on the thread that
 decodes them. With `measureContent`, Yoga measures the views with it and doesn't lay out their children. With
 `reportsIntrinsicContentSize` and without `measureContent`, the views send their `intrinsicContentSize` to their shadow
 nodes when they are mounted and when it's invalidated, and Yoga measures the views with it and doesn't lay out their
 children. A class can be one component only, because React Native asks the class for the descriptor of its component.
 Returns `NO` when the class is already another component, and `YES` when the class is now, or already was, this
 component.
 */
+ (BOOL)registerComponentViewClass:(nonnull Class)viewClass
                     componentName:(nonnull NSString *)componentName
                  makePropsDecoder:(id<EXViewPropsDecoding> _Nonnull (^ _Nonnull NS_SWIFT_SENDABLE)(void))makePropsDecoder
                    measureContent:(nullable NS_SWIFT_SENDABLE EXViewMeasureContentBlock)measureContent
       reportsIntrinsicContentSize:(BOOL)reportsIntrinsicContentSize NS_SWIFT_UI_ACTOR;

@end
