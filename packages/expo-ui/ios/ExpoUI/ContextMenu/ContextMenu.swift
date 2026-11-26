import SwiftUI
import ExpoModulesCore

struct ContextMenuWithPreview<ActivationElement: View, Preview: View, MenuContent: View>: View {
  let activationElement: ActivationElement
  let preview: Preview
  let menuContent: MenuContent

  var body: some View {
    if #available(iOS 16.0, tvOS 16.0, *) {
      activationElement.contextMenu(menuItems: {
        menuContent
      }, preview: {
        preview
      })
    } else {
      activationElement.contextMenu(menuItems: {
        menuContent
      })
    }
  }
}

internal struct LongPressContextMenu<ActivationElement: View, MenuContent: View>: View {
  let activationElement: ActivationElement
  let menuContent: MenuContent

  var body: some View {
    activationElement.contextMenu(menuItems: {
      menuContent
    })
  }
}

@ExpoView<ExpoUIViewProps>("ContextMenu")
public struct ContextMenuView: View {
  public var body: some View {
    content
      .applyExpoUIViewProps(props, appContext: appContext)
  }

  @ViewBuilder
  private var content: some View {
    let activationElement = children.slot("trigger")
    let menuContent = children.slot("items")
    let preview = children.slot("preview")

    if let activationElement {
      if let preview {
        ContextMenuWithPreview(
          activationElement: activationElement,
          preview: preview,
          menuContent: menuContent
        )
      } else {
        LongPressContextMenu(
          activationElement: activationElement,
          menuContent: menuContent
        )
      }
    }
  }
}
