// Copyright 2015-present 650 Industries. All rights reserved.

import React
import ExpoModulesCore

func createScopedFileRequestHandler(appContext: AppContext) -> RCTFileRequestHandler {
  return ScopedFileRequestHandler(appContext: appContext)
}

// Private, because the generated Objective-C header cannot import the superclass.
private final class ScopedFileRequestHandler: RCTFileRequestHandler {
  private weak var appContext: AppContext?
  private let deniedRequestQueue = OperationQueue()

  init(appContext: AppContext) {
    self.appContext = appContext
    super.init()
  }

  override func send(_ request: URLRequest!, with delegate: (any RCTURLRequestDelegate)!) -> Any! {
    if let url = request.url, canRead(url) {
      return super.send(request, with: delegate)
    }
    let operation = BlockOperation()
    operation.addExecutionBlock { [weak operation] in
      guard let operation, !operation.isCancelled else {
        return
      }
      delegate.urlRequest(operation, didCompleteWithError: CocoaError(.fileReadNoPermission))
    }
    deniedRequestQueue.addOperation(operation)
    return operation
  }

  override func invalidate() {
    deniedRequestQueue.cancelAllOperations()
    super.invalidate()
  }

  private func canRead(_ url: URL) -> Bool {
    guard let appContext else {
      return false
    }
    return FileSystemUtilities.permissions(appContext, for: URL(fileURLWithPath: url.path)).contains(.read)
  }
}
