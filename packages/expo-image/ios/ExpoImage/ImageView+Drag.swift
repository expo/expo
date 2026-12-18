#if os(iOS)
import UIKit

extension ImageView: UIDragInteractionDelegate {
  func setDraggable(_ draggable: Bool) {
    let existing = interactions.first { ($0 as? UIDragInteraction)?.delegate === self }
    if draggable && existing == nil {
      let interaction = UIDragInteraction(delegate: self)
      interaction.isEnabled = true
      addInteraction(interaction)
    } else if !draggable, let existing {
      resetDrag()
      removeInteraction(existing)
    }
  }

  func resetDrag() {
    dragItem = nil
    sdImageView.isHidden = false
  }

  public func dragInteraction(_ interaction: UIDragInteraction, itemsForBeginning session: UIDragSession) -> [UIDragItem] {
    // The image view can still show a placeholder or a previous source while loading.
    guard let image = sourceImage, !image.isSymbolImage, let bitmap = image.cgImage else {
      return []
    }
    // UIKit can encode a named image as an asset reference that the receiving app can't resolve.
    let copy = UIImage(cgImage: bitmap, scale: image.scale, orientation: image.imageOrientation)
    let item = UIDragItem(itemProvider: NSItemProvider(object: copy))
    dragItem = item
    return [item]
  }

  public func dragInteraction(_ interaction: UIDragInteraction, sessionWillBegin session: UIDragSession) {
    // Wait until the lift is complete so a long press can still present a context menu.
    if let dragItem, session.items.first === dragItem {
      sdImageView.isHidden = true
    }
  }

  public func dragInteraction(
    _ interaction: UIDragInteraction,
    previewForCancelling item: UIDragItem,
    withDefault defaultPreview: UITargetedDragPreview
  ) -> UITargetedDragPreview? {
    // Don't animate back into a cell that now shows a different image.
    return item === dragItem ? defaultPreview : nil
  }

  public func dragInteraction(_ interaction: UIDragInteraction, session: UIDragSession, didEndWith operation: UIDropOperation) {
    if let dragItem, session.items.first === dragItem {
      resetDrag()
    }
  }

  public func dragInteraction(_ interaction: UIDragInteraction, sessionAllowsMoveOperation session: UIDragSession) -> Bool {
    return false
  }
}
#endif
