// Copyright 2026-present 650 Industries. All rights reserved.

#import "EXTestNewComponentDescriptor.h"

#import <ExpoModulesCore/NewComponentDescriptor.h>
#import <ExpoModulesCore/NewComponentRegistry.h>
#import <ExpoModulesCore/ObjCPropsDecoder.h>

#include <memory>
#include <optional>

#include <folly/dynamic.h>
#include <react/renderer/core/LayoutContext.h>
#include <react/renderer/core/LayoutableShadowNode.h>
#include <react/renderer/core/PropsParserContext.h>
#include <react/utils/ContextContainer.h>

namespace jsi = facebook::jsi;
namespace react = facebook::react;
namespace views = expo::views;

@implementation EXTestNewComponentDescriptor {
  std::shared_ptr<react::ContextContainer> _contextContainer;
  std::shared_ptr<const views::NewComponentFlavor> _flavor;
  std::unique_ptr<const react::ComponentDescriptor> _descriptor;
  react::Props::Shared _props;
  folly::dynamic _preparedDynamicProps;
}

static folly::dynamic dynamicPropsFromDictionary(NSDictionary<NSString *, id> *props)
{
  folly::dynamic dynamicProps = folly::dynamic::object;
  for (NSString *key in props) {
    id value = props[key];
    if ([value isKindOfClass:[NSString class]]) {
      dynamicProps[key.UTF8String] = [value UTF8String];
    } else if ([value isKindOfClass:[NSNumber class]]) {
      dynamicProps[key.UTF8String] = [value doubleValue];
    }
  }
  return dynamicProps;
}

- (instancetype)initWithDecoder:(id<EXViewPropsDecoding>)decoder
{
  if (self = [super init]) {
    _contextContainer = std::make_shared<react::ContextContainer>();
    _flavor = std::make_shared<const views::NewComponentFlavor>(views::NewComponentFlavor{
      .name = "expo-test/EndToEndView",
      .decoder = std::make_shared<views::ObjCPropsDecoder>(decoder),
    });
    _descriptor = views::NewComponentDescriptor::provider(_flavor).constructor(react::ComponentDescriptorParameters{
      .eventDispatcher = {},
      .contextContainer = _contextContainer,
      .flavor = _flavor,
    });
  }
  return self;
}

- (instancetype)initWithViewClass:(Class)viewClass
{
  if (self = [super init]) {
    _contextContainer = std::make_shared<react::ContextContainer>();
    auto provider = views::componentDescriptorProvider(viewClass);
    _flavor = std::static_pointer_cast<const views::NewComponentFlavor>(provider.flavor);
    _descriptor = provider.constructor(react::ComponentDescriptorParameters{
      .eventDispatcher = {},
      .contextContainer = _contextContainer,
      .flavor = provider.flavor,
    });
  }
  return self;
}

- (nullable id)updateWithRuntime:(void *)runtime props:(const void *)props
{
  auto &jsiRuntime = *static_cast<jsi::Runtime *>(runtime);
  return [self cloneWithRawProps:react::RawProps(jsiRuntime, *static_cast<const jsi::Value *>(props))];
}

- (nullable id)updateWithDynamicProps:(NSDictionary<NSString *, id> *)props
{
  return [self cloneWithRawProps:react::RawProps(dynamicPropsFromDictionary(props))];
}

- (void)prepareDynamicProps:(NSDictionary<NSString *, id> *)props
{
  _preparedDynamicProps = dynamicPropsFromDictionary(props);
}

- (nullable id)updateWithPreparedDynamicProps
{
  return [self cloneWithRawProps:react::RawProps(folly::dynamic(_preparedDynamicProps))];
}

- (nullable id)cloneWithRawProps:(react::RawProps)rawProps
{
  react::PropsParserContext context{-1, *_contextContainer};
  _props = _descriptor->cloneProps(context, _props, std::move(rawProps));
  return (__bridge id)static_cast<const views::NewViewProps &>(*_props).decodedProps.get();
}

- (CGSize)layoutSizeWithMaximumSize:(CGSize)maximumSize
{
  return [self layoutSizeWithMaximumSize:maximumSize fontSizeMultiplier:1 pointScaleFactor:1];
}

- (CGSize)layoutSizeWithMaximumSize:(CGSize)maximumSize
                 fontSizeMultiplier:(CGFloat)fontSizeMultiplier
                   pointScaleFactor:(CGFloat)pointScaleFactor
{
  return [self layoutSizeOfNode:[self createShadowNodeWithIntrinsicContentSize:std::nullopt]
                    maximumSize:maximumSize
             fontSizeMultiplier:fontSizeMultiplier
               pointScaleFactor:pointScaleFactor];
}

- (CGSize)layoutSizeWithMaximumSize:(CGSize)maximumSize intrinsicContentSize:(CGSize)intrinsicContentSize
{
  auto node = [self createShadowNodeWithIntrinsicContentSize:react::Size{
    .width = static_cast<float>(intrinsicContentSize.width),
    .height = static_cast<float>(intrinsicContentSize.height),
  }];
  return [self layoutSizeOfNode:node maximumSize:maximumSize fontSizeMultiplier:1 pointScaleFactor:1];
}

/**
 Creates a shadow node with the current props and the initial state of its view type. With an intrinsic content size,
 a node with a state is then cloned with that size in its state.
 */
- (std::shared_ptr<react::ShadowNode>)createShadowNodeWithIntrinsicContentSize:
  (std::optional<react::Size>)intrinsicContentSize
{
  react::PropsParserContext context{-1, *_contextContainer};
  auto props = _props ?: _descriptor->cloneProps(context, nullptr, react::RawProps());
  auto family = _descriptor->createFamily({.tag = 1, .surfaceId = 1, .instanceHandle = nullptr});
  auto initialState = _descriptor->createInitialState(props, family);
  auto node = _descriptor->createShadowNode({.props = props, .state = initialState}, family);

  if (initialState && intrinsicContentSize) {
    auto data = std::make_shared<const views::NewViewState>(views::NewViewState{
      .intrinsicContentSize = *intrinsicContentSize,
    });
    return _descriptor->cloneShadowNode(*node, {.state = _descriptor->createState(*family, data)});
  }
  return node;
}

- (CGSize)layoutSizeOfNode:(const std::shared_ptr<react::ShadowNode> &)node
               maximumSize:(CGSize)maximumSize
        fontSizeMultiplier:(CGFloat)fontSizeMultiplier
          pointScaleFactor:(CGFloat)pointScaleFactor
{
  auto &layoutableNode = static_cast<react::LayoutableShadowNode &>(*node);
  layoutableNode.layoutTree(
    react::LayoutContext{.pointScaleFactor = pointScaleFactor, .fontSizeMultiplier = fontSizeMultiplier},
    react::LayoutConstraints{.maximumSize = {.width = maximumSize.width, .height = maximumSize.height}}
  );
  auto size = layoutableNode.getLayoutMetrics().frame.size;
  return CGSizeMake(size.width, size.height);
}

- (void)reset
{
  _props = nullptr;
}

- (NSString *)componentName
{
  return @(_descriptor->getComponentName());
}

- (float)opacity
{
  return _props ? static_cast<const views::NewViewProps &>(*_props).opacity : 1;
}

@end
