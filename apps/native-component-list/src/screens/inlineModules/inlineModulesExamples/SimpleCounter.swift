internal import ExpoModulesCore

@SharedObject
final class SimpleCounter: SharedObject {
  @JS
  var value = 0

  @JS
  init(value: Int) {
    self.value = value
  }

  @JS
  func increment() -> Int {
    value += 1
    return value
  }
}
