//  Copyright © 2024 650 Industries. All rights reserved.

import ExpoModulesCore
import UIKit

/**
 Presentation options for a notification whose handler didn't answer in time. This matches the behavior that
 the built-in JS notification handler asks for, so a slow handler doesn't drop the notification.
 */
let defaultPresentationOptions: UNNotificationPresentationOptions = [.banner, .list, .sound, .badge]

public protocol SingleNotificationHandlerTaskDelegate: AnyObject {
  func taskDidFinish(_ task: SingleNotificationHandlerTask)
  func handleNotification(_ notification: UNNotification, taskId: String)
  func handleNotificationTimeout(_ notification: UNNotification, taskId: String)
}

public class SingleNotificationHandlerTask {
  public let identifier: String
  /**
   Unique identifier of the task. Two notifications can have the same `identifier`.
   */
  public let taskId = UUID().uuidString

  private let notification: UNNotification
  private var completionHandler: ((UNNotificationPresentationOptions) -> Void)?
  private let delegate: SingleNotificationHandlerTaskDelegate

  private var timer: Timer?

  public init(
    notification: UNNotification,
    completionHandler: @escaping (UNNotificationPresentationOptions) -> Void,
    delegate: SingleNotificationHandlerTaskDelegate
  ) {
    self.identifier = notification.request.identifier
    self.delegate = delegate
    self.notification = notification
    self.completionHandler = completionHandler
  }

  public func start() {
    delegate.handleNotification(notification, taskId: taskId)
    timer = Timer.scheduledTimer(timeInterval: 3, target: self, selector: #selector(timeout), userInfo: nil, repeats: false)
  }

  @objc
  public func timeout() {
    delegate.handleNotificationTimeout(notification, taskId: taskId)
    _ = processNotificationWithOptions(defaultPresentationOptions)
  }

  public func processNotificationWithOptions(_ options: UNNotificationPresentationOptions) -> Bool {
    if let completionHandler = completionHandler {
      DispatchQueue.main.async {
        completionHandler(options)
      }
      finish()
      return true
    }
    finish()
    return false
  }

  public func finish() {
    timer?.invalidate()
    self.completionHandler = nil
    delegate.taskDidFinish(self)
  }
}
