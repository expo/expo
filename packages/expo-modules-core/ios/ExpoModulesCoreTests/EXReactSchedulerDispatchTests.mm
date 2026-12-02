// Copyright 2025-present 650 Industries. All rights reserved.

#import <XCTest/XCTest.h>

#import <ExpoModulesCore/EXReactSchedulerDispatch.h>

#import <react/renderer/runtimescheduler/RuntimeScheduler.h>

using facebook::react::RuntimeScheduler;

namespace {

// A task for `dispatchOnReactScheduler` that counts how often it runs and how many references to it are left.
struct TestTask {
  int runs = 0;
  int references = 1;
};

void performTestTask(void *task, int action)
{
  auto *testTask = static_cast<TestTask *>(task);
  switch (action) {
    case expo::ScheduledTask::runAction:
      testTask->runs++;
      break;
    case expo::ScheduledTask::retainAction:
      testTask->references++;
      break;
    case expo::ScheduledTask::releaseAction:
      testTask->references--;
      break;
  }
}

} // namespace

@interface EXReactSchedulerDispatchTests : XCTestCase
@end

@implementation EXReactSchedulerDispatchTests

- (void)testCreatingHandleWithoutSchedulerReturnsNull
{
  XCTAssertEqual(expo::createReactSchedulerHandle(nullptr), nullptr);
}

- (void)testDispatchDropsTaskWhenHandleIsNull
{
  // A null handle is what `createReactSchedulerHandle` returns when there was no
  // scheduler to reference, so dispatching through it must be a safe no-op that
  // releases the task.
  TestTask task;
  expo::dispatchOnReactScheduler(nullptr, /* NormalPriority */ 3, &task, performTestTask);

  XCTAssertEqual(task.runs, 0);
  XCTAssertEqual(task.references, 0);
}

- (void)testDispatchForwardsTaskToLiveScheduler
{
  auto scheduledWorkCount = std::make_shared<int>(0);
  auto scheduler = std::make_shared<RuntimeScheduler>(
    [scheduledWorkCount](std::function<void(facebook::jsi::Runtime &)> &&work) {
      (*scheduledWorkCount)++;
    });
  void *handle = expo::createReactSchedulerHandle(scheduler);
  XCTAssertNotEqual(handle, nullptr);

  TestTask task;
  expo::dispatchOnReactScheduler(handle, /* UserBlockingPriority */ 2, &task, performTestTask);

  // The scheduler requested a work loop from the runtime executor, which is how a scheduled
  // task reaches the JS thread. Running the loop requires a jsi::Runtime, so this test only
  // asserts that the task was handed over to the scheduler, which keeps a reference to it.
  XCTAssertEqual(*scheduledWorkCount, 1);
  XCTAssertEqual(task.runs, 0);
  XCTAssertGreaterThan(task.references, 0);

  // Destroying the scheduler destroys the queued task without running it, which releases it.
  scheduler.reset();
  XCTAssertEqual(task.runs, 0);
  XCTAssertEqual(task.references, 0);
}

- (void)testDispatchDropsTaskWhenSchedulerIsGone
{
  auto scheduledWorkCount = std::make_shared<int>(0);
  auto scheduler = std::make_shared<RuntimeScheduler>(
    [scheduledWorkCount](std::function<void(facebook::jsi::Runtime &)> &&work) {
      (*scheduledWorkCount)++;
    });
  void *handle = expo::createReactSchedulerHandle(scheduler);

  // The React instance owns the scheduler and destroys it on teardown (e.g. reload),
  // while native code can keep dispatching through a retained JavaScriptRuntime.
  // The handle must not extend the scheduler's lifetime, so once the owner releases it,
  // dispatching cannot reach the scheduler at all anymore.
  scheduler.reset();

  TestTask task;
  expo::dispatchOnReactScheduler(handle, /* ImmediatePriority */ 1, &task, performTestTask);

  XCTAssertEqual(task.runs, 0);
  XCTAssertEqual(task.references, 0);
  XCTAssertEqual(*scheduledWorkCount, 0);
}

@end
