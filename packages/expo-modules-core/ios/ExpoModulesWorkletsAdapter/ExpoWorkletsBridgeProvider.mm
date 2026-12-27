// Copyright 2025-present 650 Industries. All rights reserved.

#import <ExpoModulesWorkletsAdapter/ExpoWorkletsBridgeProvider.h>
#import <ExpoModulesWorklets/EXJavaScriptSerializable.h>
#import <ExpoModulesWorklets/EXWorkletsProvider+Private.h>
#import <ExpoModulesCore/EXJSIConversions.h>
#import <ExpoModulesCore/EXReactSchedulerDispatch.h>

#include <memory>
#include <vector>
#include <worklets/Compat/Holders.h>
#include <worklets/Compat/StableApi.h>
#include <worklets/SharedItems/Serializable/Serializable.h>
#include <worklets/SharedItems/Serializable/SerializableWorklet.h>
#include <worklets/WorkletRuntime/WorkletRuntime.h>

namespace jsi = facebook::jsi;

// Opaque wrappers retained inside the main pod's `id` handles; only this
// translation unit unwraps them.
@interface ExpoWorkletsSerializableHandle : NSObject {
@public
  std::shared_ptr<worklets::Serializable> serializable;
}
@end

@implementation ExpoWorkletsSerializableHandle
@end

@interface ExpoWorkletsRuntimeHandle : NSObject {
@public
  std::weak_ptr<worklets::WorkletRuntime> runtime;
}
@end

@implementation ExpoWorkletsRuntimeHandle
@end

namespace {

// The scheduler handle of a worklet runtime. It's never freed, because the runtime can dispatch with it
// after the worklet runtime is gone, so it holds the runtime weakly.
struct WorkletRuntimeScheduler {
  std::weak_ptr<worklets::WorkletRuntime> runtime;
};

void scheduleOnWorkletRuntime(void *scheduler, int priority, void *task,
                              expo::ScheduledTask::PerformTaskAction performAction)
{
  // Releases the task when the worklet runtime is gone.
  expo::ScheduledTask scheduledTask(task, performAction);
  auto workletRuntime = static_cast<WorkletRuntimeScheduler *>(scheduler)->runtime.lock();
  if (!workletRuntime) {
    return;
  }
  workletRuntime->schedule([scheduledTask = std::move(scheduledTask)](jsi::Runtime &) {
    scheduledTask.run();
  });
}

} // namespace

static EXSerializableValueType toObjCValueType(worklets::Serializable::ValueType type)
{
  switch (type) {
    case worklets::Serializable::ValueType::UndefinedType:
      return EXSerializableValueTypeUndefined;
    case worklets::Serializable::ValueType::NullType:
      return EXSerializableValueTypeNull;
    case worklets::Serializable::ValueType::BooleanType:
      return EXSerializableValueTypeBoolean;
    case worklets::Serializable::ValueType::NumberType:
      return EXSerializableValueTypeNumber;
    case worklets::Serializable::ValueType::BigIntType:
      return EXSerializableValueTypeBigInt;
    case worklets::Serializable::ValueType::StringType:
      return EXSerializableValueTypeString;
    case worklets::Serializable::ValueType::ObjectType:
      return EXSerializableValueTypeObject;
    case worklets::Serializable::ValueType::ArrayType:
      return EXSerializableValueTypeArray;
    case worklets::Serializable::ValueType::MapType:
      return EXSerializableValueTypeMap;
    case worklets::Serializable::ValueType::SetType:
      return EXSerializableValueTypeSet;
    case worklets::Serializable::ValueType::WorkletType:
      return EXSerializableValueTypeWorklet;
    case worklets::Serializable::ValueType::RemoteFunctionType:
      return EXSerializableValueTypeRemoteFunction;
    case worklets::Serializable::ValueType::HandleType:
      return EXSerializableValueTypeHandle;
    case worklets::Serializable::ValueType::HostObjectType:
      return EXSerializableValueTypeHostObject;
    case worklets::Serializable::ValueType::HostFunctionType:
      return EXSerializableValueTypeHostFunction;
    case worklets::Serializable::ValueType::ArrayBufferType:
      return EXSerializableValueTypeArrayBuffer;
    case worklets::Serializable::ValueType::TurboModuleLikeType:
      return EXSerializableValueTypeTurboModuleLike;
    case worklets::Serializable::ValueType::ImportType:
      return EXSerializableValueTypeImport;
    case worklets::Serializable::ValueType::SynchronizableType:
      return EXSerializableValueTypeSynchronizable;
    case worklets::Serializable::ValueType::CustomType:
      return EXSerializableValueTypeCustom;
    default:
      return EXSerializableValueTypeUndefined;
  }
}

static ExpoWorkletsRuntimeHandle *runtimeHandleFromOpaqueHandle(id runtimeHandle, NSString *action)
{
  if (![runtimeHandle isKindOfClass:ExpoWorkletsRuntimeHandle.class]) {
    NSLog(@"[ExpoModulesWorklets] Warning: Cannot %@ worklet; the runtime handle is invalid", action);
    return nil;
  }
  return (ExpoWorkletsRuntimeHandle *)runtimeHandle;
}

static ExpoWorkletsSerializableHandle *serializableHandleFromSerializable(EXJavaScriptSerializable *serializable, NSString *action)
{
  id handle = serializable.handle;
  if (![handle isKindOfClass:ExpoWorkletsSerializableHandle.class]) {
    NSLog(@"[ExpoModulesWorklets] Warning: Cannot %@ worklet; the serializable handle is invalid", action);
    return nil;
  }
  return (ExpoWorkletsSerializableHandle *)handle;
}

static std::shared_ptr<worklets::WorkletRuntime> extractWorkletRuntimeFromHolder(
  jsi::Runtime &rt,
  const jsi::Value &holderValue
)
{
  if (!holderValue.isObject()) {
    return nullptr;
  }
  try {
    jsi::Object holder = holderValue.getObject(rt);
    if (!holder.hasNativeState<worklets::WorkletRuntimeHolder>(rt)) {
      return nullptr;
    }
    return worklets::getWorkletRuntimeFromHolder(rt, holder);
  } catch (...) {
    return nullptr;
  }
}

static jsi::Value callWorklet(jsi::Runtime &rt, std::shared_ptr<worklets::SerializableWorklet> worklet, NSArray *arguments)
{
  std::vector<jsi::Value> convertedArgs;
  convertedArgs.reserve(arguments.count);
  for (id arg in arguments) {
    convertedArgs.emplace_back(expo::convertObjCObjectToJSIValue(rt, arg));
  }
  auto func = worklet->toJSValue(rt).asObject(rt).asFunction(rt);
  return func.call(rt, (const jsi::Value *)convertedArgs.data(), convertedArgs.size());
}

@implementation ExpoWorkletsBridgeProvider

+ (void)load
{
  [EXWorkletsProviderRegistry setShared:[[ExpoWorkletsBridgeProvider alloc] init]];
}

- (BOOL)isSerializableWithRuntimePointer:(void *)runtimePointer
                            valuePointer:(const void *)valuePointer
{
  jsi::Runtime &rt = *reinterpret_cast<jsi::Runtime *>(runtimePointer);
  const jsi::Value &value = *reinterpret_cast<const jsi::Value *>(valuePointer);

  if (!value.isObject()) {
    return NO;
  }
  try {
    jsi::Object obj = value.getObject(rt);
    return obj.hasNativeState<worklets::SerializableJSRef>(rt) && obj.hasProperty(rt, "__serializableRef");
  } catch (...) {
    return NO;
  }
}

- (nullable EXJavaScriptSerializable *)extractSerializableWithRuntimePointer:(void *)runtimePointer
                                                                valuePointer:(const void *)valuePointer
{
  if (![self isSerializableWithRuntimePointer:runtimePointer valuePointer:valuePointer]) {
    return nil;
  }

  jsi::Runtime &rt = *reinterpret_cast<jsi::Runtime *>(runtimePointer);
  const jsi::Value &value = *reinterpret_cast<const jsi::Value *>(valuePointer);

  std::shared_ptr<worklets::Serializable> serializable;
  try {
    serializable = worklets::extractSerializableOrThrow(rt, value);
  } catch (const std::exception &error) {
    NSLog(@"[ExpoModulesWorklets] Warning: Failed to extract serializable: %s", error.what());
    return nil;
  } catch (...) {
    return nil;
  }

  ExpoWorkletsSerializableHandle *handle = [[ExpoWorkletsSerializableHandle alloc] init];
  handle->serializable = serializable;

  return [[EXJavaScriptSerializable alloc] initWithHandle:handle
                                                valueType:toObjCValueType(serializable->valueType())];
}

- (nullable id)workletRuntimeHandleForRawPointer:(void *)rawPointer
{
  jsi::Runtime *jsiRuntime = reinterpret_cast<jsi::Runtime *>(rawPointer);
  std::weak_ptr<worklets::WorkletRuntime> weakRuntime;
  try {
    weakRuntime = worklets::WorkletRuntime::getWeakRuntimeFromJSIRuntime(*jsiRuntime);
  } catch (...) {
    NSLog(@"[ExpoModulesWorklets] Warning: Cannot create WorkletRuntimeHandle; the jsi::Runtime is not associated with a live worklet runtime");
    return nil;
  }
  auto locked = weakRuntime.lock();
  if (!locked) {
    NSLog(@"[ExpoModulesWorklets] Warning: Cannot create WorkletRuntimeHandle; the jsi::Runtime is not associated with a live worklet runtime");
    return nil;
  }
  ExpoWorkletsRuntimeHandle *handle = [[ExpoWorkletsRuntimeHandle alloc] init];
  handle->runtime = weakRuntime;
  return handle;
}

- (void * _Nullable)schedulerWithRuntimePointer:(void *)runtimePointer
                                   dispatchTask:(const void * _Nullable * _Nonnull)dispatchTask
{
  jsi::Runtime *jsiRuntime = reinterpret_cast<jsi::Runtime *>(runtimePointer);
  std::weak_ptr<worklets::WorkletRuntime> weakRuntime;
  try {
    weakRuntime = worklets::WorkletRuntime::getWeakRuntimeFromJSIRuntime(*jsiRuntime);
  } catch (...) {
    return nullptr;
  }
  if (!weakRuntime.lock()) {
    return nullptr;
  }
  *dispatchTask = reinterpret_cast<const void *>(&scheduleOnWorkletRuntime);
  return new WorkletRuntimeScheduler{weakRuntime};
}

- (void * _Nullable)uiRuntimePointerWithRuntimePointer:(void *)runtimePointer
                                         holderPointer:(const void *)holderPointer
{
  jsi::Runtime &rt = *reinterpret_cast<jsi::Runtime *>(runtimePointer);
  const jsi::Value &holderValue = *reinterpret_cast<const jsi::Value *>(holderPointer);

  std::shared_ptr<worklets::WorkletRuntime> workletRuntime = extractWorkletRuntimeFromHolder(rt, holderValue);
  if (!workletRuntime) {
    return nullptr;
  }

  jsi::Runtime &uiRuntime = worklets::getJSIRuntimeFromWorkletRuntime(workletRuntime);
  return &uiRuntime;
}

- (nullable id)workletRuntimeHandleWithRuntimePointer:(void *)runtimePointer
                                        holderPointer:(const void *)holderPointer
{
  jsi::Runtime &rt = *reinterpret_cast<jsi::Runtime *>(runtimePointer);
  const jsi::Value &holderValue = *reinterpret_cast<const jsi::Value *>(holderPointer);

  std::shared_ptr<worklets::WorkletRuntime> workletRuntime = extractWorkletRuntimeFromHolder(rt, holderValue);
  if (!workletRuntime) {
    return nil;
  }
  ExpoWorkletsRuntimeHandle *handle = [[ExpoWorkletsRuntimeHandle alloc] init];
  handle->runtime = workletRuntime;
  return handle;
}

- (void)scheduleWorkletWithRuntimeHandle:(id)runtimeHandle
                            serializable:(EXJavaScriptSerializable *)serializable
                               arguments:(NSArray *)arguments
{
  ExpoWorkletsRuntimeHandle *runtimeWrapper = runtimeHandleFromOpaqueHandle(runtimeHandle, @"schedule");
  ExpoWorkletsSerializableHandle *serializableWrapper = serializableHandleFromSerializable(serializable, @"schedule");
  if (!runtimeWrapper || !serializableWrapper) {
    return;
  }

  auto workletRuntime = runtimeWrapper->runtime.lock();
  if (!workletRuntime) {
    NSLog(@"[ExpoModulesWorklets] Warning: Cannot schedule worklet; the worklet runtime has been destroyed");
    return;
  }

  auto worklet = std::dynamic_pointer_cast<worklets::SerializableWorklet>(serializableWrapper->serializable);
  if (!worklet) {
    NSLog(@"[ExpoModulesWorklets] Warning: Cannot schedule worklet; the given serializable is not a worklet");
    return;
  }

  try {
    workletRuntime->schedule([worklet, arguments](jsi::Runtime &rt) {
      try {
        callWorklet(rt, worklet, arguments);
      } catch (const jsi::JSError &error) {
        NSLog(@"[ExpoModulesWorklets] Error executing scheduled worklet: %s", error.getMessage().c_str());
      } catch (const std::exception &error) {
        NSLog(@"[ExpoModulesWorklets] Error executing scheduled worklet: %s", error.what());
      } catch (...) {
        NSLog(@"[ExpoModulesWorklets] Unknown error executing scheduled worklet");
      }
    });
  } catch (const std::exception &error) {
    NSLog(@"[ExpoModulesWorklets] Error scheduling worklet: %s", error.what());
  } catch (...) {
    NSLog(@"[ExpoModulesWorklets] Unknown error scheduling worklet");
  }
}

- (void)executeWorkletWithRuntimeHandle:(id)runtimeHandle
                           serializable:(EXJavaScriptSerializable *)serializable
                              arguments:(NSArray *)arguments
{
  ExpoWorkletsRuntimeHandle *runtimeWrapper = runtimeHandleFromOpaqueHandle(runtimeHandle, @"execute");
  ExpoWorkletsSerializableHandle *serializableWrapper = serializableHandleFromSerializable(serializable, @"execute");
  if (!runtimeWrapper || !serializableWrapper) {
    return;
  }

  auto workletRuntime = runtimeWrapper->runtime.lock();
  if (!workletRuntime) {
    NSLog(@"[ExpoModulesWorklets] Warning: Cannot execute worklet; the worklet runtime has been destroyed");
    return;
  }

  auto worklet = std::dynamic_pointer_cast<worklets::SerializableWorklet>(serializableWrapper->serializable);
  if (!worklet) {
    NSLog(@"[ExpoModulesWorklets] Warning: Cannot execute worklet; the given serializable is not a worklet");
    return;
  }

  try {
    workletRuntime->runSync([worklet, arguments](jsi::Runtime &rt) {
      try {
        callWorklet(rt, worklet, arguments);
      } catch (const jsi::JSError &error) {
        NSLog(@"[ExpoModulesWorklets] Error executing worklet: %s", error.getMessage().c_str());
      } catch (const std::exception &error) {
        NSLog(@"[ExpoModulesWorklets] Error executing worklet: %s", error.what());
      } catch (...) {
        NSLog(@"[ExpoModulesWorklets] Unknown error executing worklet");
      }
    });
  } catch (const std::exception &error) {
    NSLog(@"[ExpoModulesWorklets] Error executing worklet: %s", error.what());
  } catch (...) {
    NSLog(@"[ExpoModulesWorklets] Unknown error executing worklet");
  }
}

- (BOOL)runSyncWithRuntimeHandle:(id)runtimeHandle block:(NS_NOESCAPE void (^)(void *runtimePointer))block
{
  ExpoWorkletsRuntimeHandle *runtimeWrapper = runtimeHandleFromOpaqueHandle(runtimeHandle, @"lock");
  if (!runtimeWrapper) {
    return NO;
  }
  auto workletRuntime = runtimeWrapper->runtime.lock();
  if (!workletRuntime) {
    return NO;
  }
  try {
    // A reference, because copying the block to the lambda would copy it to the heap on each call.
    workletRuntime->runSync([&block](jsi::Runtime &rt) {
      block(&rt);
    });
    return YES;
  } catch (const std::exception &error) {
    NSLog(@"[ExpoModulesWorklets] Error running synchronously on worklet runtime: %s", error.what());
    return NO;
  } catch (...) {
    return NO;
  }
}

@end
