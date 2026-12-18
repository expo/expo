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
      removeInteraction(existing)
    }
  }

  public func dragInteraction(_ interaction: UIDragInteraction, itemsForBeginning session: UIDragSession) -> [UIDragItem] {
    // The image view can still show a placeholder or a previous source while loading.
    guard let image = sourceImage, !image.isSymbolImage else {
      return []
    }
    return [UIDragItem(itemProvider: NSItemProvider(object: image))]
  }

  public func dragInteraction(_ interaction: UIDragInteraction, sessionAllowsMoveOperation session: UIDragSession) -> Bool {
    return false
  }
}
#endif
