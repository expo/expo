// Copyright 2026-present 650 Industries. All rights reserved.

#import <XCTest/XCTest.h>

// The tests decode props with a Hermes runtime, which a build without Hermes doesn't have.
#ifdef USE_HERMES
#import <ExpoModulesCore/ExpoNativeViewObjC.h>
#import <ExpoModulesCore/ExpoSwiftUIViewObjC.h>
#import <ExpoModulesCore/NewComponentRegistry.h>
#import <ExpoModulesCore/NewViewProps.h>
#import <ExpoModulesCore/NewViewShadowNode.h>
#import <React/RCTLog.h>

#include <algorithm>
#include <memory>
#include <string>
#include <vector>

#include <hermes/hermes.h>
#include <react/renderer/core/EventBeat.h>
#include <react/renderer/core/EventDispatcher.h>
#include <react/renderer/core/EventQueueProcessor.h>
#include <react/renderer/core/LayoutContext.h>
#include <react/renderer/core/LayoutableShadowNode.h>
#include <react/renderer/core/PropsParserContext.h>
#include <react/renderer/core/StateUpdate.h>
#include <react/renderer/runtimescheduler/RuntimeScheduler.h>
#include <react/utils/ContextContainer.h>

namespace jsi = facebook::jsi;
namespace react = facebook::react;
namespace views = expo::views;

/**
 Records the decoded props that `finalizeUpdates:` passes to it.
 */
@interface RecordingNativeViewObjC : ExpoNativeViewObjC
@property (nonatomic) NSInteger updateCount;
@property (nonatomic, nullable) id lastDecodedProps;
@end

@implementation RecordingNativeViewObjC

- (void)updateDecodedProps:(nullable const void *)decodedProps
{
  self.updateCount++;
  self.lastDecodedProps = (__bridge id)decodedProps;
}

@end

/**
 The component view of a SwiftUI view.
 */
@interface TestSwiftUIViewObjC : ExpoSwiftUIViewObjC
@end

@implementation TestSwiftUIViewObjC
@end

/**
 The component view of a view that measures its content.
 */
@interface MeasuredNativeViewObjC : ExpoNativeViewObjC
@end

@implementation MeasuredNativeViewObjC
@end

/**
 The component view of a view that reports its intrinsic content size, which the test sets.
 */
@interface SelfSizingNativeViewObjC : ExpoNativeViewObjC
@property (nonatomic) CGSize testIntrinsicContentSize;
@end

@implementation SelfSizingNativeViewObjC

- (CGSize)intrinsicContentSize
{
  return self.testIntrinsicContentSize;
}

@end

/**
 The component view of a view that has a measure function and reports its intrinsic content size.
 */
@interface MeasuredSelfSizingNativeViewObjC : ExpoNativeViewObjC
@end

@implementation MeasuredSelfSizingNativeViewObjC
@end

/**
 The component view of a view whose measure function returns any size, also one outside of the constraints.
 */
@interface SizedNativeViewObjC : ExpoNativeViewObjC
@end

@implementation SizedNativeViewObjC
@end

#if !TARGET_OS_OSX
/**
 The component view of a SwiftUI view in debug builds.
 */
@interface TestSwiftUIViewObjCDev : ExpoSwiftUIViewObjCDev
@end

@implementation TestSwiftUIViewObjCDev
@end
#endif

namespace {

/**
 A shadow node that the descriptor of a component creates. It keeps the descriptor, because the family of the node
 refers to it.
 */
struct TestShadowNode {
  react::ComponentDescriptor::Unique descriptor;
  std::shared_ptr<react::ShadowNode> node;
};

TestShadowNode createShadowNode(const react::ComponentDescriptorProvider &provider)
{
  auto contextContainer = std::make_shared<react::ContextContainer>();
  auto descriptor = provider.constructor(react::ComponentDescriptorParameters{
    .eventDispatcher = {},
    .contextContainer = contextContainer,
    .flavor = provider.flavor,
  });
  react::PropsParserContext context{-1, *contextContainer};
  auto props = descriptor->cloneProps(context, nullptr, react::RawProps());
  auto family = descriptor->createFamily({.tag = 1, .surfaceId = 1, .instanceHandle = nullptr});
  auto node = descriptor->createShadowNode({.props = props}, family);
  return {.descriptor = std::move(descriptor), .node = std::move(node)};
}

} // namespace

/**
 Decodes the `title` prop into a new object.
 */
@interface NewObjectViewPropsDecoder : NSObject <EXViewPropsDecoding>
@end

@implementation NewObjectViewPropsDecoder

- (nullable const void *)decodeProps:(const void *)props
                             runtime:(const void *)runtime
                            previous:(nullable const void *)previous
{
  return (__bridge_retained const void *)[NSObject new];
}

- (NSArray<NSString *> *)propNames
{
  return @[ @"title" ];
}

- (nullable const void *)decodeValues:(const void *const _Nonnull *)values
                              indexes:(const NSInteger *)indexes
                                count:(NSInteger)count
                              runtime:(const void *)runtime
                             previous:(nullable const void *)previous
{
  return (__bridge_retained const void *)[NSObject new];
}

- (BOOL)withRuntimeForCurrentThread:(NS_NOESCAPE void (^)(const void *runtime))block
{
  return NO;
}

- (void)didSkipProps:(NSArray<NSString *> *)propNames
{
}

@end

namespace {

/**
 Counts the beats that the event queue requests. The tests don't run the beat, so an update that waits for it stays in
 the queue.
 */
class TestEventBeat : public react::EventBeat {
public:
  using EventBeat::EventBeat;

  void request() const override
  {
    requestCount++;
    EventBeat::request();
  }

  mutable int requestCount = 0;
};

/**
 The initial states of shadow nodes of `SelfSizingNativeViewObjC`. Their families send the state updates to one event
 dispatcher that records the updates that it commits. A state refers to its family weakly, so the families are kept
 here, as the shadow nodes keep them.
 */
struct TestSelfSizingStates {
  std::unique_ptr<react::RuntimeScheduler> runtimeScheduler;
  std::shared_ptr<std::vector<react::StateUpdate>> committedUpdates;
  const TestEventBeat *eventBeat;
  std::shared_ptr<react::EventDispatcher> eventDispatcher;
  react::ComponentDescriptor::Unique descriptor;
  std::vector<react::ShadowNodeFamily::Shared> families;
  std::vector<react::State::Shared> initialStates;

  long committedUpdatesCount(size_t index) const
  {
    return std::count_if(committedUpdates->begin(), committedUpdates->end(), [&](const react::StateUpdate &update) {
      return update.family == families[index];
    });
  }
};

TestSelfSizingStates createSelfSizingStates(int count)
{
  [ExpoNativeViewObjC registerComponentViewClass:[SelfSizingNativeViewObjC class]
                                   componentName:@"SelfSizingNativeViewObjC"
                                makePropsDecoder:^{ return [NewObjectViewPropsDecoder new]; }
                                  measureContent:nil
                     reportsIntrinsicContentSize:YES];
  TestSelfSizingStates state;
  state.runtimeScheduler = std::make_unique<react::RuntimeScheduler>([](std::function<void(jsi::Runtime &)> &&) {});
  state.committedUpdates = std::make_shared<std::vector<react::StateUpdate>>();
  react::StatePipe statePipe = [committedUpdates = state.committedUpdates](const react::StateUpdate &update) {
    committedUpdates->push_back(update);
  };
  auto eventBeat =
    std::make_unique<TestEventBeat>(std::make_shared<react::EventBeat::OwnerBox>(), *state.runtimeScheduler);
  state.eventBeat = eventBeat.get();
  state.eventDispatcher = std::make_shared<react::EventDispatcher>(
    react::EventQueueProcessor({}, {}, statePipe, {}),
    std::move(eventBeat),
    statePipe,
    std::weak_ptr<react::EventLogger>()
  );

  auto contextContainer = std::make_shared<react::ContextContainer>();
  auto provider = views::componentDescriptorProvider([SelfSizingNativeViewObjC class]);
  state.descriptor = provider.constructor(react::ComponentDescriptorParameters{
    .eventDispatcher = state.eventDispatcher,
    .contextContainer = contextContainer,
    .flavor = provider.flavor,
  });
  react::PropsParserContext context{-1, *contextContainer};
  auto props = state.descriptor->cloneProps(context, nullptr, react::RawProps());
  for (int tag = 1; tag <= count; tag++) {
    auto family = state.descriptor->createFamily({.tag = tag, .surfaceId = 1, .instanceHandle = nullptr});
    state.initialStates.push_back(state.descriptor->createInitialState(props, family));
    state.families.push_back(family);
  }
  return state;
}

} // namespace

@interface ExpoNativeViewObjCTests : XCTestCase
@end

@implementation ExpoNativeViewObjCTests

- (void)setUp
{
  [ExpoNativeViewObjC registerComponentViewClass:[RecordingNativeViewObjC class]
                                    propsDecoder:[NewObjectViewPropsDecoder new]];
}

- (void)testComponentDescriptorProviderKeepsTheFlavorOfTheClass
{
  auto first = [RecordingNativeViewObjC componentDescriptorProvider];
  auto second = [RecordingNativeViewObjC componentDescriptorProvider];

  XCTAssertEqual(std::string(first.name), "RecordingNativeViewObjC");
  XCTAssertEqual(first.handle, second.handle);
  XCTAssertEqual(first.flavor, second.flavor);
}

- (void)testFinalizeUpdatesPassesTheDecodedProps
{
  auto provider = [RecordingNativeViewObjC componentDescriptorProvider];
  auto contextContainer = std::make_shared<react::ContextContainer>();
  auto descriptor = provider.constructor(react::ComponentDescriptorParameters{
    .eventDispatcher = {},
    .contextContainer = contextContainer,
    .flavor = provider.flavor,
  });

  auto runtime = facebook::hermes::makeHermesRuntime();
  auto value = runtime->evaluateJavaScript(std::make_shared<jsi::StringBuffer>("({ title: 'Title' })"), "test");
  react::PropsParserContext context{-1, *contextContainer};
  auto props = descriptor->cloneProps(context, nullptr, react::RawProps(*runtime, value));
  id decodedProps = (__bridge id) static_cast<const views::NewViewProps &>(*props).decodedProps.get();
  XCTAssertNotNil(decodedProps);

  RecordingNativeViewObjC *view = [RecordingNativeViewObjC new];
  [view updateProps:props oldProps:view.props];
  [view finalizeUpdates:RNComponentViewUpdateMaskProps];

  XCTAssertEqual(view.updateCount, 1);
  XCTAssertEqual(view.lastDecodedProps, decodedProps);

  // Updates without new props don't pass the decoded props again.
  [view finalizeUpdates:RNComponentViewUpdateMaskNone];
  XCTAssertEqual(view.updateCount, 1);
}

#if REACT_NATIVE_TARGET_VERSION >= 87
- (void)testANewFontSizeMultiplierLaysOutTheViewAgain
{
  RecordingNativeViewObjC *view = [RecordingNativeViewObjC new];
  react::LayoutMetrics layoutMetrics;
  layoutMetrics.frame = react::Rect{.origin = {0, 0}, .size = {100, 20}};
  [view updateLayoutMetrics:layoutMetrics oldLayoutMetrics:react::EmptyLayoutMetrics];
  [view layoutIfNeeded];
  XCTAssertEqual(view.fontSizeMultiplier, 1);

  // The frame stays the same, so only the new multiplier can make the view lay out again.
  auto scaledLayoutMetrics = layoutMetrics;
  scaledLayoutMetrics.fontSizeMultiplier = 1.5;
  [view updateLayoutMetrics:scaledLayoutMetrics oldLayoutMetrics:layoutMetrics];

  XCTAssertEqual(view.fontSizeMultiplier, 1.5);
  XCTAssertTrue(view.layer.needsLayout);
}
#endif

- (void)testOnlySwiftUIViewsKeepTheirDirectChildren
{
  [ExpoNativeViewObjC registerComponentViewClass:[TestSwiftUIViewObjC class]
                                    propsDecoder:[NewObjectViewPropsDecoder new]];
  auto keepsDirectChildren = [](Class viewClass) {
    return createShadowNode(views::componentDescriptorProvider(viewClass))
      .node->getTraits()
      .check(react::ShadowNodeTraits::Trait::ChildrenFormStackingContext);
  };

  // Each direct child of a SwiftUI view is an element of its `children`, so Fabric must not flatten it.
  XCTAssertTrue(keepsDirectChildren([TestSwiftUIViewObjC class]));
  XCTAssertFalse(keepsDirectChildren([RecordingNativeViewObjC class]));
#if !TARGET_OS_OSX
  [ExpoNativeViewObjC registerComponentViewClass:[TestSwiftUIViewObjCDev class]
                                    propsDecoder:[NewObjectViewPropsDecoder new]];
  XCTAssertTrue(keepsDirectChildren([TestSwiftUIViewObjCDev class]));
#endif
}

#if !TARGET_OS_OSX
- (void)testDebugSwiftUIViewLogsAnErrorInAUIKitView
{
  [ExpoNativeViewObjC registerComponentViewClass:[TestSwiftUIViewObjCDev class]
                                    propsDecoder:[NewObjectViewPropsDecoder new]];
  TestSwiftUIViewObjCDev *view = [TestSwiftUIViewObjCDev new];
  UIView *parent = [UIView new];
  NSMutableArray<NSString *> *errors = [NSMutableArray new];

  RCTPerformBlockWithLogFunction(
      ^{
        [parent addSubview:view];
      },
      ^(RCTLogLevel level, RCTLogSource source, NSString *fileName, NSNumber *lineNumber, NSString *message) {
        if (level == RCTLogLevelError) {
          [errors addObject:message];
        }
      });

  XCTAssertEqual(view.superview, parent);
  XCTAssertTrue(view.hidden);
  XCTAssertEqual(errors.count, 1u);
  XCTAssertTrue([errors.firstObject containsString:@"TestSwiftUIViewObjCDev"]);
  XCTAssertTrue([errors.firstObject containsString:@"<Host>"]);
}
#endif

- (void)testMeasuringSkipsTheLayoutOriginOfSwiftUIViews
{
  [ExpoNativeViewObjC registerComponentViewClass:[TestSwiftUIViewObjC class]
                                    propsDecoder:[NewObjectViewPropsDecoder new]];
  // The offset that `measure()` adds for a view to the positions of its descendants, for a view at (30, 40).
  auto contentOriginOffset = [](Class viewClass, bool includeTransform) {
    auto shadowNode = createShadowNode(views::componentDescriptorProvider(viewClass));
    auto &node = static_cast<react::LayoutableShadowNode &>(*shadowNode.node);
    auto layoutMetrics = node.getLayoutMetrics();
    layoutMetrics.frame.origin = {.x = 30, .y = 40};
    node.setLayoutMetrics(layoutMetrics);
    return node.getContentOriginOffset(includeTransform);
  };

  // SwiftUI places the view, not Yoga, so the offset takes its layout origin away.
  auto swiftUIOffset = contentOriginOffset([TestSwiftUIViewObjC class], true);
  XCTAssertEqual(swiftUIOffset.x, -30);
  XCTAssertEqual(swiftUIOffset.y, -40);

  // Without the transform, the caller asks for a scroll offset, which the view doesn't have.
  auto scrollOffset = contentOriginOffset([TestSwiftUIViewObjC class], false);
  XCTAssertEqual(scrollOffset.x, 0);
  XCTAssertEqual(scrollOffset.y, 0);

  auto uiKitOffset = contentOriginOffset([RecordingNativeViewObjC class], true);
  XCTAssertEqual(uiKitOffset.x, 0);
  XCTAssertEqual(uiKitOffset.y, 0);
}

- (void)testOnlyNewDecodedPropsDirtyTheMeasurementOfAMeasurableView
{
  [ExpoNativeViewObjC registerComponentViewClass:[MeasuredNativeViewObjC class]
                                   componentName:@"MeasuredNativeViewObjC"
                                makePropsDecoder:^{ return [NewObjectViewPropsDecoder new]; }
                                  measureContent:^CGSize(const void *, CGSize, CGFloat) {
                                    return CGSizeMake(10, 10);
                                  }
                     reportsIntrinsicContentSize:NO];
  auto contextContainer = std::make_shared<react::ContextContainer>();
  auto makeDescriptor = [&](Class viewClass) {
    auto provider = views::componentDescriptorProvider(viewClass);
    return provider.constructor(react::ComponentDescriptorParameters{
      .eventDispatcher = {},
      .contextContainer = contextContainer,
      .flavor = provider.flavor,
    });
  };
  auto parentDescriptor = makeDescriptor([RecordingNativeViewObjC class]);
  auto childDescriptor = makeDescriptor([MeasuredNativeViewObjC class]);

  react::PropsParserContext context{-1, *contextContainer};
  auto runtime = facebook::hermes::makeHermesRuntime();
  auto cloneProps = [&](const react::ComponentDescriptor &descriptor, const react::Props::Shared &props, const char *source) {
    auto value = runtime->evaluateJavaScript(std::make_shared<jsi::StringBuffer>(source), "test");
    return descriptor.cloneProps(context, props, react::RawProps(*runtime, value));
  };

  auto child = childDescriptor->createShadowNode(
    {.props = cloneProps(*childDescriptor, nullptr, "({ title: 'Title' })")},
    childDescriptor->createFamily({.tag = 2, .surfaceId = 1, .instanceHandle = nullptr})
  );
  XCTAssertTrue(child->getTraits().check(react::ShadowNodeTraits::Trait::MeasurableYogaNode));
  XCTAssertTrue(child->getTraits().check(react::ShadowNodeTraits::Trait::LeafYogaNode));

  auto children = std::make_shared<const std::vector<std::shared_ptr<const react::ShadowNode>>>(
    std::vector<std::shared_ptr<const react::ShadowNode>>{child}
  );
  auto parent = parentDescriptor->createShadowNode(
    {.props = parentDescriptor->cloneProps(context, nullptr, react::RawProps()), .children = children},
    parentDescriptor->createFamily({.tag = 1, .surfaceId = 1, .instanceHandle = nullptr})
  );
  XCTAssertFalse(parent->getTraits().check(react::ShadowNodeTraits::Trait::MeasurableYogaNode));
  static_cast<react::LayoutableShadowNode &>(*parent).layoutTree(
    react::LayoutContext{}, react::LayoutConstraints{.maximumSize = {.width = 100, .height = 100}}
  );

  const auto &measuredChild = parent->getChildren().at(0);
  auto isLayoutClean = [](const std::shared_ptr<react::ShadowNode> &node) {
    return static_cast<const react::LayoutableShadowNode &>(*node).getIsLayoutClean();
  };
  auto cloneChild = [&](const char *source) {
    return childDescriptor->cloneShadowNode(
      *measuredChild, {.props = cloneProps(*childDescriptor, measuredChild->getProps(), source)}
    );
  };
  XCTAssertTrue(static_cast<const react::LayoutableShadowNode &>(*measuredChild).getIsLayoutClean());

  // A base view prop that isn't a layout style keeps the decoded props, so the measured size stays.
  XCTAssertTrue(isLayoutClean(cloneChild("({ opacity: 0.5 })")));
  // New decoded props can change the measured size.
  XCTAssertFalse(isLayoutClean(cloneChild("({ title: 'New title' })")));
}

- (void)testTheMeasuredSizeIsFiniteAndWithinTheConstraints
{
  auto measuredSize = std::make_shared<CGSize>(CGSizeZero);
  [ExpoNativeViewObjC registerComponentViewClass:[SizedNativeViewObjC class]
                                   componentName:@"SizedNativeViewObjC"
                                makePropsDecoder:^{ return [NewObjectViewPropsDecoder new]; }
                                  measureContent:^CGSize(const void *, CGSize, CGFloat) {
                                    return *measuredSize;
                                  }
                     reportsIntrinsicContentSize:NO];
  auto contextContainer = std::make_shared<react::ContextContainer>();
  auto provider = views::componentDescriptorProvider([SizedNativeViewObjC class]);
  auto descriptor = provider.constructor(react::ComponentDescriptorParameters{
    .eventDispatcher = {},
    .contextContainer = contextContainer,
    .flavor = provider.flavor,
  });
  react::PropsParserContext context{-1, *contextContainer};
  auto node = descriptor->createShadowNode(
    {.props = descriptor->cloneProps(context, nullptr, react::RawProps())},
    descriptor->createFamily({.tag = 1, .surfaceId = 1, .instanceHandle = nullptr})
  );
  auto measure = [&](CGSize size, react::Size maximumSize) {
    *measuredSize = size;
    return static_cast<const react::LayoutableShadowNode &>(*node).measureContent(
      react::LayoutContext{},
      react::LayoutConstraints{.minimumSize = {.width = 10, .height = 10}, .maximumSize = maximumSize}
    );
  };

  // A size outside of the constraints is clamped to them.
  auto clampedSize = measure(CGSizeMake(5, 500), {.width = 100, .height = 100});
  XCTAssertEqual(clampedSize.width, 10);
  XCTAssertEqual(clampedSize.height, 100);

  // A dimension that isn't finite is 0, so it gets the minimum, also when the maximum is infinite.
  auto finiteSize = measure(CGSizeMake(NAN, INFINITY), {.width = 100, .height = INFINITY});
  XCTAssertEqual(finiteSize.width, 10);
  XCTAssertEqual(finiteSize.height, 10);
}

- (void)testOnlyANewIntrinsicContentSizeDirtiesTheMeasurementOfASelfSizingView
{
  [ExpoNativeViewObjC registerComponentViewClass:[SelfSizingNativeViewObjC class]
                                   componentName:@"SelfSizingNativeViewObjC"
                                makePropsDecoder:^{ return [NewObjectViewPropsDecoder new]; }
                                  measureContent:nil
                     reportsIntrinsicContentSize:YES];
  auto contextContainer = std::make_shared<react::ContextContainer>();
  auto provider = views::componentDescriptorProvider([SelfSizingNativeViewObjC class]);
  auto descriptor = provider.constructor(react::ComponentDescriptorParameters{
    .eventDispatcher = {},
    .contextContainer = contextContainer,
    .flavor = provider.flavor,
  });
  react::PropsParserContext context{-1, *contextContainer};
  auto props = descriptor->cloneProps(context, nullptr, react::RawProps());
  auto family = descriptor->createFamily({.tag = 1, .surfaceId = 1, .instanceHandle = nullptr});
  auto initialState = descriptor->createInitialState(props, family);
  XCTAssertTrue(initialState != nullptr);

  auto node = descriptor->createShadowNode({.props = props, .state = initialState}, family);
  XCTAssertTrue(node->getTraits().check(react::ShadowNodeTraits::Trait::MeasurableYogaNode));
  XCTAssertTrue(node->getTraits().check(react::ShadowNodeTraits::Trait::LeafYogaNode));

  auto layoutSize = [](const std::shared_ptr<react::ShadowNode> &node) {
    auto &layoutableNode = static_cast<react::LayoutableShadowNode &>(*node);
    layoutableNode.layoutTree(
      react::LayoutContext{}, react::LayoutConstraints{.maximumSize = {.width = 100, .height = 100}}
    );
    return layoutableNode.getLayoutMetrics().frame.size;
  };
  auto cloneWithIntrinsicContentSize = [&](const react::ShadowNode &source, react::Size size) {
    auto data = std::make_shared<const views::NewViewState>(views::NewViewState{.intrinsicContentSize = size});
    return descriptor->cloneShadowNode(source, {.state = descriptor->createState(*family, data)});
  };
  auto isLayoutClean = [](const std::shared_ptr<react::ShadowNode> &node) {
    return static_cast<const react::LayoutableShadowNode &>(*node).getIsLayoutClean();
  };

  // Before the view reports its size, the size is 0.
  XCTAssertTrue(layoutSize(node) == (react::Size{.width = 0, .height = 0}));

  auto sizedNode = cloneWithIntrinsicContentSize(*node, {.width = 40, .height = 20});
  XCTAssertFalse(isLayoutClean(sizedNode));
  XCTAssertTrue(layoutSize(sizedNode) == (react::Size{.width = 40, .height = 20}));

  // The same size in a new state keeps the measured size.
  XCTAssertTrue(isLayoutClean(cloneWithIntrinsicContentSize(*sizedNode, {.width = 40, .height = 20})));
}

- (void)testAViewWithAMeasureFunctionGetsNoStateForItsIntrinsicContentSize
{
  [ExpoNativeViewObjC registerComponentViewClass:[MeasuredSelfSizingNativeViewObjC class]
                                   componentName:@"MeasuredSelfSizingNativeViewObjC"
                                makePropsDecoder:^{ return [NewObjectViewPropsDecoder new]; }
                                  measureContent:^CGSize(const void *, CGSize, CGFloat) {
                                    return CGSizeMake(10, 10);
                                  }
                     reportsIntrinsicContentSize:YES];
  auto contextContainer = std::make_shared<react::ContextContainer>();
  auto provider = views::componentDescriptorProvider([MeasuredSelfSizingNativeViewObjC class]);
  auto descriptor = provider.constructor(react::ComponentDescriptorParameters{
    .eventDispatcher = {},
    .contextContainer = contextContainer,
    .flavor = provider.flavor,
  });
  react::PropsParserContext context{-1, *contextContainer};
  auto props = descriptor->cloneProps(context, nullptr, react::RawProps());
  auto family = descriptor->createFamily({.tag = 1, .surfaceId = 1, .instanceHandle = nullptr});

  XCTAssertTrue(descriptor->createInitialState(props, family) == nullptr);
}

- (void)testAMountedViewCommitsItsIntrinsicContentSizeBeforeTheFrameEnds
{
  auto selfSizing = createSelfSizingStates(1);
  SelfSizingNativeViewObjC *view = [SelfSizingNativeViewObjC new];
  view.testIntrinsicContentSize = CGSizeMake(40, 20);
  [view updateState:selfSizing.initialStates[0] oldState:nullptr];
  [view finalizeUpdates:RNComponentViewUpdateMaskState];

  // An update that waited for the beat on the JavaScript thread would show the view at 0x0 for a frame.
  XCTAssertEqual(selfSizing.committedUpdates->size(), 1UL);
  XCTAssertEqual(selfSizing.eventBeat->requestCount, 0);
  auto data = std::static_pointer_cast<const views::NewViewState>(
    selfSizing.committedUpdates->at(0).callback(std::make_shared<const views::NewViewState>())
  );
  XCTAssertTrue(data->intrinsicContentSize == (react::Size{.width = 40, .height = 20}));
}

- (void)testAViewCommitsTwoIntrinsicContentSizesInOneTurnOfTheMainQueue
{
  auto selfSizing = createSelfSizingStates(1);
  SelfSizingNativeViewObjC *view = [SelfSizingNativeViewObjC new];
  [view updateState:selfSizing.initialStates[0] oldState:nullptr];

  // A view whose size changes with its frame reports a new size after each layout.
  for (CGFloat width : {40.0, 50.0, 60.0}) {
    view.testIntrinsicContentSize = CGSizeMake(width, 20);
    [view invalidateIntrinsicContentSize];
  }
  XCTAssertEqual(selfSizing.committedUpdates->size(), 2UL);
  XCTAssertEqual(selfSizing.eventBeat->requestCount, 0);

  [self waitForTheNextTurnOfTheMainQueue];
  // The view sends the third size in the next turn, and the size waits for the beat.
  XCTAssertEqual(selfSizing.eventBeat->requestCount, 1);

  view.testIntrinsicContentSize = CGSizeMake(70, 20);
  [view invalidateIntrinsicContentSize];
  XCTAssertEqual(selfSizing.committedUpdates->size(), 3UL);
}

- (void)testAnImmediateUpdateOfAnotherViewDoesNotCommitASizeOverTheLimit
{
  auto selfSizing = createSelfSizingStates(2);
  SelfSizingNativeViewObjC *view = [SelfSizingNativeViewObjC new];
  SelfSizingNativeViewObjC *otherView = [SelfSizingNativeViewObjC new];
  [view updateState:selfSizing.initialStates[0] oldState:nullptr];
  [otherView updateState:selfSizing.initialStates[1] oldState:nullptr];

  for (CGFloat width : {40.0, 50.0, 60.0}) {
    view.testIntrinsicContentSize = CGSizeMake(width, 20);
    [view invalidateIntrinsicContentSize];
  }
  // An `unstable_Immediate` update commits all the updates in the queue of the event dispatcher.
  otherView.testIntrinsicContentSize = CGSizeMake(10, 10);
  [otherView invalidateIntrinsicContentSize];
  XCTAssertEqual(selfSizing.committedUpdatesCount(0), 2);
  XCTAssertEqual(selfSizing.committedUpdatesCount(1), 1);

  [self waitForTheNextTurnOfTheMainQueue];
  XCTAssertEqual(selfSizing.eventBeat->requestCount, 1);
  XCTAssertEqual(selfSizing.committedUpdatesCount(0), 2);
}

- (void)testAViewSendsItsIntrinsicContentSizeOnceWhenItMounts
{
  auto selfSizing = createSelfSizingStates(1);
  SelfSizingNativeViewObjC *view = [SelfSizingNativeViewObjC new];
  [view updateState:selfSizing.initialStates[0] oldState:nullptr];

  // The view reports its size when it applies its first props and when it gets its first state. Fabric mounts the
  // committed size only in the next mount transaction, so the second report still sees the initial state.
  view.testIntrinsicContentSize = CGSizeMake(40, 20);
  [view invalidateIntrinsicContentSize];
  [view finalizeUpdates:RNComponentViewUpdateMaskState];
  view.testIntrinsicContentSize = CGSizeMake(50, 20);
  [view invalidateIntrinsicContentSize];

  XCTAssertEqual(selfSizing.committedUpdates->size(), 2UL);
  XCTAssertTrue([self sizeOfUpdate:selfSizing.committedUpdates->back()] == (react::Size{.width = 50, .height = 20}));
}

- (void)testAViewSendsTheSizeOfItsMountedStateWhenANewerSizeWaitsForTheBeat
{
  auto selfSizing = createSelfSizingStates(1);
  SelfSizingNativeViewObjC *view = [SelfSizingNativeViewObjC new];
  [view updateState:selfSizing.initialStates[0] oldState:nullptr];

  for (CGFloat width : {40.0, 50.0, 60.0}) {
    view.testIntrinsicContentSize = CGSizeMake(width, 20);
    [view invalidateIntrinsicContentSize];
  }
  // Fabric mounts the second size. The third size waits for the beat in the next turn.
  auto mountedState = std::make_shared<const views::NewViewShadowNode::ConcreteState>(
    std::make_shared<const views::NewViewState>(views::NewViewState{.intrinsicContentSize = {.width = 50, .height = 20}}),
    *selfSizing.initialStates[0]
  );
  [view updateState:mountedState oldState:selfSizing.initialStates[0]];
  [self waitForTheNextTurnOfTheMainQueue];
  XCTAssertEqual(selfSizing.eventBeat->requestCount, 1);

  view.testIntrinsicContentSize = CGSizeMake(50, 20);
  [view invalidateIntrinsicContentSize];

  // The update replaces the waiting one in the queue, so the view doesn't end at the third size.
  XCTAssertEqual(selfSizing.committedUpdates->size(), 3UL);
  XCTAssertTrue([self sizeOfUpdate:selfSizing.committedUpdates->back()] == (react::Size{.width = 50, .height = 20}));
}

/**
 The intrinsic content size that a committed update sets on a state with a different size.
 */
- (react::Size)sizeOfUpdate:(const react::StateUpdate &)update
{
  auto otherData = std::make_shared<const views::NewViewState>(
    views::NewViewState{.intrinsicContentSize = {.width = -1, .height = -1}}
  );
  auto data = std::static_pointer_cast<const views::NewViewState>(update.callback(otherData));
  return data ? data->intrinsicContentSize : react::Size{};
}

- (void)waitForTheNextTurnOfTheMainQueue
{
  XCTestExpectation *nextTurn = [self expectationWithDescription:@"The next turn of the main queue"];
  dispatch_async(dispatch_get_main_queue(), ^{
    [nextTurn fulfill];
  });
  [self waitForExpectations:@[ nextTurn ] timeout:1];
}

@end

#endif // USE_HERMES
