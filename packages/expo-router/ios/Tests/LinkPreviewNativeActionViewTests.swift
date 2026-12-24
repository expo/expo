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
  func `disabled nested menu shows no subtitle after the subtitle is cleared`() throws {
    let root = LinkPreviewNativeActionView(appContext: nil)
    let nested = LinkPreviewNativeActionView(appContext: nil)
    let child = LinkPreviewNativeActionView(appContext: nil)
    root.mountChildComponentView(nested, index: 0)
    nested.mountChildComponentView(child, index: 0)
    nested.title = "Locked submenu"
    nested.subtitle = "Unlock to use"
    nested.disabled = true

    nested.subtitle = nil

    let rootMenu = try #require(root.uiAction as? UIMenu)
    let disabledElement = try #require(rootMenu.children.first as? UIAction)
    #expect(disabledElement.subtitle == nil)
  }

  @Test
  func `disabled inline menu disables its children until it is enabled again`() throws {
    let root = LinkPreviewNativeActionView(appContext: nil)
    let inline = LinkPreviewNativeActionView(appContext: nil)
    let child = LinkPreviewNativeActionView(appContext: nil)
    root.mountChildComponentView(inline, index: 0)
    inline.mountChildComponentView(child, index: 0)
    inline.displayInline = true
    child.title = "Move message"
    inline.disabled = true

    let disabledRootMenu = try #require(root.uiAction as? UIMenu)
    let disabledSection = try #require(disabledRootMenu.children.first as? UIMenu)
    #expect(disabledSection.options.contains(.displayInline))
    let disabledChild = try #require(disabledSection.children.first as? UIAction)
    #expect(disabledChild.title == "Move message")
    #expect(disabledChild.attributes.contains(.disabled))

    inline.disabled = false

    // `updateMenu()` builds a new `UIMenu`, so read the root menu again.
    let enabledRootMenu = try #require(root.uiAction as? UIMenu)
    let enabledSection = try #require(enabledRootMenu.children.first as? UIMenu)
    let enabledChild = try #require(enabledSection.children.first as? UIAction)
    #expect(enabledChild.title == "Move message")
    #expect(!enabledChild.attributes.contains(.disabled))
  }

  @Test
  func `disabled inline menu keeps a nested inline section and disables its children`() throws {
    let root = LinkPreviewNativeActionView(appContext: nil)
    let outer = LinkPreviewNativeActionView(appContext: nil)
    let inner = LinkPreviewNativeActionView(appContext: nil)
    let child = LinkPreviewNativeActionView(appContext: nil)
    root.mountChildComponentView(outer, index: 0)
    outer.mountChildComponentView(inner, index: 0)
    inner.mountChildComponentView(child, index: 0)
    outer.displayInline = true
    inner.displayInline = true
    child.title = "Move message"
    outer.disabled = true

    let rootMenu = try #require(root.uiAction as? UIMenu)
    let outerSection = try #require(rootMenu.children.first as? UIMenu)
    #expect(outerSection.options.contains(.displayInline))
    let innerSection = try #require(outerSection.children.first as? UIMenu)
    #expect(innerSection.options.contains(.displayInline))
    let innerChild = try #require(innerSection.children.first as? UIAction)
    #expect(innerChild.title == "Move message")
    #expect(innerChild.attributes.contains(.disabled))
  }
}
