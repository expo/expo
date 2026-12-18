#if os(iOS)
import UIKit

extension ImageView {
  func setDraggable(_ draggable: Bool) {
    if draggable, dragDelegate == nil {
      let delegate = ImageDragDelegate()
      dragDelegate = delegate
      delegate.interaction.isEnabled = true
      addInteraction(delegate.interaction)
    } else if !draggable, let dragDelegate {
      dragDelegate.reset()
      removeInteraction(dragDelegate.interaction)
      self.dragDelegate = nil
    }
  }
}

final class ImageDragDelegate: NSObject, UIDragInteractionDelegate {
  private(set) lazy var interaction = UIDragInteraction(delegate: self)
  private weak var dragItem: UIDragItem?
  private var wasAnimating = false

  private var imageView: ImageView? {
    interaction.view as? ImageView
  }

  func reset() {
    dragItem = nil
    guard let thumbnail = imageView?.sdImageView, thumbnail.isHidden else {
      return
    }
    if wasAnimating {
      thumbnail.isHidden = false
    } else {
      // SDAnimatedImageView.setHidden(false) would restart a manually paused animation.
      thumbnail.layer.isHidden = false
    }
  }

  func dragInteraction(_ interaction: UIDragInteraction, itemsForBeginning session: UIDragSession) -> [UIDragItem] {
    // The image view can still show a placeholder or a previous source while loading.
    guard let imageView, !imageView.sdImageView.isHidden,
      let image = imageView.sourceImage, !image.isSymbolImage, let bitmap = image.cgImage else {
      return []
    }
    // UIKit can encode a named image as an asset reference that the receiving app can't resolve.
    let copy = UIImage(cgImage: bitmap, scale: image.scale, orientation: image.imageOrientation)
    let item = UIDragItem(itemProvider: NSItemProvider(object: copy))
    dragItem = item
    return [item]
  }

  func dragInteraction(_ interaction: UIDragInteraction, sessionWillBegin session: UIDragSession) {
    // Wait until the lift is complete so a long press can still present a context menu.
    if let dragItem, session.items.first === dragItem, let thumbnail = imageView?.sdImageView {
      wasAnimating = thumbnail.isAnimating
      thumbnail.isHidden = true
    }
  }

  func dragInteraction(
    _ interaction: UIDragInteraction,
    previewForCancelling item: UIDragItem,
    withDefault defaultPreview: UITargetedDragPreview
  ) -> UITargetedDragPreview? {
    // Don't animate back into a cell that now shows a different image.
    return item === dragItem ? defaultPreview : nil
  }

  func dragInteraction(_ interaction: UIDragInteraction, session: UIDragSession, didEndWith operation: UIDropOperation) {
    if let dragItem, session.items.first === dragItem {
      reset()
    }
  }

  func dragInteraction(_ interaction: UIDragInteraction, sessionAllowsMoveOperation session: UIDragSession) -> Bool {
    return false
  }
}
#endif
