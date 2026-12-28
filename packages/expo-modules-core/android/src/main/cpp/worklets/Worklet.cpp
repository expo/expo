#include "Worklet.h"

#include "../types/JNIToJSIConverter.h"

#include <android/log.h>

namespace expo {

namespace {

std::shared_ptr<worklets::WorkletRuntime> lockWorkletRuntime(
  jni::alias_ref<WorkletNativeRuntime::javaobject> workletRuntimeHolder,
  const char *action
) {
  auto workletRuntime = workletRuntimeHolder->cthis()->workletRuntime.lock();
  if (!workletRuntime) {
    __android_log_print(
      ANDROID_LOG_WARN,
      Worklet::TAG,
      "Cannot %s the worklet: its worklet runtime was destroyed, for example by a reload. The worklet is skipped.",
      action
    );
  }
  return workletRuntime;
}

} // namespace

void Worklet::registerNatives() {
  javaClassLocal()->registerNatives({
                                      makeNativeMethod("schedule", Worklet::schedule),
                                      makeNativeMethod("schedule", Worklet::scheduleWithArgs),
                                      makeNativeMethod("execute", Worklet::execute),
                                      makeNativeMethod("execute", Worklet::executeWithArgs),
                                    });
}

void Worklet::schedule(
  jni::alias_ref<Worklet::javaobject> self,
  jni::alias_ref<WorkletNativeRuntime::javaobject> workletRuntimeHolder,
  jni::alias_ref<Serializable::javaobject> synchronizable
) {
  auto workletRuntime = lockWorkletRuntime(workletRuntimeHolder, "schedule");
  if (!workletRuntime) {
    return;
  }
  auto worklet = std::dynamic_pointer_cast<worklets::SerializableWorklet>(
    synchronizable->cthis()->getSerializable()
  );

  workletRuntime->schedule(std::move(worklet));
}

void Worklet::execute(
  jni::alias_ref<Worklet::javaobject> self,
  jni::alias_ref<WorkletNativeRuntime::javaobject> workletRuntimeHolder,
  jni::alias_ref<Serializable::javaobject> synchronizable
) {
  auto workletRuntime = lockWorkletRuntime(workletRuntimeHolder, "execute");
  if (!workletRuntime) {
    return;
  }
  auto worklet = std::dynamic_pointer_cast<worklets::SerializableWorklet>(
    synchronizable->cthis()->getSerializable()
  );

  workletRuntime->runSyncAndDiscard(worklet);
}

void Worklet::scheduleWithArgs(
  jni::alias_ref<Worklet::javaobject> self,
  jni::alias_ref<WorkletNativeRuntime::javaobject> workletRuntimeHolder,
  jni::alias_ref<Serializable::javaobject> synchronizable,
  jni::alias_ref<jni::JArrayClass<jobject>> args
) {
  auto workletRuntime = lockWorkletRuntime(workletRuntimeHolder, "schedule");
  if (!workletRuntime) {
    return;
  }
  auto worklet = std::dynamic_pointer_cast<worklets::SerializableWorklet>(
    synchronizable->cthis()->getSerializable()
  );

  workletRuntime->schedule([worklet = std::move(worklet), globalArgs = jni::make_global(args)](jsi::Runtime &rt) mutable {
    JNIEnv *env = jni::Environment::current();
    std::vector<jsi::Value> convertedArgs = convertArray(env, rt, globalArgs);

    auto func = worklet->toJSValue(rt).asObject(rt).asFunction(rt);
    func.call(
      rt,
      (const jsi::Value *) convertedArgs.data(),
      convertedArgs.size()
    );
  });
}

void Worklet::executeWithArgs(
  jni::alias_ref<Worklet::javaobject> self,
  jni::alias_ref<WorkletNativeRuntime::javaobject> workletRuntimeHolder,
  jni::alias_ref<Serializable::javaobject> synchronizable,
  jni::alias_ref<jni::JArrayClass<jobject>> args
) {
  auto workletRuntime = lockWorkletRuntime(workletRuntimeHolder, "execute");
  if (!workletRuntime) {
    return;
  }
  auto worklet = std::dynamic_pointer_cast<worklets::SerializableWorklet>(
    synchronizable->cthis()->getSerializable()
  );

  workletRuntime->runSync([&args, &worklet](jsi::Runtime &rt) {
    JNIEnv *env = jni::Environment::current();
    std::vector<jsi::Value> convertedArgs = convertArray(env, rt, args);

    auto func = worklet->toJSValue(rt).asObject(rt).asFunction(rt);
    func.call(
      rt,
      (const jsi::Value *) convertedArgs.data(),
      convertedArgs.size()
    );
  });
}

} // namespace expo
