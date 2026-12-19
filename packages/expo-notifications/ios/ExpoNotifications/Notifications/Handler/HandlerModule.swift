//  Copyright © 2024 650 Industries. All rights reserved.

import ExpoModulesCore
import UIKit
import MachO

let onHandleNotification = "onHandleNotification"
let onHandleNotificationTimeout = "onHandleNotificationTimeout"

open class HandlerModule: Module, NotificationDelegate, SingleNotificationHandlerTaskDelegate {
  var tasksMap: [String: SingleNotificationHandlerTask] = [:]

  public func definition() -> ModuleDefinition {
    Name("ExpoNotificationsHandlerModule")

    Events([onHandleNotification, onHandleNotificationTimeout])

    OnStartObserving {
      NotificationCenterManager.shared.addDelegate(self)
    }

    OnStopObserving {
      NotificationCenterManager.shared.removeDelegate(self)
    }

    AsyncFunction("handleNotificationAsync") { (taskId: String, behavior: NotificationBehavior, promise: Promise) in
      // JS code from an earlier version of this package passes the notification identifier instead of the task identifier.
      guard let task = tasksMap[taskId] ?? tasksMap.values.first(where: { $0.identifier == taskId }) else {
        promise.reject("ERR_NOTIFICATION_HANDLED", "Failed to handle notification task \(taskId) because it has already been handled")
        return
      }
      if task.processNotificationWithOptions(behavior.presentationOptions) {
        promise.resolve(nil)
      } else {
        promise.reject("ERR_NOTIFICATION_RESPONSE_TIMEOUT", "Notification has already been handled. Most probably the request has timed out.")
      }
    }
    .runOnQueue(.main)
  }

  // MARK: - NotificationDelegate

  open func willPresent(_ notification: UNNotification, completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) -> Bool {
    dispatchPrecondition(condition: .onQueue(.main))
    let task = SingleNotificationHandlerTask(notification: notification, completionHandler: completionHandler, delegate: self)
    tasksMap[task.taskId] = task
    task.start()
    return true
  }

  // MARK: - SingleNotificationHandlerTaskDelegate

  public func taskDidFinish(_ task: SingleNotificationHandlerTask) {
    tasksMap[task.taskId] = nil
  }

  public func handleNotification(_ notification: UNNotification, taskId: String) {
    sendEvent(onHandleNotification, [
      "id": notification.request.identifier,
      "taskId": taskId,
      "notification": NotificationRecord(from: notification).toDictionary(appContext: appContext)
    ])
  }

  public func handleNotificationTimeout(_ notification: UNNotification, taskId: String) {
    sendEvent(onHandleNotificationTimeout, [
      "id": notification.request.identifier,
      "taskId": taskId,
      "notification": NotificationRecord(from: notification).toDictionary(appContext: appContext)
    ])
  }
}

struct NotificationBehavior: Record {
  @Field var shouldShowAlert: Bool = false
  @Field var shouldShowBanner: Bool = false
  @Field var shouldShowList: Bool = false
  @Field var shouldPlaySound: Bool = false
  @Field var shouldSetBadge: Bool = false

  var presentationOptions: UNNotificationPresentationOptions {
    var options: UNNotificationPresentationOptions = []

    // Deprecated but kept for backward compatibility
    if shouldShowAlert {
      options.insert(.alert)
    }
    if shouldShowBanner {
      options.insert(.banner)
    }
    if shouldShowList {
      options.insert(.list)
    }
    if shouldPlaySound {
      options.insert(.sound)
    }
    if shouldSetBadge {
      options.insert(.badge)
    }

    return options
  }
}
