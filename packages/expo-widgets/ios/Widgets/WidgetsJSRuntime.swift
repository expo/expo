import ExpoModulesJSI
import Foundation

struct WidgetJavaScriptError: Error {
  let message: String
}

typealias WidgetJavaScriptResult<Value> = Result<Value, WidgetJavaScriptError>

private final class WidgetsJSRuntime {
  static let shared = WidgetsJSRuntime()

  private let lock = NSRecursiveLock()
  private var runtime: JavaScriptRuntime?
  private var layoutCache: [String: JavaScriptRef<JavaScriptValue>] = [:]

  private init() {}

  func render(layout: String, props: [String: Any]?, environment: [String: Any]) -> WidgetJavaScriptResult<[String: Any]> {
    call(layout: layout, functionName: "__expoWidgetRender", props: props, environment: environment)
      .flatMap { result in
        guard let renderedNode = result as? [String: Any] else {
          return .failure(WidgetJavaScriptError(message: "Expo widget render did not produce any results."))
        }
        return .success(renderedNode)
      }
  }

  func handlePress(layout: String, props: [String: Any], environment: [String: Any]) -> WidgetJavaScriptResult<[String: Any]?> {
    call(layout: layout, functionName: "__expoWidgetHandlePress", props: props, environment: environment)
      .map { $0 as? [String: Any] }
  }

  private func call(
    layout: String,
    functionName: String,
    props: [String: Any]?,
    environment: [String: Any]
  ) -> WidgetJavaScriptResult<Any> {
    lock.lock()
    defer { lock.unlock() }

    do {
      // The standalone runtime has no thread of its own. The lock gives this call exclusive access,
      // which is what the actor isolation needs.
      let result = try JavaScriptActor.assumeIsolated {
        return try isolatedCall(layout: layout, functionName: functionName, props: props, environment: environment)
      }
      return .success(result)
    } catch let error as WidgetJavaScriptError {
      return .failure(error)
    } catch let error as ScriptEvaluationError {
      return .failure(WidgetJavaScriptError(message: error.message))
    } catch {
      return .failure(WidgetJavaScriptError(message: String(describing: error)))
    }
  }

  @JavaScriptActor
  private func isolatedCall(
    layout: String,
    functionName: String,
    props: [String: Any]?,
    environment: [String: Any]
  ) throws -> Any {
    let runtime = try getRuntime()
    let global = runtime.global()
    let layoutValue = try getLayoutValue(layout, in: runtime)
    layoutValue.withUnwrappedValue { value in
      global.setProperty("__expoWidgetLayout", value: value)
    }

    // The widget extension has a small memory limit, and the heap grows from call to call
    // without a collection.
    defer {
      runtime.collectGarbage(cause: "expo-widgets")
    }
    guard global.getProperty(functionName).isFunction() else {
      throw WidgetJavaScriptError(message: "Expo widget runtime function \(functionName) is unavailable.")
    }
    let function = try global.getPropertyAsFunction(functionName)

    let arguments = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 2)
    if let props {
      arguments.emplace(try JavaScriptValue.encodeAnyDictionary(props, in: runtime), at: 0)
    }
    arguments.emplace(try JavaScriptValue.encodeAnyDictionary(environment, in: runtime), at: 1)

    let result = try function.call(arguments: arguments)
    // The standalone runtime has no event loop, so nothing else runs the promise reactions
    // that the call queued.
    try? runtime.drainMicrotasks()

    // The tree holds the event handlers of the buttons. JSON leaves a function out, and
    // `JavaScriptValue.decodeAny` does not accept one.
    let json = try result.jsonStringify(replacer: global.getProperty("__expoWidgetJSONReplacer")) ?? "null"
    let tree = try JSONSerialization.jsonObject(with: Data(json.utf8), options: [.fragmentsAllowed])
    return json.contains("e+308") ? restoringInfinity(in: tree) : tree
  }

  @JavaScriptActor
  private func getRuntime() throws -> JavaScriptRuntime {
    if let runtime {
      return runtime
    }

    guard let bundleURL = Bundle.main.url(forResource: "ExpoWidgets", withExtension: "bundle"),
          let bundle = Bundle(url: bundleURL),
          let bytecodeURL = bundle.url(forResource: "ExpoWidgets", withExtension: "hbc") else {
      throw WidgetJavaScriptError(
        message: "The widget runtime could not start because the widget extension has no ExpoWidgets.hbc file. "
          + "The build did not add the Hermes bytecode of the widget runtime. "
          + "Build the app again, and look for an expo-widgets error in the build log."
      )
    }

    let runtime = JavaScriptRuntime()
    do {
      try runtime.eval(label: "ExpoWidgets.bundle", contentsOf: bytecodeURL)
    } catch let error as ScriptEvaluationError {
      throw WidgetJavaScriptError(
        message: "The widget runtime could not start because Hermes could not evaluate ExpoWidgets.hbc: \(error.message). "
          + "The bytecode can be from another Hermes version than the app uses. Make a clean build of the app."
      )
    }
    try? runtime.drainMicrotasks()
    // JSON writes `Infinity` as `null`, but a layout needs it, for example in
    // `frame({ maxWidth: Infinity })`. `restoringInfinity(in:)` reads `Number.MAX_VALUE` back.
    try runtime.eval(
      label: "expo-widget-json-replacer.js",
      "globalThis.__expoWidgetJSONReplacer = function (key, value) {"
        + " return value === Infinity ? Number.MAX_VALUE : value === -Infinity ? -Number.MAX_VALUE : value;"
        + " };"
    )

    self.runtime = runtime
    return runtime
  }

  @JavaScriptActor
  private func getLayoutValue(_ layout: String, in runtime: JavaScriptRuntime) throws -> JavaScriptRef<JavaScriptValue> {
    if let layoutValue = layoutCache[layout] {
      return layoutValue
    }

    let layoutValue = try runtime.eval(label: "expo-widget-layout.js", "(\(layout))")
    guard !layoutValue.isUndefined() else {
      throw WidgetJavaScriptError(message: "Could not evaluate layout.")
    }

    let layoutRef = JavaScriptRef(layoutValue)
    layoutCache[layout] = layoutRef
    return layoutRef
  }
}

private func restoringInfinity(in value: Any) -> Any {
  switch value {
  case let dictionary as [String: Any]:
    return dictionary.mapValues { restoringInfinity(in: $0) }
  case let array as [Any]:
    return array.map { restoringInfinity(in: $0) }
  case let number as Double where abs(number) == .greatestFiniteMagnitude:
    // A `Double` in `Any` does not cast to `CGFloat`. An `NSNumber` does, as the other numbers do.
    // swiftlint:disable:next legacy_objc_type
    return NSNumber(value: number > 0 ? Double.infinity : -Double.infinity)
  default:
    return value
  }
}

func evaluateWidgetLayout(
  layout: String,
  props: [String: Any]?,
  environment: [String: Any]
) -> WidgetJavaScriptResult<[String: Any]> {
  WidgetsJSRuntime.shared.render(layout: layout, props: props, environment: environment)
}

func evaluateWidgetButtonPress(
  layout: String,
  props: [String: Any],
  environment: [String: Any]
) -> WidgetJavaScriptResult<[String: Any]?> {
  WidgetsJSRuntime.shared.handlePress(layout: layout, props: props, environment: environment)
}
