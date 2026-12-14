#pragma once

#include "../ExpoHeader.pch"
#include <ExpoModulesCore/ExpoViewProps.h>

#include <react/renderer/core/RawValue.h>

namespace react = facebook::react;
namespace jni = facebook::jni;

namespace expo {

class AndroidExpoViewProps : public ExpoViewProps {
public:
  AndroidExpoViewProps() = default;

  AndroidExpoViewProps(
    const facebook::react::PropsParserContext &context,
    const AndroidExpoViewProps &sourceProps,
    const facebook::react::RawProps &rawProps,
    const std::function<bool(const std::string &)> &filterObjectKeys = nullptr
  );

  ~AndroidExpoViewProps() override;

  mutable jni::global_ref <jni::JMap<jstring, jobject>> statePropsDiff;
};

} // namespace expo

namespace facebook::react {

/**
 `ConcreteComponentDescriptor` prepares a `RawPropsParser` for each descriptor. It collects the keys of all base
 view props, which is O(n^2) in the number of keys and costs more than the rest of registering a view. Every view
 of Expo Modules on Android has the same props type, so the parser is prepared once and each descriptor gets a copy.
 */
template <>
inline void RawPropsParser::prepare<expo::AndroidExpoViewProps>() noexcept
{
  static const RawPropsParser preparedParser = [] {
    RawPropsParser parser;
    RawProps emptyRawProps{};
    ContextContainer contextContainer{};
    PropsParserContext parserContext{-1, contextContainer};
    emptyRawProps.parse(parser);
    expo::AndroidExpoViewProps(parserContext, {}, emptyRawProps);
    parser.postPrepare();
    return parser;
  }();
  *this = preparedParser;
}

} // namespace facebook::react
