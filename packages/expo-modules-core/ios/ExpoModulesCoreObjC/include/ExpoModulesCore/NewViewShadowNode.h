// Copyright 2026-present 650 Industries. All rights reserved.

#pragma once

#ifdef __cplusplus

#include <react/renderer/components/view/ConcreteViewShadowNode.h>

#include "NewViewEventEmitter.h"
#include "NewViewProps.h"

namespace expo::views {

struct NewComponentFlavor;

/**
 The name that `ConcreteViewShadowNode` requires. It isn't the name of any component:
 `NewComponentDescriptor` takes the name and the handle from its flavor.
 */
extern const char placeholderComponentName[];

class NewViewShadowNode final
  : public facebook::react::ConcreteViewShadowNode<placeholderComponentName, NewViewProps, NewViewEventEmitter> {
public:
  using ConcreteViewShadowNode::ConcreteViewShadowNode;

  /**
   For a view that SwiftUI places, takes the layout origin of the view away, so `measure()` of a descendant skips it.
   */
  facebook::react::Point getContentOriginOffset(bool includeTransform) const override;

  /**
   Measures the view with the measure function of its flavor. Yoga calls it only for the flavors that have one. A
   dimension that isn't finite becomes 0, and the size is clamped to the constraints.
   */
  facebook::react::Size measureContent(
    const facebook::react::LayoutContext &layoutContext,
    const facebook::react::LayoutConstraints &layoutConstraints
  ) const override;

  /**
   Dirties the measurement of a measurable view when the clone has other decoded props, which are all that the measure
   function gets. Yoga already dirties the node when the clone changes its layout style.
   */
  void completeClone(
    const facebook::react::ShadowNode &sourceShadowNode,
    const facebook::react::ShadowNodeFragment &fragment
  ) override;

protected:
  /**
   Returns `false`, so `YogaLayoutableShadowNode::completeClone` doesn't dirty the measurement of every clone with props.
   React Native passes the clone as the source node here, so `completeClone` compares the decoded props instead.
   */
  bool shouldNewRevisionDirtyMeasurement(
    const facebook::react::ShadowNode &sourceShadowNode,
    const facebook::react::ShadowNodeFragment &fragment
  ) const override;

private:
  const NewComponentFlavor &componentFlavor() const;
};

} // namespace expo::views

#endif // __cplusplus
