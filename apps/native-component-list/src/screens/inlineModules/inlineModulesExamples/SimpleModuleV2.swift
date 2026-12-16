internal import ExpoModulesCore

@ExpoModule
final class SimpleModuleV2: Module {
  @JS
  let test = "Swift constant 4721"

  @JS
  func add(_ a: Int, _ b: Int) -> Int {
    return a + b
  }
}
