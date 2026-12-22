#pragma once

#ifdef __cplusplus

#include <atomic>
#include <swift/bridging>

namespace expo {

/**
 Wrapper around React Native's RuntimeScheduler. The native scheduler reference
 and dispatch trampoline are supplied by the host (e.g. ExpoReactNativeFactory)
 at construction time. The xcframework intentionally avoids linking against
 React-runtimescheduler so the prebuilt binary works with hosts that build RN
 either as a dynamic framework or as a static archive — without needing
 -undefined dynamic_lookup to resolve React internals.

 Priority values mirror facebook::react::SchedulerPriority — kept here as a
 plain enum so we don't include the React header.
 */
class RuntimeScheduler {
public:
  enum class Priority : int {
    ImmediatePriority = 1,
    UserBlockingPriority = 2,
    NormalPriority = 3,
    LowPriority = 4,
    IdlePriority = 5,
  };

  /**
   What `PerformTaskAction` does with a task: runs it, adds a reference to it, or drops a reference.
   The values are part of the contract with hosts, which pass them as plain `int`s
   (see `expo::ScheduledTask` in `EXReactSchedulerDispatch.h` of `expo-modules-core`).
   */
  enum class TaskAction : int {
    Run = 0,
    Retain = 1,
    Release = 2,
  };

  /**
   Performs a `TaskAction` on a task. The runtime passes it to the host with each task.
   */
  using PerformTaskAction = void (*)(void *_Nonnull task, int action);

  /**
   Trampoline implemented by the host. It resolves `nativeScheduler` (an opaque
   host-owned handle) to the real react::RuntimeScheduler and schedules the task
   on it, or drops the task when the scheduler no longer exists. Plain function
   pointers keep React types and Objective-C blocks out of this header: a block
   costs more to copy and to release than the task.

   The host takes over one reference to `task`. It calls `performAction(task, Release)`
   once when it no longer needs the task, also when it drops the task without
   running it, and `performAction(task, Run)` at most once before that. A host that copies
   the task calls `performAction(task, Retain)` for each copy, and releases each copy.

   The host runs the task on the JavaScript thread of the runtime. It can retain and
   release the task on any thread. Releasing the last reference can release values
   that the task captured, and those can call the dispatch function again, so the
   host must not hold a lock that its dispatch function takes while it releases a task.
   */
  using DispatchTask =
      void (*)(void *_Nullable nativeScheduler, int priority, void *_Nonnull task, PerformTaskAction _Nonnull performAction);

private:
  void *_Nullable const nativeScheduler{nullptr};
  const DispatchTask _Nullable dispatchTask{nullptr};

  std::atomic<int> refCount{1};

  std::atomic<bool> runtimeAlive{true};

  RuntimeScheduler(void *_Nullable scheduler, DispatchTask _Nonnull fn) noexcept
      : nativeScheduler(scheduler), dispatchTask(fn) {}

  RuntimeScheduler() noexcept {}

public:
  // Swift creates instances through the static `create` functions rather than the constructors.
  // Annotating the constructors with `SWIFT_RETURNS_RETAINED` silences the Swift 6.4 "cannot infer
  // ownership" warning, but Swift 6.2 rejects that annotation on a constructor as an error. Static
  // functions returning a shared reference accept the annotation on every Swift version.

  /**
   Creates a scheduler bound to a host-provided native RuntimeScheduler.
   `scheduleTask` dispatches through `fn`, which the host implements against
   the real react::RuntimeScheduler.
   */
  static RuntimeScheduler *_Nonnull create(void *_Nullable scheduler, DispatchTask _Nonnull fn) noexcept SWIFT_RETURNS_RETAINED {
    return new RuntimeScheduler(scheduler, fn);
  }

  /**
   Creates a no-op scheduler. Scheduled tasks run synchronously on the
   caller's thread — intended for standalone runtimes (e.g. tests) that have
   no React scheduler.
   */
  static RuntimeScheduler *_Nonnull create() noexcept SWIFT_RETURNS_RETAINED {
    return new RuntimeScheduler();
  }

  RuntimeScheduler(const RuntimeScheduler &) = delete;

  /**
   Whether the scheduler can dispatch work asynchronously to the JS thread.
   When false, tasks run synchronously and callers should avoid dispatching to background queues.
   */
  bool supportsAsyncScheduling() const noexcept {
    return dispatchTask != nullptr;
  }

  /**
   Hands `task` to the host, which takes over one reference to it (see `DispatchTask`). Call it
   only when `supportsAsyncScheduling()` is `true`: without a host scheduler, the caller runs the
   work itself.
   */
  void scheduleTask(Priority priority, void *_Nonnull task, PerformTaskAction _Nonnull performAction) noexcept {
    dispatchTask(nativeScheduler, static_cast<int>(priority), task, performAction);
  }

  /**
   Whether the runtime that owns this scheduler may still be alive. Safe to call from any thread.
   `false` is final. `true` may already be stale off the JavaScript thread, so a scheduled task must
   check the runtime again on that thread.
   */
  bool isRuntimeAlive() const noexcept {
    return runtimeAlive.load(std::memory_order_acquire);
  }

  /**
   Marks the runtime as gone. Called from the runtime's `deinit` and from the teardown sweep.
   */
  void markRuntimeGone() noexcept {
    runtimeAlive.store(false, std::memory_order_release);
  }

  void retain() {
    refCount.fetch_add(1, std::memory_order_relaxed);
  }

  void release() {
    if (refCount.fetch_sub(1, std::memory_order_acq_rel) == 1) {
      delete this;
    }
  }
} SWIFT_SHARED_REFERENCE(retainRuntimeScheduler, releaseRuntimeScheduler);

} // namespace expo

/** Retains the RuntimeScheduler, called by Swift's ARC. */
inline void retainRuntimeScheduler(expo::RuntimeScheduler *_Nonnull scheduler) {
  scheduler->retain();
}

/** Releases the RuntimeScheduler, called by Swift's ARC. Deallocates when the ref count reaches zero. */
inline void releaseRuntimeScheduler(expo::RuntimeScheduler *_Nonnull scheduler) {
  scheduler->release();
}

#endif // __cplusplus
