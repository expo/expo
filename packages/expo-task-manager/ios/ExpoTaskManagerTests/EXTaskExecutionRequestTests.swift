import ExpoModulesCore
import Foundation
import Testing

@testable import ExpoTaskManager

@Suite("EXTaskExecutionRequest")
struct EXTaskExecutionRequestTests {
  // The task service evaluates a request on the launch thread right after adding its tasks, while those
  // tasks can already be finishing on other threads. Racing both many times makes a missing lock show up
  // as a crash or as a callback that runs twice or without every result.
  @Test
  func `completes once with every result when tasks finish while the request is being evaluated`() throws {
    let taskCount = 8
    let evaluatorCount = 8
    let evaluationsPerEvaluator = 50

    for round in 0..<1_000 {
      let completions = Completions()
      // Sharing the request across threads is what this test is about, so it can't be `Sendable`-checked.
      nonisolated(unsafe) let request = EXTaskExecutionRequest { results in
        completions.record(results)
      }
      nonisolated(unsafe) let tasks = (0..<taskCount).map { _ in IdleTask() }
      tasks.forEach(request.addTask)

      DispatchQueue.concurrentPerform(iterations: taskCount + evaluatorCount) { index in
        if index < taskCount {
          request.task(tasks[index], didFinishWithResult: index)
        } else {
          for _ in 0..<evaluationsPerEvaluator {
            request.maybeEvaluate()
          }
        }
      }

      try #require(completions.results == [Array(0..<taskCount)], "round \(round)")
    }
  }
}

private final class Completions: Sendable {
  private let storage = Mutex<[[Int]]>([])

  /// The results of every time the callback ran, each sorted as tasks finish in any order.
  var results: [[Int]] {
    return storage.withLock { $0 }
  }

  func record(_ results: [Any]) {
    let sorted = results.compactMap { $0 as? Int }.sorted()
    storage.withLock { $0.append(sorted) }
  }
}

/// The request only tracks which tasks are still running, so a task that does nothing will do.
private final class IdleTask: NSObject, EXTaskInterface {
  let name = "task"
  let appId = "EXTaskExecutionRequestTests"
  let appUrl = ""
  let consumer: EXTaskConsumerInterface = IdleConsumer()
  var options: [AnyHashable: Any]?

  func execute(withData data: [AnyHashable: Any]?, withError error: Error?) {}
}

private final class IdleConsumer: NSObject, EXTaskConsumerInterface {
  var task: EXTaskInterface?

  func taskType() -> String {
    return "idle"
  }

  func didRegisterTask(_ task: EXTaskInterface) {}
}
