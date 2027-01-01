// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesTestCore
import Foundation
import Testing
import UIKit

@testable import ExpoModulesCore

final class LazyViewBuildCounter: @unchecked Sendable {
  private let value = Mutex(0)

  var count: Int {
    return value.withLock { $0 }
  }

  func increment() {
    value.withLock { $0 += 1 }
  }
}

private func buildLazyTestView() -> ViewDefinition<UIView> {
  return View(UIView.self) {
    ViewName("LazyTestView")
    Prop("title") { (_: UIView, _: String) in }
    Events("onTap")
    AsyncFunction("focus") { (_: UIView) in }
  }
}

private func lazyTestView(_ counter: LazyViewBuildCounter) -> LazyViewDefinition {
  return LazyViewDefinition(name: "LazyTestView") {
    counter.increment()
    return buildLazyTestView()
  }
}

@Suite("LazyViewDefinition")
@JavaScriptActor
struct LazyViewDefinitionTests {
  let appContext = TestAppContext()
  let counter = LazyViewBuildCounter()

  init() {
    let counter = counter
    appContext.moduleRegistry.register(holder: mockModuleHolder(appContext) {
      Name("EagerViews")
      View(UIImageView.self) {}
      buildLazyTestView()
    })
    appContext.moduleRegistry.register(holder: mockModuleHolder(appContext) {
      Name("LazyViews")
      View(UIImageView.self) {}
      lazyTestView(counter)
    })
  }

  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  @Test
  func `isn't built when the module is created`() {
    let holder = appContext.moduleRegistry.get(moduleHolderForName: "LazyViews")
    #expect(holder?.definition.views.keys.sorted() == [DEFAULT_MODULE_VIEW, "LazyTestView", "UIImageView"])
    #expect(counter.count == 0)
  }

  @Test
  func `isn't built when the module object is created`() throws {
    let keys = try runtime.eval("Object.keys(expo.modules.LazyViews.ViewPrototypes).sort().join()").asString()
    #expect(keys == "LazyViews,LazyViews_LazyTestView,LazyViews_UIImageView")
    #expect(counter.count == 0)
  }

  @Test
  func `builds the prototype on first read`() throws {
    let type = try runtime.eval("typeof expo.modules.LazyViews.ViewPrototypes.LazyViews_LazyTestView.focus").asString()
    #expect(type == "function")
    #expect(counter.count == 1)

    let isSameObject = try runtime.eval(
      "expo.modules.LazyViews.ViewPrototypes.LazyViews_LazyTestView === expo.modules.LazyViews.ViewPrototypes.LazyViews_LazyTestView"
    ).asBool()
    #expect(isSameObject)
    #expect(counter.count == 1)
  }

  @Test
  func `has the same view config as an eager view`() throws {
    let lazyConfig = try runtime.eval("JSON.stringify(expo.getViewConfig('LazyViews', 'LazyTestView'))").asString()
    let eagerConfig = try runtime.eval("JSON.stringify(expo.getViewConfig('EagerViews', 'LazyTestView'))").asString()
    #expect(lazyConfig == eagerConfig)
    #expect(lazyConfig.contains("\"title\":true"))
    #expect(lazyConfig.contains("onTap"))
    #expect(counter.count == 1)
  }

  @Test
  func `is built once when used from many threads`() {
    let definition = lazyTestView(counter)
    DispatchQueue.concurrentPerform(iterations: 8) { _ in
      _ = definition.getSupportedPropNames()
    }
    #expect(definition.isBuilt)
    #expect(definition.getSupportedPropNames() == ["title"])
    #expect(counter.count == 1)
  }
}
