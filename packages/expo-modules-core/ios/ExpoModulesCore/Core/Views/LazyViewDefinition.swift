// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI

/**
 A view definition that is built when it's first used, for example when React creates the view or asks for its config.
 Only its name is known before. Fabric registers views by name, so a module with many views doesn't build all of them
 when it's created.
 */
public final class LazyViewDefinition: AnyViewDefinition, AnyDefinition, @unchecked Sendable {
  public var _definitionClassification: DefinitionClassification {
    return DefinitionClassification(kind: .view(self))
  }

  public let name: String

  /// Builds the definition. It's called once, under the lock of `state`.
  private let build: () -> AnyViewDefinition

  private let state = Mutex<AnyViewDefinition?>(nil)

  /**
   Creates a definition of the view with the given name. `build` is called once, on first use, from any thread,
   and must return a definition with the same name.
   */
  public init(name: String, build: @escaping () -> AnyViewDefinition) {
    self.name = name
    self.build = build
  }

  /**
   The built definition. Accessing it builds the definition if it's not built yet.
   */
  public var definition: AnyViewDefinition {
    return state.withLock { definition in
      if let definition {
        return definition
      }
      let builtDefinition = build()
      assert(builtDefinition.name == name, "The lazy definition of the view '\(name)' built the view '\(builtDefinition.name)'")
      definition = builtDefinition
      return builtDefinition
    }
  }

  /**
   Whether the definition was built.
   */
  public var isBuilt: Bool {
    return state.withLock { $0 != nil }
  }

  // MARK: - AnyViewDefinition

  public var props: [AnyViewProp] {
    return definition.props
  }

  public var eventNames: [String] {
    return definition.eventNames
  }

  public func createView(appContext: AppContext) -> AppleView? {
    return definition.createView(appContext: appContext)
  }

  public func propsDict() -> [String: AnyViewProp] {
    return definition.propsDict()
  }

  public func getSupportedPropNames() -> [String] {
    return definition.getSupportedPropNames()
  }

  public func getSupportedEventNames() -> [String] {
    return definition.getSupportedEventNames()
  }

  @MainActor
  public func callLifecycleMethods(withType type: ViewLifecycleMethodType, forView view: AppleView) {
    definition.callLifecycleMethods(withType: type, forView: view)
  }

  @JavaScriptActor
  public func createReactComponentPrototype(appContext: AppContext) throws -> JavaScriptObject {
    return try definition.createReactComponentPrototype(appContext: appContext)
  }
}
