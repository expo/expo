import Testing
import UIKit

@testable import ExpoRouter

@Suite("Link preview native action view")
@MainActor
struct LinkPreviewNativeActionViewTests {
  @Test
  func `disabled nested menu becomes a disabled action until it is enabled again`() throws {
    let root = LinkPreviewNativeActionView(appContext: nil)
    let nested = LinkPreviewNativeActionView(appContext: nil)
    let child = LinkPreviewNativeActionView(appContext: nil)
    root.mountChildComponentView(nested, index: 0)
    nested.mountChildComponentView(child, index: 0)
    nested.title = "Locked submenu"
    child.title = "Move message"
    nested.disabled = true

    let disabledRootMenu = try #require(root.uiAction as? UIMenu)
    let disabledElement = try #require(disabledRootMenu.children.first as? UIAction)
    #expect(disabledElement.title == "Locked submenu")
    #expect(disabledElement.attributes.contains(.disabled))

    nested.disabled = false

    // `updateMenu()` builds a new `UIMenu`, so read the root menu again.
    let enabledRootMenu = try #require(root.uiAction as? UIMenu)
    let enabledElement = try #require(enabledRootMenu.children.first as? UIMenu)
    #expect(enabledElement.title == "Locked submenu")
    #expect(enabledElement.children.first?.title == "Move message")
  }

  @Test
  func `disabled inline menu keeps its section and disables its children`() throws {
    let root = LinkPreviewNativeActionView(appContext: nil)
    let inline = LinkPreviewNativeActionView(appContext: nil)
    let child = LinkPreviewNativeActionView(appContext: nil)
    root.mountChildComponentView(inline, index: 0)
    inline.mountChildComponentView(child, index: 0)
    inline.displayInline = true
    child.title = "Move message"
    inline.disabled = true

    let rootMenu = try #require(root.uiAction as? UIMenu)
    let section = try #require(rootMenu.children.first as? UIMenu)
    #expect(section.options.contains(.displayInline))
    let sectionChild = try #require(section.children.first as? UIAction)
    #expect(sectionChild.title == "Move message")
    #expect(sectionChild.attributes.contains(.disabled))
  }
}
