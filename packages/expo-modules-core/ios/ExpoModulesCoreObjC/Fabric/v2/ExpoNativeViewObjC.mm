// Copyright 2026-present 650 Industries. All rights reserved.

#import <ExpoModulesCore/ExpoNativeViewObjC.h>
#import <ExpoModulesCore/ExpoSwiftUIViewObjC.h>
#import <ExpoModulesCore/NewComponentDescriptor.h>
#import <ExpoModulesCore/NewComponentRegistry.h>
#import <ExpoModulesCore/ObjCPropsDecoder.h>
#import <ExpoModulesCore/ViewEventDispatch.h>

#import <React/RCTAssert.h>
#import <React/RCTComponentViewFactory.h>
#import <React/RCTLog.h>

#import <objc/runtime.h>

#include <cmath>
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>
#include <utility>

namespace react = facebook::react;
namespace jsi = facebook::jsi;
namespace views = expo::views;

namespace {

/**
 The number of `performWithSynchronousEvents:` calls that run on the current thread.
 */
thread_local int synchronousViewEventsDepth = 0;

/**
 Returns the dimension of an intrinsic content size for Yoga: a dimension without an intrinsic size
 (`UIViewNoIntrinsicMetric`) and a dimension that isn't finite are 0.
 */
float yogaDimension(CGFloat dimension)
{
  return std::isfinite(dimension) && dimension > 0 ? static_cast<float>(dimension) : 0;
}

/**
 How many intrinsic content sizes a view commits synchronously in one turn of the main queue. A view whose size changes
 with its frame reports a new size after each layout, so without a limit the main thread would never get back to the
 run loop. The view keeps the next sizes of the turn, and sends the last one in the next turn. That size waits for the
 beat on the JavaScript thread.
 */
constexpr int immediateSizeUpdatesPerTurn = 2;

/**
 Decodes no props. The flavor of a class that wasn't registered with a decoder gets it, so Fabric can
 still create the component.
 */
class NoPropsDecoder final : public views::NewPropsDecoder {
public:
  views::DecodedProps decode(jsi::Runtime &, const jsi::Value &, const views::DecodedProps &previous) const override
  {
    return previous;
  }

  std::vector<std::string> propNames() const override
  {
    return {};
  }

  views::DecodedProps decodeValues(
    jsi::Runtime &,
    const std::vector<std::pair<size_t, jsi::Value>> &,
    const views::DecodedProps &previous) const override
  {
    return previous;
  }

  views::DecodedProps decodeDynamicValues(
    const std::vector<std::pair<size_t, const folly::dynamic *>> &,
    const views::DecodedProps &previous) const override
  {
    return previous;
  }
};

/**
 The flavors of the registered classes, keyed by the class. A flavor must stay alive at the same address
 after reloads, because its name is the component handle. Classes are never unloaded, so a class is a
 stable key. The name of a flavor is the component name, which doesn't have to be the class name.
 Accessed only on the main thread.
 */
std::unordered_map<Class, std::shared_ptr<const views::NewComponentFlavor>> &componentFlavors()
{
  static std::unordered_map<Class, std::shared_ptr<const views::NewComponentFlavor>> flavors;
  return flavors;
}

std::shared_ptr<const views::NewComponentFlavor> makeComponentFlavor(
  Class viewClass,
  std::string name,
  std::shared_ptr<const views::NewPropsDecoder> decoder,
  EXViewMeasureContentBlock _Nullable measureContent = nil,
  bool reportsIntrinsicContentSize = false
)
{
  // SwiftUI renders the children of these views and places the views.
  bool isSwiftUIView = [viewClass isSubclassOfClass:[ExpoSwiftUIViewObjC class]];
#if !TARGET_OS_OSX
  isSwiftUIView = isSwiftUIView || [viewClass isSubclassOfClass:[ExpoSwiftUIViewObjCDev class]];
#endif
  auto flavor = views::NewComponentFlavor{
    .name = std::move(name),
    .decoder = std::move(decoder),
    .keepsDirectChildren = isSwiftUIView,
    .hasZeroContentOrigin = isSwiftUIView,
    .reportsIntrinsicContentSize = reportsIntrinsicContentSize,
  };
  if (measureContent != nil) {
    flavor.measureContent = [measureContent](
                              const views::DecodedProps &props,
                              const react::LayoutConstraints &constraints,
                              const react::LayoutContext &context
                            ) {
      const CGSize size = measureContent(
        props.get(),
        CGSizeMake(constraints.maximumSize.width, constraints.maximumSize.height),
        context.fontSizeMultiplier
      );
      return react::Size{.width = size.width, .height = size.height};
    };
  }
  return std::make_shared<const views::NewComponentFlavor>(std::move(flavor));
}

} // namespace

namespace expo::views {

bool isDispatchingSynchronousViewEvents() noexcept
{
  return synchronousViewEventsDepth > 0;
}

react::ComponentDescriptorProvider componentDescriptorProvider(Class viewClass)
{
  auto &flavor = componentFlavors()[viewClass];

  if (!flavor) {
    const char *className = class_getName(viewClass);
    RCTLogError(@"The view class '%s' isn't registered with a props decoder, so its props aren't decoded", className);
    flavor = makeComponentFlavor(viewClass, className, std::make_shared<NoPropsDecoder>());
  }
  return NewComponentDescriptor::provider(flavor);
}

} // namespace expo::views

// The header adopts the protocol in a category without an implementation, which doesn't register the conformance at
// runtime. This class extension registers it, so `conformsToProtocol:` and Swift's dynamic casts find it.
@interface ExpoNativeViewObjC () <EXViewEventEmitting>
@end

@implementation ExpoNativeViewObjC {
  // Guards `_eventEmitter`: Fabric sets it on the main thread, and events can be dispatched from any thread.
  std::mutex _eventEmitterMutex;
  // The state of the shadow node. Only the views whose flavor reports the intrinsic content size have it.
  std::shared_ptr<const views::NewViewShadowNode::ConcreteState> _state;
  // The sizes that the view committed synchronously in the current turn of the main queue.
  int _immediateSizeUpdatesInTurn;
  // Whether the view reached the limit of the current turn and sends its size in the next turn.
  BOOL _sendsSizeInNextTurn;
  // The last intrinsic content size that the view sent. Fabric mounts a committed size only in the next mount
  // transaction, and an asynchronous size waits for the beat, so `_state` can have an older size.
  std::optional<react::Size> _sentIntrinsicContentSize;
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    // `finalizeUpdates:` reads the props as `NewViewProps`, so the default props must be of that type too.
    _props = views::NewViewShadowNode::defaultSharedProps();
  }
  return self;
}

#pragma mark - RCTComponentViewProtocol

+ (react::ComponentDescriptorProvider)componentDescriptorProvider
{
  return views::componentDescriptorProvider(self);
}

+ (BOOL)shouldBeRecycled
{
  // Like the views of `ExpoFabricViewObjC`, the views aren't recycled.
  return NO;
}

- (void)updateEventEmitter:(const react::EventEmitter::Shared &)eventEmitter
{
  std::lock_guard<std::mutex> lock(_eventEmitterMutex);
  [super updateEventEmitter:eventEmitter];
}

- (void)updateState:(const react::State::Shared &)state oldState:(const react::State::Shared &)oldState
{
  _state = std::static_pointer_cast<const views::NewViewShadowNode::ConcreteState>(state);
}

#if REACT_NATIVE_TARGET_VERSION >= 87
- (void)updateLayoutMetrics:(const react::LayoutMetrics &)layoutMetrics
           oldLayoutMetrics:(const react::LayoutMetrics &)oldLayoutMetrics
{
  BOOL fontSizeMultiplierChanged = layoutMetrics.fontSizeMultiplier != _layoutMetrics.fontSizeMultiplier;
  [super updateLayoutMetrics:layoutMetrics oldLayoutMetrics:oldLayoutMetrics];
  // A new multiplier can leave the frame the same, and then UIKit doesn't lay out the view again.
  if (fontSizeMultiplierChanged) {
    [self setNeedsLayout];
  }
}

- (CGFloat)fontSizeMultiplier
{
  return _layoutMetrics.fontSizeMultiplier;
}
#else
// The layout metrics of React Native before 0.87 don't have the multiplier.
- (CGFloat)fontSizeMultiplier
{
  return 1;
}
#endif

- (void)finalizeUpdates:(RNComponentViewUpdateMask)updateMask
{
  [super finalizeUpdates:updateMask];

  if (updateMask & RNComponentViewUpdateMaskProps) {
    const auto &props = static_cast<const views::NewViewProps &>(*_props);
    [self updateDecodedProps:props.decodedProps.get()];
  }
  // The props are applied, so the intrinsic content size is current. A new view gets its first state here.
  if (updateMask & RNComponentViewUpdateMaskState) {
    [self reportIntrinsicContentSize];
  }
}

#pragma mark - Intrinsic content size

- (void)invalidateIntrinsicContentSize
{
  [super invalidateIntrinsicContentSize];
  [self reportIntrinsicContentSize];
}

/**
 Sends the intrinsic content size of the view to the state of its shadow node, so Yoga measures the view with it. Does
 nothing for a view without a state, which Yoga doesn't measure with it.
 */
- (void)reportIntrinsicContentSize
{
  if (!_state) {
    return;
  }
  RCTAssertMainQueue();

  if (_immediateSizeUpdatesInTurn >= immediateSizeUpdatesPerTurn) {
    // An `unstable_Immediate` update of any view commits all the queued updates, so a size that the view queued now
    // could still commit in this turn.
    _sendsSizeInNextTurn = YES;
    return;
  }
  // `unstable_Immediate` commits the size before the frame ends, so the view doesn't show its old size for a frame.
  if (![self sendIntrinsicContentSizeWithUpdateMode:react::EventQueue::UpdateMode::unstable_Immediate]) {
    return;
  }
  if (_immediateSizeUpdatesInTurn++ == 0) {
    __weak ExpoNativeViewObjC *weakSelf = self;
    dispatch_async(dispatch_get_main_queue(), ^{
      ExpoNativeViewObjC *strongSelf = weakSelf;
      if (strongSelf == nil) {
        return;
      }
      strongSelf->_immediateSizeUpdatesInTurn = 0;
      if (strongSelf->_sendsSizeInNextTurn) {
        strongSelf->_sendsSizeInNextTurn = NO;
        [strongSelf sendIntrinsicContentSizeWithUpdateMode:react::EventQueue::UpdateMode::Asynchronous];
      }
    });
  }
}

/**
 Sends the intrinsic content size of the view to the state of its shadow node with the update mode. Returns `NO` when
 the view already sent that size.
 */
- (BOOL)sendIntrinsicContentSizeWithUpdateMode:(react::EventQueue::UpdateMode)updateMode
{
  if (!_state) {
    return NO;
  }
  const CGSize size = self.intrinsicContentSize;
  const react::Size intrinsicContentSize{.width = yogaDimension(size.width), .height = yogaDimension(size.height)};

  if (intrinsicContentSize == _sentIntrinsicContentSize.value_or(_state->getData().intrinsicContentSize)) {
    return NO;
  }
  _sentIntrinsicContentSize = intrinsicContentSize;
  _state->updateState(
    [intrinsicContentSize](const views::NewViewState &oldData) -> views::NewViewShadowNode::ConcreteState::SharedData {
      // Returning `nullptr` cancels the update, so an update that an earlier one already made doesn't commit.
      if (oldData.intrinsicContentSize == intrinsicContentSize) {
        return nullptr;
      }
      return std::make_shared<const views::NewViewState>(
        views::NewViewState{.intrinsicContentSize = intrinsicContentSize}
      );
    },
    updateMode
  );
  return YES;
}

#pragma mark - Methods to override in Swift

- (void)updateDecodedProps:(nullable const void *)decodedProps
{
  // Implemented in `ExpoNativeView.swift`
}

#pragma mark - EXViewEventEmitting

- (void)dispatchEvent:(NSString *)name encodePayload:(nullable EXViewEventPayloadEncoder)encodePayload
{
  react::SharedViewEventEmitter eventEmitter;
  {
    std::lock_guard<std::mutex> lock(_eventEmitterMutex);
    eventEmitter = _eventEmitter;
  }
  views::dispatchViewEvent(eventEmitter, name, encodePayload);
}

+ (void)performWithSynchronousEvents:(NS_NOESCAPE void (^)(void))block
{
  RCTAssertMainQueue();
  struct DepthGuard {
    DepthGuard() { synchronousViewEventsDepth++; }
    ~DepthGuard() { synchronousViewEventsDepth--; }
  } guard;
  block();
}

#pragma mark - Component registration

+ (void)registerComponentViewClass:(nonnull Class)viewClass propsDecoder:(nonnull id<EXViewPropsDecoding>)propsDecoder
{
  [self registerComponentViewClass:viewClass
                     componentName:NSStringFromClass(viewClass)
                  makePropsDecoder:^{ return propsDecoder; }
                    measureContent:nil
       reportsIntrinsicContentSize:NO];
}

+ (BOOL)registerComponentViewClass:(nonnull Class)viewClass
                     componentName:(nonnull NSString *)componentName
                  makePropsDecoder:(id<EXViewPropsDecoding> _Nonnull (^ _Nonnull)(void))makePropsDecoder
                    measureContent:(nullable EXViewMeasureContentBlock)measureContent
       reportsIntrinsicContentSize:(BOOL)reportsIntrinsicContentSize
{
  RCTAssertMainQueue();

  auto &flavor = componentFlavors()[viewClass];

  if (flavor) {
    return flavor->name == componentName.UTF8String;
  }
  flavor = makeComponentFlavor(
    viewClass,
    componentName.UTF8String,
    std::make_shared<views::ObjCPropsDecoder>(makePropsDecoder),
    measureContent,
    reportsIntrinsicContentSize
  );
  [[RCTComponentViewFactory currentComponentViewFactory] registerComponentViewClass:viewClass];
  return YES;
}

@end
