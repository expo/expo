//  Copyright © 2019 650 Industries. All rights reserved.

import Foundation

private final class MethodInvocationHolder {
  private let updatesLogger: UpdatesLogger
  private let procedure: StateMachineProcedure
  private let onMethodInvocationComplete: (_ invocationHolder: MethodInvocationHolder) -> Void

  init(
    updatesLogger: UpdatesLogger,
    procedure: StateMachineProcedure,
    onMethodInvocationComplete: @escaping (_ invocationHolder: MethodInvocationHolder) -> Void
  ) {
    self.updatesLogger = updatesLogger
    self.procedure = procedure
    self.onMethodInvocationComplete = onMethodInvocationComplete
  }

  func execute(stateMachineProcedureContext: StateMachineProcedureContext) {
    var isCompleted = false

    let loggerTimer = updatesLogger.startTimer(label: self.procedure.getLoggerTimerLabel())
    procedure.run(procedureContext: ProcedureContext(
      processStateEventCallback: { event in
        assert(!isCompleted, "Cannot set state after procedure completion")
        stateMachineProcedureContext.processStateEvent(event)
      },
      getCurrentStateCallback: {
        assert(!isCompleted, "Cannot get state after procedure completion")
        return stateMachineProcedureContext.getCurrentState()
      },
      resetStateAfterRestartCallback: {
        assert(!isCompleted, "Cannot reset state after procedure completion")
        stateMachineProcedureContext.resetStateAfterRestart()
      },
      onCompleteCallback: {
        isCompleted = true
        loggerTimer.stop()
        self.onMethodInvocationComplete(self)
      }
    ))
  }
}

/**
 A serial task queue, where each task is an asynchronous task. Guarantees that all queued tasks
 are run sequentially.
 */
final class StateMachineSerialExecutorQueue {
  private let updatesLogger: UpdatesLogger
  private let stateMachineProcedureContext: StateMachineProcedureContext

  required init(updatesLogger: UpdatesLogger, stateMachineProcedureContext: StateMachineProcedureContext) {
    self.updatesLogger = updatesLogger
    self.stateMachineProcedureContext = stateMachineProcedureContext
  }

  private var internalQueue: [MethodInvocationHolder] = []
  private var currentMethodInvocation: MethodInvocationHolder?
  private var isDraining = false

  /**
   Queue a procedure for execution.
   */
  func queueExecution(stateMachineProcedure: StateMachineProcedure) {
    let holder = MethodInvocationHolder(
      updatesLogger: updatesLogger,
      procedure: stateMachineProcedure,
      onMethodInvocationComplete: { invocationHolder in
        self.completeMethodInvocation(invocationHolder)
      }
    )

    let shouldDrain: Bool = dispatchQueue.sync {
      internalQueue.append(holder)
      guard !isDraining, currentMethodInvocation == nil else {
        return false
      }
      isDraining = true
      return true
    }

    if shouldDrain {
      drainQueue()
    }
  }

  private let dispatchQueue = DispatchQueue(label: "expo.statemachine.serialexecutorqueue")

  private func completeMethodInvocation(_ invocationHolder: MethodInvocationHolder) {
    let shouldDrain: Bool = dispatchQueue.sync {
      guard self.currentMethodInvocation === invocationHolder else {
        assertionFailure("Completed procedure does not match currentMethodInvocation")
        return false
      }
      self.currentMethodInvocation = nil
      guard !isDraining, !internalQueue.isEmpty else {
        return false
      }
      isDraining = true
      return true
    }

    if shouldDrain {
      drainQueue()
    }
  }

  private func drainQueue() {
    while true {
      let nextToExecute: MethodInvocationHolder? = dispatchQueue.sync {
        guard currentMethodInvocation == nil, let nextMethodInvocation = internalQueue.dequeue() else {
          isDraining = false
          return nil
        }
        currentMethodInvocation = nextMethodInvocation
        return nextMethodInvocation
      }

      guard let nextToExecute else {
        return
      }
      nextToExecute.execute(stateMachineProcedureContext: stateMachineProcedureContext)
    }
  }
}

internal extension Array where Element: Any {
  mutating func dequeue() -> Element? {
    guard !self.isEmpty else {
      return nil
    }
    return self.removeFirst()
  }
}
