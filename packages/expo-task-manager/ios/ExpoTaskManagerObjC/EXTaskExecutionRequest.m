// Copyright 2018-present 650 Industries. All rights reserved.

#import <ExpoTaskManager/EXTaskExecutionRequest.h>

@interface EXTaskExecutionRequest ()

@property (nonatomic, strong, nullable) NSMutableSet<id<EXTaskInterface>> *tasks;
@property (nonatomic, strong, nullable) NSMutableArray<id> *results;
@property (nonatomic, assign) int tasksCount;

@end

// The request is touched from two threads at once. The BGTask launch
// (EXTaskService _runTasksSupportingLaunchReason -> maybeEvaluate) runs on the BGTaskScheduler
// queue while task:didFinishWithResult: (and the callback, which sets `_tasks = nil`) runs on the
// module queue. Without a lock, `[_tasks count]` could message a set the other thread had just
// released ("-[NSRecursiveLock count]: unrecognized selector"). Every read and write of
// _tasks/_results/_callback happens under @synchronized(self). The callback is taken and cleared
// under the lock and invoked outside it, because it re-enters EXTaskService (its own lock) and
// drops the last strong reference to this request.

@implementation EXTaskExecutionRequest

- (instancetype)initWithCallback:(void(^)(NSArray *results))callback
{
  if (self = [super init]) {
    _callback = callback;
    _tasks = [NSMutableSet new];
    _results = [NSMutableArray new];
  }
  return self;
}

- (void)addTask:(nonnull id<EXTaskInterface>)task
{
  @synchronized (self) {
    [_tasks addObject:task];
  }
}

- (void)task:(nonnull id<EXTaskInterface>)task didFinishWithResult:(id)result
{
  @synchronized (self) {
    [_tasks removeObject:task];
    [_results addObject:result];
  }
  [self maybeEvaluate];
}

- (BOOL)isIncludingTask:(nullable id<EXTaskInterface>)task
{
  if (!task) {
    return NO;
  }
  @synchronized (self) {
    return [_tasks containsObject:task];
  }
}

- (void)maybeEvaluate
{
  [self _maybeExecuteCallback];
}

# pragma mark - helpers

- (void)_maybeExecuteCallback
{
  // Make a strong pointer to self before executing a callback as the request may be deallocated there,
  // due to this fact `_callback = nil;` was crashing on older versions of iOS (below 12.0).
  __strong EXTaskExecutionRequest *strongSelf = self;

  // Capture the callback and results, then clear the request state before invoking. The callback is a
  // one-shot completion that unregisters this request and breaks the retain cycle keeping its captured
  // state alive, so a re-entrant or duplicated evaluation (e.g. a task finishing during a foreground
  // transition) must not pass the `_callback` guard again and fire against freed memory.
  // The check and the capture are one critical section, so two threads
  // evaluating at the same time can't both take the callback, and nobody reads _tasks mid-clear.
  void (^callback)(NSArray *) = nil;
  NSArray *results = nil;
  @synchronized (self) {
    if (_callback && [_tasks count] == 0) {
      callback = _callback;
      results = _results ?: @[];
      _callback = nil;
      _tasks = nil;
      _results = nil;
    }
  }

  if (callback) {
    callback(results);
  }
  strongSelf = nil;
}

@end
