// Copyright 2025-present 650 Industries. All rights reserved.

#pragma once

#ifdef __cplusplus

#include <memory>

namespace facebook::react {
class RuntimeScheduler;
} // namespace facebook::react

namespace expo {

/**
 One reference to a task that `ExpoModulesJSI` hands to a host dispatch function, together with the
 function that runs, retains and releases the task (see `expo::RuntimeScheduler::DispatchTask` in
 `RuntimeScheduler.h` of `expo-modules-jsi`). Destroying it releases the task, also when the host drops the task
 without running it, so work that waits for the task isn't left waiting. A copy adds a reference.

 It is two pointers, so a `std::function` keeps it inline without an allocation.
 */
class ScheduledTask {
public:
  using PerformTaskAction = void (*)(void *task, int action);

  // The values of `expo::RuntimeScheduler::TaskAction` in `expo-modules-jsi`, part of the contract.
  static constexpr int runAction = 0;
  static constexpr int retainAction = 1;
  static constexpr int releaseAction = 2;

  ScheduledTask(void *task, PerformTaskAction performAction) noexcept : task_(task), performAction_(performAction) {}

  ScheduledTask(const ScheduledTask &other) noexcept : task_(other.task_), performAction_(other.performAction_)
  {
    if (task_ != nullptr) {
      performAction_(task_, retainAction);
    }
  }

  ScheduledTask(ScheduledTask &&other) noexcept : task_(other.task_), performAction_(other.performAction_)
  {
    other.task_ = nullptr;
  }

  ScheduledTask &operator=(const ScheduledTask &) = delete;
  ScheduledTask &operator=(ScheduledTask &&) = delete;

  ~ScheduledTask()
  {
    if (task_ != nullptr) {
      performAction_(task_, releaseAction);
    }
  }

  /**
   Runs the task. The host runs a task at most once.
   */
  void run() const
  {
    if (task_ != nullptr) {
      performAction_(task_, runAction);
    }
  }

private:
  void *task_;
  PerformTaskAction performAction_;
};

/**
 Creates an opaque handle for `dispatchOnReactScheduler` that references the given React
 runtime scheduler weakly. Returns `nullptr` when the scheduler is `nullptr` (e.g. no
 `RuntimeSchedulerBinding` was installed).

 The handle is never freed by design. Dispatch calls are bounded only by the lifetime of the
 `JavaScriptRuntime` wrapper, which any escaped closure can extend past every point at which
 the handle could be safely deleted. Each runtime creation therefore leaks the handle and,
 because React Native allocates the scheduler with `std::make_shared`, the weak reference
 also keeps the scheduler's storage from being reclaimed after its destruction. That cost
 is small and bounded, unlike the use-after-free it prevents.
 */
void *createReactSchedulerHandle(const std::shared_ptr<facebook::react::RuntimeScheduler> &scheduler);

/**
 Trampoline that `ExpoModulesJSI` calls to dispatch work onto the JS thread. Locks the
 scheduler weakly referenced by the handle (created with `createReactSchedulerHandle`) and
 calls `scheduleTask` on it. The React instance owns the scheduler and destroys it on
 teardown (e.g. reload) while native code may still dispatch through a retained
 `JavaScriptRuntime`, so when the scheduler is gone (or the handle is `nullptr` because
 no scheduler existed at creation) the task is dropped instead of dereferencing freed
 memory. The signature matches `expo::RuntimeScheduler::DispatchTask` declared in
 `RuntimeScheduler.h` of `expo-modules-jsi`: it takes over one reference to `task`, and `performAction`
 runs (`0`), retains (`1`) and releases (`2`) the task. The task is released also when it
 is dropped without running, so work that waits for it isn't left waiting.

 A narrow edge remains: when the lock races the React instance's final release, this
 thread becomes the scheduler's last owner and runs its destructor once `scheduleTask`
 returns, off the JS thread and potentially after the runtime is gone, destroying
 still-queued tasks that may hold JSI values. React Native's own
 `RuntimeSchedulerCallInvoker` locks the same weak reference to schedule work, so this
 matches upstream behavior.

 Lives in ExpoModulesCore (rather than in the xcframework) so that
 ExpoModulesJSI.framework's prebuilt binary doesn't need to link against
 React-runtimescheduler. That matters for source-built RN, where those symbols
 are hidden after link and unreachable via -undefined dynamic_lookup.

 Hosts that initialize their own runtime (e.g. ExpoReactNativeFactory, Expo Go)
 pass `&expo::dispatchOnReactScheduler` as the `dispatchTask` argument to
 `AppContext.setRuntime`, with the handle as the `scheduler` argument.
 */
void dispatchOnReactScheduler(void *schedulerHandle, int priority, void *task,
                              ScheduledTask::PerformTaskAction performAction) noexcept;

} // namespace expo

#endif // __cplusplus
