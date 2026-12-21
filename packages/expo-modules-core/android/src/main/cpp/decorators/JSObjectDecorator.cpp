// Copyright © 2021-present 650 Industries, Inc. (aka Expo)

#include "JSObjectDecorator.h"
#include "JSDecoratorsBridgingObject.h"
#include "JSIUtils.h"
#include "../JavaScriptObject.h"
#include "../JSIContext.h"

namespace expo {

void JSObjectDecorator::registerObject(
  jni::alias_ref<jstring> name,
  jni::alias_ref<JSDecoratorsBridgingObject::javaobject> jsDecoratorsBridgingObject
) {
  auto nameStr = name->toStdString();
  objects.emplace(nameStr, jsDecoratorsBridgingObject->cthis()->bridge());
}

void JSObjectDecorator::registerLazyObject(
  jni::alias_ref<jstring> name,
  jni::alias_ref<JNINoArgsFunctionBody::javaobject> provider
) {
  lazyObjects.insert_or_assign(name->toStdString(), jni::make_global(provider));
}

void JSObjectDecorator::decorate(
  jsi::Runtime &runtime,
  jsi::Object &jsObject
) {
  for (const auto &[name, decorators]: this->objects) {
    auto object = jsi::Object(runtime);
    for (const auto &decorator: decorators) {
      decorator->decorate(runtime, object);
    }

    jsObject.setProperty(
      runtime,
      name.c_str(),
      jsi::Value(runtime, object)
    );
  }

  for (const auto &[name, provider]: this->lazyObjects) {
    // The getter owns the decorators, because the functions they attach only keep weak references to them.
    struct LazyObjectState {
      jni::global_ref<JNINoArgsFunctionBody::javaobject> provider;
      std::vector<std::unique_ptr<JSDecorator>> decorators;
      std::shared_ptr<jsi::Value> value;
    };
    auto state = std::make_shared<LazyObjectState>();
    state->provider = jni::make_global(provider);

    auto descriptor = JavaScriptObject::preparePropertyDescriptor(
      runtime,
      1 << 0 /* configurable */ | 1 << 1 /* enumerable */
    );
    jsi::Function getter = jsi::Function::createFromHostFunction(
      runtime,
      getJSIContext(runtime)->jsRegistry->getPropNameID(runtime, name),
      0,
      [state = std::move(state)](
        jsi::Runtime &rt,
        const jsi::Value &thisValue,
        const jsi::Value *args,
        size_t count
      ) -> jsi::Value {
        if (state->value == nullptr) {
          auto result = JNINoArgsFunctionBody::invoke(state->provider.get());
          state->provider = nullptr;

          if (result == nullptr) {
            state->value = std::make_shared<jsi::Value>(jsi::Value::undefined());
          } else {
            auto bridgingObject = jni::static_ref_cast<JSDecoratorsBridgingObject::javaobject>(result);
            state->decorators = bridgingObject->cthis()->bridge();

            auto object = jsi::Object(rt);
            for (const auto &decorator: state->decorators) {
              decorator->decorate(rt, object);
            }
            state->value = std::make_shared<jsi::Value>(rt, object);
          }
        }
        return {rt, *state->value};
      }
    );

    descriptor.setProperty(runtime, "get", jsi::Value(runtime, getter));
    common::defineProperty(runtime, &jsObject, name.c_str(), std::move(descriptor));
  }
}

} // namespace expo
