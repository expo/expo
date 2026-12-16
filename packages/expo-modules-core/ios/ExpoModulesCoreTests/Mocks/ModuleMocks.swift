@testable import ExpoModulesCore

class UnnamedModule: Module {
  func definition() -> ModuleDefinition {}
}

class NamedModule: Module {
  static let namedModuleName = "MyModule"

  func definition() -> ModuleDefinition {
    Name(Self.namedModuleName)
  }
}

class CustomModule: Module {
  let body: MockedDefinitionFunc

  /// A class property, so that `WorkletCustomModule` can override it.
  class var _isAvailableInWorklets: Bool {
    return false
  }

  func definition() -> ModuleDefinition {
    return body(self)
  }

  init(appContext: AppContext, _ body: @escaping MockedDefinitionFunc) {
    self.body = body
    super.init(appContext: appContext)
  }

  required init(appContext: AppContext) {
    fatalError("`init(appContext:)` is unavailable in mocked module class.")
  }
}

/// A mocked module that core builds in worklet runtimes too, like a module with `@ExpoModule(.availableInWorklets)`.
final class WorkletCustomModule: CustomModule {
  override class var _isAvailableInWorklets: Bool {
    return true
  }
}

typealias MockedDefinitionFunc = (CustomModule) -> ModuleDefinition

func mockWorkletModuleHolder(
  _ appContext: AppContext,
  @ModuleDefinitionBuilder _ definitionBody: @escaping () -> ModuleDefinition
) -> ModuleHolder {
  let module = WorkletCustomModule(appContext: appContext, { _ in definitionBody() })
  return ModuleHolder(appContext: appContext, module: module, name: nil)
}

func mockModuleHolder(_ appContext: AppContext, @ModuleDefinitionBuilder _ definitionBody: @escaping () -> ModuleDefinition) -> ModuleHolder {
  return ModuleHolder(appContext: appContext, module: CustomModule(appContext: appContext, { _ in definitionBody() }), name: nil)
}

func mockModuleHolder(_ appContext: AppContext, @ModuleDefinitionBuilder _ definitionBody: @escaping (CustomModule) -> ModuleDefinition) -> ModuleHolder {
  return ModuleHolder(appContext: appContext, module: CustomModule(appContext: appContext, { module in definitionBody(module) }), name: nil)
}
