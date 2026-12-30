// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import SwiftUI
import Testing

@testable import ExpoModulesCore

@ExpoModule
private final class CodableEdgeInsetsModule: Module {
  @JS
  func swap(insets: EdgeInsets) -> EdgeInsets {
    return EdgeInsets(top: insets.bottom, leading: insets.trailing, bottom: insets.top, trailing: insets.leading)
  }

  @JS
  func swapUIKit(insets: UIEdgeInsets) -> UIEdgeInsets {
    return UIEdgeInsets(top: insets.bottom, left: insets.right, bottom: insets.top, right: insets.left)
  }
}

@Suite("JavaScriptCodable+EdgeInsets")
@JavaScriptActor
private struct JavaScriptCodableEdgeInsetsTests {
  let appContext: AppContext

  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  init() {
    appContext = AppContext.create()
    appContext.moduleRegistry.register(module: CodableEdgeInsetsModule(appContext: appContext), name: nil)
  }

  @Test
  func `converts EdgeInsets as a @JS argument and result`() throws {
    let runtime = try runtime
    let result = try runtime.eval(
      "JSON.stringify(expo.modules.CodableEdgeInsetsModule.swap({ top: 1, leading: 2, bottom: 3, trailing: 4 }))"
    )
    #expect(try result.asString() == #"{"top":3,"leading":4,"bottom":1,"trailing":2}"#)
  }

  @Test
  func `converts UIEdgeInsets as a @JS argument and result`() throws {
    let runtime = try runtime
    let result = try runtime.eval(
      "JSON.stringify(expo.modules.CodableEdgeInsetsModule.swapUIKit({ top: 1, left: 2, bottom: 3, right: 4 }))"
    )
    #expect(try result.asString() == #"{"top":3,"left":4,"bottom":1,"right":2}"#)
  }

  @Test
  func `decodes a missing edge as 0`() throws {
    let runtime = try runtime
    let insets = try EdgeInsets.decode(runtime.eval("({ top: 8 })"), in: runtime)
    let uiInsets = try UIEdgeInsets.decode(runtime.eval("({ right: 8 })"), in: runtime)

    #expect(insets == EdgeInsets(top: 8, leading: 0, bottom: 0, trailing: 0))
    #expect(uiInsets == UIEdgeInsets(top: 0, left: 0, bottom: 0, right: 8))
  }

  @Test
  func `throws ConvertingException for an edge that isn't a number`() throws {
    let runtime = try runtime
    #expect(throws: Conversions.ConvertingException<EdgeInsets>.self) {
      try EdgeInsets.decode(runtime.eval("({ top: '8' })"), in: runtime)
    }
  }

  @Test
  func `throws ConvertingException for a value that isn't an object`() throws {
    let runtime = try runtime
    #expect(throws: Conversions.ConvertingException<UIEdgeInsets>.self) {
      try UIEdgeInsets.decode(runtime.eval("8"), in: runtime)
    }
  }
}
