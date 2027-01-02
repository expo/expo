// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesTestCore
import Foundation
import Testing

@testable import ExpoModulesCore

@Record
private struct RawJSONRecord: Equatable {
  var name: String
  var payload: RawJSON?
}

@Union
private enum RawJSONOrString: Equatable {
  case text(String)
  case json(RawJSON)
}

@ExpoModule
private final class RawJSONTestModule: Module {
  var cachedGetterCalls = 0

  @JS(.cached)
  var cachedManifest: RawJSON? {
    cachedGetterCalls += 1
    return RawJSON(#"{"id":"abc","url":"https://expo.dev/a/b","count":3}"#)
  }

  @JS(.cached)
  var absentManifest: RawJSON? {
    return nil
  }

  @JS
  func echo(_ value: RawJSON) -> RawJSON {
    return value
  }

  @JS
  func optionalEcho(_ value: RawJSON?) -> RawJSON? {
    return value
  }

  @JS
  func asyncEcho(_ value: RawJSON) async -> RawJSON {
    return value
  }

  @JS
  func echoRecord(_ record: RawJSONRecord) -> RawJSONRecord {
    return record
  }

  @JS
  func echoUnion(_ value: RawJSONOrString) -> RawJSONOrString {
    return value
  }

  @JS
  func invalidJSON() -> RawJSON {
    return RawJSON("{not valid json")
  }
}

@Suite("RawJSON")
@JavaScriptActor
private struct RawJSONTests {
  let appContext: AppContext
  let module: RawJSONTestModule

  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  init() {
    appContext = AppContext.create()
    module = RawJSONTestModule(appContext: appContext)
    appContext.moduleRegistry.register(module: module, name: nil)
  }

  // MARK: - Swift initializers

  @Test
  func `initializes from String, Data, Encodable, and JSON object`() throws {
    let fromString = RawJSON(#"{"a":1}"#)
    let fromData = RawJSON(data: Data(#"{"a":1}"#.utf8))
    #expect(fromString == fromData)
    #expect(fromString.string == #"{"a":1}"#)
    #expect(RawJSON(data: Data([0xff, 0xfe])).string == nil)

    struct Payload: Encodable {
      let ok: Bool
      let label: String
    }
    let fromEncodable = try RawJSON(encoding: Payload(ok: true, label: "hi"))
    let decoded = try JSONSerialization.jsonObject(with: fromEncodable.data) as? [String: Any]
    #expect(decoded?["ok"] as? Bool == true)
    #expect(decoded?["label"] as? String == "hi")

    let fromObject = try RawJSON(jsonObject: ["url": "https://expo.dev/a/b", "count": 2])
    // Default `.withoutEscapingSlashes` keeps forward slashes unescaped.
    #expect(fromObject.string?.contains("https://expo.dev/a/b") == true)
  }

  @Test
  func `jsonObject initializer throws with reason instead of aborting on non-JSON values`() throws {
    let nanError = #expect(throws: RawJSONInvalidObjectException.self) {
      _ = try RawJSON(jsonObject: ["bad": Double.nan])
    }
    #expect(nanError?.reason.contains("NaN") == true)
    #expect(nanError?.localizedDescription.contains("NaN") == true)
    #expect((nanError as Error?)?.localizedDescription == nanError?.reason)

    let notSerializableError: Error = RawJSONNotSerializableException()
    #expect(notSerializableError.localizedDescription == "JavaScript value cannot be serialized to JSON")

    #expect(throws: RawJSONInvalidObjectException.self) {
      _ = try RawJSON(jsonObject: ["bad": Double.infinity])
    }
    let sampleUrl = try #require(URL(string: "https://expo.dev"))
    #expect(throws: RawJSONInvalidObjectException.self) {
      _ = try RawJSON(jsonObject: ["bad": sampleUrl])
    }
    #expect(throws: RawJSONInvalidObjectException.self) {
      _ = try RawJSON(jsonObject: ["bad": Date()])
    }
    #expect(throws: RawJSONInvalidObjectException.self) {
      _ = try RawJSON(jsonObject: "hello")
    }
  }

  // MARK: - @JS, @JS(.cached), @Record, @Union, Optional

  @Test
  func `caches RawJSON property and encodes nil optional as null`() throws {
    let runtime = try runtime
    #expect(module.cachedGetterCalls == 0)

    #expect(try runtime.eval("expo.modules.RawJSONTestModule.cachedManifest.id").asString() == "abc")
    #expect(try runtime.eval("expo.modules.RawJSONTestModule.cachedManifest.url").asString() == "https://expo.dev/a/b")
    #expect(try runtime.eval("expo.modules.RawJSONTestModule.cachedManifest.count").asInt() == 3)
    #expect(try runtime.eval("expo.modules.RawJSONTestModule.cachedManifest === expo.modules.RawJSONTestModule.cachedManifest").asBool() == true)
    #expect(module.cachedGetterCalls == 1)

    #expect(try runtime.eval("expo.modules.RawJSONTestModule.absentManifest === null").asBool() == true)
    #expect(try runtime.eval("expo.modules.RawJSONTestModule.optionalEcho({ n: 8 }).n").asInt() == 8)
    #expect(try runtime.eval("expo.modules.RawJSONTestModule.optionalEcho(null) === null").asBool() == true)
    #expect(try runtime.eval("expo.modules.RawJSONTestModule.optionalEcho(undefined) === null").asBool() == true)
  }

  @Test
  func `round-trips objects, arrays, and primitives through @JS`() throws {
    let runtime = try runtime
    let script = """
      JSON.stringify([
        expo.modules.RawJSONTestModule.echo({ a: 1, b: [true, null, '🚀'] }),
        expo.modules.RawJSONTestModule.echo([1, 2, 3]),
        expo.modules.RawJSONTestModule.echo('hello'),
        expo.modules.RawJSONTestModule.echo(42.5),
        expo.modules.RawJSONTestModule.echo(false),
        expo.modules.RawJSONTestModule.echo(null),
        expo.modules.RawJSONTestModule.echo(NaN),
        expo.modules.RawJSONTestModule.echo(Infinity)
      ])
    """
    let result = try runtime.eval(script).asString()
    #expect(result == #"[{"a":1,"b":[true,null,"🚀"]},[1,2,3],"hello",42.5,false,null,null,null]"#)
  }

  @Test
  func `works inside @Record and @Union`() throws {
    let runtime = try runtime
    let recordEval = try runtime.eval(
      "JSON.stringify(expo.modules.RawJSONTestModule.echoRecord({ name: 'test', payload: { x: 1 } }))"
    )
    #expect(try recordEval.asString() == #"{"name":"test","payload":{"x":1}}"#)

    let nullEval = try runtime.eval(
      "(() => { const r = expo.modules.RawJSONTestModule.echoRecord({ name: 'empty' }); return r.payload === null; })()"
    )
    #expect(try nullEval.asBool() == true)

    #expect(try runtime.eval("expo.modules.RawJSONTestModule.echoUnion('plain')").asString() == "plain")
    #expect(try runtime.eval("expo.modules.RawJSONTestModule.echoUnion({ k: 9 }).k").asInt() == 9)
  }

  @Test
  func `throws on unserializable JS inputs and invalid RawJSON output`() throws {
    let runtime = try runtime
    let badInputs = [
      "undefined",
      "() => {}",
      "Symbol('s')",
      "1n",
      "{ a: 1n }",
      "{ toJSON() { return undefined; } }",
      "(() => { const a = {}; a.self = a; return a; })()"
    ]
    for badExpr in badInputs {
      let evalResult = try runtime.eval(
        "(() => { try { expo.modules.RawJSONTestModule.echo(\(badExpr)); return false; } catch (e) { return true; } })()"
      )
      #expect(try evalResult.asBool() == true)
    }

    let invalidResult = try runtime.eval(
      "(() => { try { expo.modules.RawJSONTestModule.invalidJSON(); return false; } catch (e) { return e.name === 'SyntaxError'; } })()"
    )
    #expect(try invalidResult.asBool() == true)
  }

  @Test
  func `round-trips through async @JS function`() async throws {
    let asyncContext = TestAppContext()
    defer { withExtendedLifetime(asyncContext) {} }
    let asyncRuntime = try asyncContext.runtime
    asyncContext.moduleRegistry.register(module: RawJSONTestModule(appContext: asyncContext), name: nil)

    let asyncResult = try await asyncRuntime.evalAsync("expo.modules.RawJSONTestModule.asyncEcho({ asyncOk: true })").ref()
    let asyncOk = try await asyncRuntime.execute {
      try asyncResult.take().asObject().getProperty("asyncOk").asBool()
    }
    #expect(asyncOk == true)
  }
}
