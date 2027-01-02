// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesCore

#if canImport(ExpoTaskManagerObjC)
import ExpoTaskManagerObjC
#endif

public typealias AppId = String
public typealias TaskName = String

private let EXECUTE_TASK_EVENT_NAME = "TaskManager.executeTask"

public final class TaskManagerModule: Module, EXTaskManagerInterface {
  let appId: AppId = "mainApplication"
  // Events that come before JS starts to observe them. Set to `nil` when JS starts to observe.
  // `execute(withBody:)` can run on any thread, so the queue is behind a lock.
  private let eventsQueue = Mutex<[[String: Any]]?>([])

  public func definition() -> ModuleDefinition {
    Name("ExpoTaskManager")

    Events(EXECUTE_TASK_EVENT_NAME)

    Constant("EVENT_NAME") {
      return EXECUTE_TASK_EVENT_NAME
    }

    OnStartObserving(EXECUTE_TASK_EVENT_NAME) {
      // Register here and not in `OnCreate`. A module whose JavaScript never runs must not take the app ID
      // from the module of the running app.
      EXTaskService.shared.setTaskManager(self, forAppId: appId, withUrl: findAppUrl())

      // When `OnStartObserving` is called, the app is ready to execute new tasks.
      // It sends all events that were queued before this call. We will not need the queue anymore.
      let queuedEvents = eventsQueue.withLock { queue in
        let events = queue ?? []
        queue = nil
        return events
      }
      for eventBody in queuedEvents {
        sendEvent(EXECUTE_TASK_EVENT_NAME, eventBody)
      }
    }

    AsyncFunction("isAvailableAsync") {
      return true
    }

    AsyncFunction("notifyTaskFinishedAsync") { (taskName: TaskName, response: [String: Any]) in
      EXTaskService.shared.notifyTask(withName: taskName, forAppId: appId, didFinishWithResponse: response)
    }

    AsyncFunction("isTaskRegisteredAsync") { (taskName: TaskName) in
      return hasRegisteredTask(withName: taskName)
    }

    AsyncFunction("getRegisteredTasksAsync") {
      return EXTaskService.shared.getRegisteredTasks(forAppId: appId)
    }

    AsyncFunction("getTaskOptionsAsync") { (taskName: TaskName) in
      return EXTaskService.shared.getOptionsForTaskName(taskName, forAppId: appId)
    }

    AsyncFunction("unregisterTaskAsync") { (taskName: TaskName) in
      try EXUtilities.catchException {
        self.unregisterTask(withName: taskName, consumerClass: nil)
      }
    }

    AsyncFunction("unregisterAllTasksAsync") {
      EXTaskService.shared.unregisterAllTasks(forAppId: appId)
    }
  }

  // MARK: - EXTaskManagerInterface

  public func hasRegisteredTask(withName taskName: TaskName) -> Bool {
    return EXTaskService.shared.hasRegisteredTask(withName: taskName, forAppId: appId)
  }

  public func task(withName taskName: TaskName, hasConsumerOf consumerClass: AnyClass) -> Bool {
    return EXTaskService.shared.task(withName: taskName, forAppId: appId, hasConsumerOf: consumerClass)
  }

  public func registerTask(withName taskName: TaskName, consumer consumerClass: AnyClass, options: [AnyHashable: Any] = [:]) {
    let appUrl = findAppUrl()
    EXTaskService.shared.registerTask(withName: taskName, appId: appId, appUrl: appUrl, consumerClass: consumerClass, options: options)
  }

  public func unregisterTask(withName taskName: TaskName, consumerClass: AnyClass?) {
    EXTaskService.shared.unregisterTask(withName: taskName, forAppId: appId, consumerClass: consumerClass)
  }

  public func hasBackgroundModeEnabled(_ backgroundMode: String) -> Bool {
    return EXTaskService.hasBackgroundModeEnabled(backgroundMode)
  }

  public func execute(withBody body: [String: Any]) {
    let isQueued = eventsQueue.withLock { queue in
      // The module was created, but JS is not listening for events yet.
      // In that case we need to queue them up.
      queue?.append(body)
      return queue != nil
    }
    if !isQueued {
      // JS is already listening to the event, we can emit it straight away.
      sendEvent(EXECUTE_TASK_EVENT_NAME, body)
    }
  }

  public func isRunningInHeadlessMode() -> Bool {
    return appContext?.constants?.constant(forKey: "isHeadless") as? Bool ?? false
  }

  private func findAppUrl() -> String? {
    return appContext?.constants?.constant(forKey: "experienceUrl") as? String
  }
}
