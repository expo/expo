#if os(iOS)
import ExpoModulesTestCore
import Testing
import UIKit

@testable import ExpoImage
@testable import ExpoModulesCore

@MainActor
@Suite("Image dragging")
struct ImageDragTests {
  private let context = TestAppContext()
  private let view = ImageView()

  private var interactions: [UIDragInteraction] {
    view.interactions.compactMap { $0 as? UIDragInteraction }
  }

  private func setProp(_ name: String, to value: Any?) throws {
    let definition = ImageModule(appContext: context).definition()
    let prop = try #require(definition.views["ImageView"]?.propsDict()[name])
    try prop.set(value: value as Any, onView: view, appContext: context)
  }

  @Test
  func `dragging is opt-in and removing the prop removes the interaction`() throws {
    #expect(interactions.isEmpty)
    try setProp("draggable", to: true)
    try setProp("draggable", to: true)
    #expect(interactions.count == 1)
    #expect(interactions.first?.isEnabled == true)

    try setProp("draggable", to: false)
    #expect(interactions.isEmpty)
    try setProp("draggable", to: true)
    try setProp("draggable", to: nil)
    #expect(interactions.isEmpty)
  }

  @Test
  func `only the loaded image is available to copy`() throws {
    try setProp("draggable", to: true)
    let interaction = try #require(interactions.first)
    let delegate = try #require(interaction.delegate)
    let session = DragSession()
    let image = UIGraphicsImageRenderer(size: CGSize(width: 8, height: 8)).image { _ in }

    view.recyclingKey = "first"
    view.placeholderImage = image
    view.reload()
    #expect(delegate.dragInteraction(interaction, itemsForBeginning: session).isEmpty)

    view.renderImageRef(image)
    let items = delegate.dragInteraction(interaction, itemsForBeginning: session)
    #expect(items.count == 1)
    #expect(items.first?.itemProvider.canLoadObject(ofClass: UIImage.self) == true)
    #expect(delegate.dragInteraction?(interaction, sessionAllowsMoveOperation: session) == false)

    // The previous bitmap can remain visible while the next source loads.
    try setProp("source", to: [["uri": "https://example.com/next.jpg"]])
    #expect(delegate.dragInteraction(interaction, itemsForBeginning: session).isEmpty)

    view.renderImageRef(image)
    view.recyclingKey = "second"
    #expect(delegate.dragInteraction(interaction, itemsForBeginning: session).isEmpty)

    view.renderImageRef(try #require(UIImage(systemName: "star")))
    #expect(delegate.dragInteraction(interaction, itemsForBeginning: session).isEmpty)
  }
}

private final class DragSession: NSObject, UIDragSession {
  var localContext: Any?
  let items: [UIDragItem] = []
  let allowsMoveOperation = false
  let isRestrictedToDraggingApplication = false

  func location(in view: UIView) -> CGPoint { .zero }
  func hasItemsConforming(toTypeIdentifiers typeIdentifiers: [String]) -> Bool { false }
  func canLoadObjects(ofClass aClass: NSItemProviderReading.Type) -> Bool { false }
}
#endif
