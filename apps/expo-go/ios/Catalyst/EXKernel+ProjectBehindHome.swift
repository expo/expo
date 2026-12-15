// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import Foundation

/// On the Mac, Home is a section of the window, and a project that runs keeps running behind it with
/// its JavaScript state. `EXKernel` keeps the app record of that project when Home comes to the
/// front. The project stops when another project opens, when its folder closes, or when a new dev
/// server starts for its folder. Stop and a crash of the dev server do not stop it.
extension EXKernel {
  /// The project that keeps running behind Home. `nil` while a project is in front.
  var projectBehindHome: EXKernelAppRecord? {
    let visibleApp: EXKernelAppRecord? = self.visibleApp
    guard visibleApp == nil else {
      return nil
    }
    for case let recordId as String in appRegistry.appEnumerator() {
      let record: EXKernelAppRecord? = appRegistry.record(forId: recordId)
      if let record, record.status == kEXKernelAppRecordStatusRunning {
        return record
      }
    }
    return nil
  }

  /// Brings the project behind Home to the front as it is, when it loaded from `url`. It does not
  /// load again.
  /// - Returns: Whether that project is in front now.
  func showProjectBehindHome(loadedFrom url: URL) -> Bool {
    guard let record = projectBehindHome, record.appLoader.manifestUrl == url, let browserController else {
      return false
    }
    browserController.moveAppToVisible(record)
    return true
  }

  /// Stops the project behind Home, the way Home stops a project on iOS.
  @MainActor
  func stopProjectBehindHome() {
    guard let record = projectBehindHome else {
      return
    }
    ProjectSourceSession.end()
    appRegistry.unregisterApp(with: record)
  }
}
#endif
