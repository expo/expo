// Copyright 2026-present 650 Industries. All rights reserved.

#import <CoreGraphics/CoreGraphics.h>
#import <Foundation/Foundation.h>

#import <ExpoModulesCore/EXViewPropsDecoding.h>

NS_ASSUME_NONNULL_BEGIN

/**
 Test double owning a real `expo::views::NewComponentDescriptor` whose decoder is an
 `expo::views::ObjCPropsDecoder` around the given decoder. Lets Swift tests run props through
 `cloneProps` and the bridge into a Swift `ViewPropsDecoder`, the way Fabric does. Each update clones
 the current props and makes the result current.
 */
@interface EXTestNewComponentDescriptor : NSObject

- (instancetype)initWithDecoder:(id<EXViewPropsDecoding>)decoder;

/**
 Owns the descriptor of the component that `ExpoNativeView.registerComponent` registered for the given class.
 */
- (instancetype)initWithViewClass:(Class)viewClass;

- (instancetype)init NS_UNAVAILABLE;

/**
 Clones the current props with a JavaScript props object, given as a `facebook::jsi::Runtime *` and a
 pointer to the `facebook::jsi::Value`, and returns the decoded props of the result.
 */
- (nullable id)updateWithRuntime:(void *)runtime props:(const void *)props NS_SWIFT_NAME(update(runtime:props:));

/**
 Clones the current props with props as `folly::dynamic`, built from a dictionary of strings and
 numbers, and returns the decoded props of the result.
 */
- (nullable id)updateWithDynamicProps:(NSDictionary<NSString *, id> *)props NS_SWIFT_NAME(update(dynamicProps:));

/**
 Builds `folly::dynamic` props from the dictionary once, for `updateWithPreparedDynamicProps`, so a benchmark
 doesn't measure the conversion of the dictionary.
 */
- (void)prepareDynamicProps:(NSDictionary<NSString *, id> *)props NS_SWIFT_NAME(prepare(dynamicProps:));

/**
 Clones the current props with a copy of the props that `prepareDynamicProps:` built, and returns the decoded
 props of the result.
 */
- (nullable id)updateWithPreparedDynamicProps NS_SWIFT_NAME(updateWithPreparedDynamicProps());

/**
 Creates a shadow node with the current props, lays it out with Yoga as the root of a tree no larger than
 `maximumSize`, and returns the size of its frame.
 */
- (CGSize)layoutSizeWithMaximumSize:(CGSize)maximumSize NS_SWIFT_NAME(layoutSize(maximumSize:));

/**
 Like `layoutSizeWithMaximumSize:`, with the given font size multiplier and number of pixels in a point in the layout
 context.
 */
- (CGSize)layoutSizeWithMaximumSize:(CGSize)maximumSize
                 fontSizeMultiplier:(CGFloat)fontSizeMultiplier
                   pointScaleFactor:(CGFloat)pointScaleFactor
    NS_SWIFT_NAME(layoutSize(maximumSize:fontSizeMultiplier:pointScaleFactor:));

/**
 Like `layoutSizeWithMaximumSize:`, after the view reported the given intrinsic content size to the state of the shadow
 node, as a mounted view does. A node without a state, of a view that doesn't report its size, keeps no size.
 */
- (CGSize)layoutSizeWithMaximumSize:(CGSize)maximumSize
               intrinsicContentSize:(CGSize)intrinsicContentSize
    NS_SWIFT_NAME(layoutSize(maximumSize:intrinsicContentSize:));

/**
 Drops the current props, as Fabric does when the view's shadow node goes away.
 */
- (void)reset;

/**
 The `opacity` of the current props, one of the base view props that React Native parses.
 */
@property (nonatomic, readonly) float opacity;

/**
 The name of the component that the descriptor creates.
 */
@property (nonatomic, readonly) NSString *componentName;

@end

NS_ASSUME_NONNULL_END
