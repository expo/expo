// Copyright 2026-present 650 Industries. All rights reserved.

#include <ExpoModulesCore/NewViewShadowNode.h>
#include <ExpoModulesCore/NewComponentDescriptor.h>

#include <cmath>

namespace react = facebook::react;

namespace expo::views {

extern const char placeholderComponentName[] = "ExpoNewViewPlaceholderName";

react::Point NewViewShadowNode::getContentOriginOffset(bool includeTransform) const {
  // Without the transform, the caller asks for a scroll offset, which these views don't have.
  if (!includeTransform) {
    return ConcreteViewShadowNode::getContentOriginOffset(includeTransform);
  }
  if (!componentFlavor().hasZeroContentOrigin) {
    return ConcreteViewShadowNode::getContentOriginOffset(includeTransform);
  }
  // `computeRelativeLayoutMetrics` adds the layout origin of the view before it asks for this offset.
  const auto origin = getLayoutMetrics().frame.origin;
  return {.x = -origin.x, .y = -origin.y};
}

react::Size NewViewShadowNode::measureContent(
  const react::LayoutContext &layoutContext,
  const react::LayoutConstraints &layoutConstraints
) const {
  const auto &flavor = componentFlavor();
  react::Size size;
  if (flavor.measureContent) {
    size = flavor.measureContent(getConcreteProps().decodedProps, layoutConstraints, layoutContext);
  } else if (flavor.reportsIntrinsicContentSize) {
    size = state_ ? getStateData().intrinsicContentSize : react::Size{};
  } else {
    return ConcreteViewShadowNode::measureContent(layoutContext, layoutConstraints);
  }
  // `clamp` would make `NaN` the maximum, and Yoga reads an infinite size as undefined.
  if (!std::isfinite(size.width)) {
    size.width = 0;
  }
  if (!std::isfinite(size.height)) {
    size.height = 0;
  }
  // Yoga treats a size outside of the constraints as an error.
  return layoutConstraints.clamp(size);
}

void NewViewShadowNode::completeClone(
  const react::ShadowNode &sourceShadowNode,
  const react::ShadowNodeFragment &fragment
) {
  ConcreteViewShadowNode::completeClone(sourceShadowNode, fragment);

  // Every clone of every view runs this, so it reads `traits_`: `getTraits()` isn't inline.
  if (!(fragment.props || fragment.state) || !traits_.check(react::ShadowNodeTraits::Trait::MeasurableYogaNode)) {
    return;
  }
  if (fragment.props) {
    const auto &sourceProps = static_cast<const NewViewProps &>(*sourceShadowNode.getProps());
    if (getConcreteProps().decodedProps != sourceProps.decodedProps) {
      dirtyLayout();
      return;
    }
  }
  if (fragment.state && state_ != sourceShadowNode.getState()) {
    const auto &sourceState = sourceShadowNode.getState();
    if (!sourceState ||
        static_cast<const ConcreteState &>(*sourceState).getData().intrinsicContentSize !=
          getStateData().intrinsicContentSize) {
      dirtyLayout();
    }
  }
}

bool NewViewShadowNode::shouldNewRevisionDirtyMeasurement(
  const react::ShadowNode & /*sourceShadowNode*/,
  const react::ShadowNodeFragment & /*fragment*/
) const {
  return false;
}

const NewComponentFlavor &NewViewShadowNode::componentFlavor() const {
  // Only `NewComponentDescriptor` creates these nodes.
  return static_cast<const NewComponentDescriptor &>(getFamily().getComponentDescriptor()).componentFlavor();
}

} // namespace expo::views
