#if os(iOS)
import ExpoModulesTestCore
import Testing
import UIKit

internal import SDWebImage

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

  private func enableDragging() throws -> (UIDragInteraction, UIDragInteractionDelegate) {
    try setProp("draggable", to: true)
    let interaction = try #require(interactions.first)
    return (interaction, try #require(interaction.delegate))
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
  func `only the loaded image is available to copy`() async throws {
    let (interaction, delegate) = try enableDragging()
    let session = DragSession()
    let bitmap = try #require(UIGraphicsImageRenderer(size: CGSize(width: 8, height: 6)).image { _ in }.cgImage)
    let asset = UIImageAsset()
    let traits = UITraitCollection(displayScale: 2)
    asset.register(UIImage(cgImage: bitmap, scale: 2, orientation: .right), with: traits)
    let image = asset.image(with: traits)
    try #require(image.imageAsset === asset)

    view.recyclingKey = "first"
    view.placeholderImage = image
    view.reload()
    #expect(delegate.dragInteraction(interaction, itemsForBeginning: session).isEmpty)

    view.renderImageRef(image)
    let items = delegate.dragInteraction(interaction, itemsForBeginning: session)
    #expect(items.count == 1)
    let provider = try #require(items.first?.itemProvider)
    let loaded: UIImage? = await withCheckedContinuation { continuation in
      provider.loadObject(ofClass: UIImage.self) { object, _ in
        continuation.resume(returning: object as? UIImage)
      }
    }
    let copy = try #require(loaded)
    #expect(copy.imageAsset !== asset)
    #expect(copy.cgImage?.width == bitmap.width)
    #expect(copy.scale == image.scale)
    #expect(copy.imageOrientation == image.imageOrientation)
    #expect(delegate.dragInteraction?(interaction, sessionAllowsMoveOperation: session) == false)

    try setProp("source", to: [["uri": "https://example.com/next.jpg"]])
    #expect(view.sdImageView.image === image)
    #expect(delegate.dragInteraction(interaction, itemsForBeginning: session).isEmpty)

    view.renderImageRef(image)
    view.recyclingKey = "second"
    #expect(delegate.dragInteraction(interaction, itemsForBeginning: session).isEmpty)

    view.renderImageRef(UIImage(ciImage: CIImage(color: .red)))
    #expect(delegate.dragInteraction(interaction, itemsForBeginning: session).isEmpty)

    view.renderImageRef(try #require(UIImage(systemName: "star")))
    #expect(delegate.dragInteraction(interaction, itemsForBeginning: session).isEmpty)
  }

  @Test(arguments: [UIDropOperation.copy, .cancel, .forbidden])
  func `only an active drag hides the thumbnail`(operation: UIDropOperation) throws {
    let (interaction, delegate) = try enableDragging()
    view.renderImageRef(UIGraphicsImageRenderer(size: CGSize(width: 8, height: 8)).image { _ in })
    let abandoned = DragSession()
    abandoned.items = delegate.dragInteraction(interaction, itemsForBeginning: abandoned)
    let session = DragSession()
    session.items = delegate.dragInteraction(interaction, itemsForBeginning: session)
    try #require(session.items.count == 1)
    delegate.dragInteraction?(interaction, sessionWillBegin: abandoned)
    #expect(!view.sdImageView.layer.isHidden)
    delegate.dragInteraction?(interaction, sessionWillBegin: session)
    #expect(view.sdImageView.layer.isHidden)
    #expect(!view.isHidden)
    #expect(delegate.dragInteraction(interaction, itemsForBeginning: DragSession()).isEmpty)
    delegate.dragInteraction?(interaction, session: session, didEndWith: operation)
    #expect(!view.sdImageView.layer.isHidden)
  }

  @Test
  func `reloading the same source keeps it hidden until the drag ends or the source changes`() throws {
    let (interaction, delegate) = try enableDragging()
    let session = DragSession()
    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 100, height: 100))
    view.frame = window.bounds
    window.addSubview(view)
    defer { view.removeFromSuperview() }
    let preview = UITargetedDragPreview(view: view)
    let renderer = UIGraphicsImageRenderer(size: CGSize(width: 8, height: 8))
    try setProp("source", to: [["uri": "https://example.com/photo.jpg"]])
    view.renderSourceImage(renderer.image { _ in })
    session.items = delegate.dragInteraction(interaction, itemsForBeginning: session)
    delegate.dragInteraction?(interaction, sessionWillBegin: session)

    let reloaded = renderer.image { _ in }
    view.renderSourceImage(reloaded)
    #expect(view.sdImageView.image === reloaded)
    #expect(view.sdImageView.layer.isHidden)

    let item = try #require(session.items.first)
    #expect(delegate.dragInteraction?(interaction, previewForCancelling: item, withDefault: preview) === preview)
    try setProp("source", to: SharedRef<UIImage>(renderer.image { _ in }))
    #expect(!view.sdImageView.layer.isHidden)
    #expect(delegate.dragInteraction?(interaction, previewForCancelling: item, withDefault: preview) == nil)
  }

  @Test(arguments: [true, false])
  func `dragging preserves playback across image reloads`(paused: Bool) async throws {
    let gif = try #require(Data(
      base64Encoded: "R0lGODlhCgAKAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQAFAAAACwAAAAACgAKAAAIEgABCBxIsKDBgwgT" +
        "KlzIsGHCgAAh+QQBFAABACwAAAAACgAKAIEAAP8AAAAAAAAAAAAIEgABCBxIsKDBgwgTKlzIsGHCgAA7"
    ))
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).gif")
    try gif.write(to: url)
    defer { try? FileManager.default.removeItem(at: url) }
    let definition = try #require(ImageModule(appContext: context).definition().views["ImageView"])
    let view = try #require(definition.createView(appContext: context)?.toUIView() as? ImageView)
    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 100, height: 100))
    view.frame = window.bounds
    window.addSubview(view)
    defer { view.removeFromSuperview() }
    let source = [["uri": url.absoluteString]]
    view.updateProps(["source": source, "draggable": true])
    view.viewDidUpdateProps()
    let thumbnail = view.sdImageView
    for _ in 0..<200 where !thumbnail.isAnimating {
      try await Task.sleep(for: .milliseconds(10))
    }
    try #require(thumbnail.isAnimating)
    if paused {
      thumbnail.stopAnimating()
    }

    let interaction = try #require(view.interactions.compactMap { $0 as? UIDragInteraction }.first)
    let delegate = try #require(interaction.delegate)
    let session = DragSession()
    session.items = delegate.dragInteraction(interaction, itemsForBeginning: session)
    try #require(session.items.count == 1)
    delegate.dragInteraction?(interaction, sessionWillBegin: session)
    let reloaded = try #require(SDAnimatedImage(data: gif, scale: 1))
    view.renderSourceImage(reloaded)
    #expect(thumbnail.layer.isHidden)
    delegate.dragInteraction?(interaction, session: session, didEndWith: .cancel)
    #expect(thumbnail.isAnimating == !paused)
    let operation = try #require(view.pendingOperation)
    view.updateProps(["source": source, "draggable": false])
    view.viewDidUpdateProps()
    #expect(view.pendingOperation === operation)
    #expect(thumbnail.isAnimating == !paused)
    view.updateProps(["source": source, "draggable": true, "allowDownscaling": false])
    view.viewDidUpdateProps()
    #expect(view.pendingOperation !== operation)
  }

  @Test
  func `recycling or disabling dragging restores the thumbnail`() throws {
    let (interaction, delegate) = try enableDragging()
    let image = UIGraphicsImageRenderer(size: CGSize(width: 8, height: 8)).image { _ in }
    view.recyclingKey = "first"
    view.renderImageRef(image)
    let first = DragSession()
    first.items = delegate.dragInteraction(interaction, itemsForBeginning: first)
    delegate.dragInteraction?(interaction, sessionWillBegin: first)
    #expect(view.sdImageView.layer.isHidden)

    view.recyclingKey = "second"
    view.renderImageRef(image)
    #expect(!view.sdImageView.layer.isHidden)
    let second = DragSession()
    second.items = delegate.dragInteraction(interaction, itemsForBeginning: second)
    delegate.dragInteraction?(interaction, sessionWillBegin: second)
    delegate.dragInteraction?(interaction, session: first, didEndWith: .cancel)
    #expect(view.sdImageView.layer.isHidden)
    try setProp("draggable", to: false)
    #expect(!view.sdImageView.layer.isHidden)
  }
}

private final class DragSession: NSObject, UIDragSession {
  var localContext: Any?
  var items: [UIDragItem] = []
  let allowsMoveOperation = false
  let isRestrictedToDraggingApplication = false

  func location(in view: UIView) -> CGPoint { .zero }
  func hasItemsConforming(toTypeIdentifiers typeIdentifiers: [String]) -> Bool { false }
  func canLoadObjects(ofClass aClass: NSItemProviderReading.Type) -> Bool { false }
}
#endif
