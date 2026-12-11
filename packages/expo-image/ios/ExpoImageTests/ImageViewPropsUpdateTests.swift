import Foundation
import Testing
import UIKit

internal import SDWebImage

@testable import ExpoImage
@testable import ExpoModulesCore

@MainActor
private struct ImageViewHarness {
  let appContext = AppContext()
  let viewDefinition: AnyViewDefinition
  let view: ImageView

  init() throws {
    let definition = ImageModule(appContext: appContext).definition()
    viewDefinition = try #require(definition.views[DEFAULT_MODULE_VIEW])
    view = ImageView(appContext: appContext)
    view.bounds = CGRect(x: 0, y: 0, width: 100, height: 100)
  }

  func setSource(_ uri: String) throws {
    let prop = try #require(viewDefinition.propsDict()["source"])
    try prop.set(value: [["uri": uri]], onView: view, appContext: appContext)
  }

  /// Does what React Native does after it updates the props of a view.
  func didUpdateProps() throws {
    let appleView = try #require(AppleView.from(view))
    viewDefinition.callLifecycleMethods(withType: .didUpdateProps, forView: appleView)
  }
}

@MainActor
@Suite("ImageView props updates")
struct ImageViewPropsUpdateTests {
  @Test
  func `keeps the running load when no image prop changed`() throws {
    let harness = try ImageViewHarness()
    try harness.setSource("https://example.com/image.png")
    try harness.didUpdateProps()
    let operation = try #require(harness.view.pendingOperation)

    // React Native updates the props of a view on each frame of a `LayoutAnimation`.
    try harness.didUpdateProps()
    try harness.didUpdateProps()

    #expect(harness.view.pendingOperation === operation)
    #expect(operation.isCancelled == false)
  }
}
