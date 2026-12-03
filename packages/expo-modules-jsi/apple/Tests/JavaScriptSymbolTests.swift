import ExpoModulesJSI
import Testing

@Suite
@JavaScriptActor
struct JavaScriptSymbolTests {
  let runtime = JavaScriptRuntime()

  // MARK: - Creation

  @Test
  func `create with a description`() throws {
    let symbol = try JavaScriptSymbol(runtime, description: "tag")
    #expect(symbol.toString() == "Symbol(tag)")
  }

  @Test
  func `create without a description`() throws {
    let symbol = try JavaScriptSymbol(runtime)
    #expect(symbol.toString() == "Symbol()")
  }

  @Test
  func `created symbols are unique`() throws {
    let first = try JavaScriptSymbol(runtime, description: "tag")
    let second = try JavaScriptSymbol(runtime, description: "tag")
    #expect((first == second) == false)
  }

  @Test
  func `for returns the registered symbol`() throws {
    let symbol = try JavaScriptSymbol.for(runtime, "expo.tag")
    let registered = try runtime.eval("Symbol.for('expo.tag')").asSymbol()
    #expect((symbol == registered) == true)
  }

  // MARK: - Well-known symbols

  @Test(arguments: [
    (JavaScriptSymbol.WellKnown.asyncIterator, "asyncIterator"),
    (.hasInstance, "hasInstance"),
    (.isConcatSpreadable, "isConcatSpreadable"),
    (.iterator, "iterator"),
    (.match, "match"),
    (.matchAll, "matchAll"),
    (.replace, "replace"),
    (.search, "search"),
    (.split, "split"),
    (.toPrimitive, "toPrimitive"),
    (.toStringTag, "toStringTag"),
  ])
  func `wellKnown returns the global symbol`(wellKnown: JavaScriptSymbol.WellKnown, name: String) throws {
    let symbol = try JavaScriptSymbol.wellKnown(runtime, wellKnown)
    let global = try runtime.eval("Symbol.\(name)").asSymbol()
    #expect((symbol == global) == true)
  }

  @Test
  func `wellKnown returns the same symbol on each call`() throws {
    let first = try JavaScriptSymbol.wellKnown(runtime, .toStringTag)
    let second = try JavaScriptSymbol.wellKnown(runtime, .toStringTag)
    #expect((first == second) == true)
  }

  // MARK: - Shared symbols

  @Test
  func `init returns the shared symbol`() throws {
    let wellKnown = try JavaScriptSymbol(runtime, .wellKnown(.iterator))
    let iterator = try runtime.eval("Symbol.iterator").asSymbol()
    #expect((wellKnown == iterator) == true)

    let registered = try JavaScriptSymbol(runtime, .for("expo.tag"))
    let tag = try runtime.eval("Symbol.for('expo.tag')").asSymbol()
    #expect((registered == tag) == true)
  }

  @Test
  func `a string literal is the key of a registered symbol`() {
    let symbol: JavaScriptSymbol.Shared = "expo.tag"
    #expect(symbol == .for("expo.tag"))
  }

  // MARK: - Values

  @Test
  func `getSymbol reads a symbol value`() throws {
    let value = try runtime.eval("Symbol('tag')")
    #expect(value.isSymbol() == true)
    #expect(value.getSymbol().toString() == "Symbol(tag)")
  }

  @Test
  func `asSymbol throws for a value that is not a symbol`() throws {
    let value = try runtime.eval("'Symbol(tag)'")
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try value.asSymbol()
    }
  }

  @Test
  func `asValue round-trips the symbol`() throws {
    let symbol = try JavaScriptSymbol(runtime, description: "tag")
    let value = symbol.asValue()
    #expect(value.kind == .symbol)
    #expect((value.getSymbol() == symbol) == true)
  }

  @Test
  func `getSymbol of a borrowed value reads the symbol`() throws {
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 1)
    buffer.emplace(try runtime.eval("Symbol.iterator"), at: 0)
    let symbol = buffer.borrowedValue(at: 0).getSymbol(in: runtime)
    #expect((symbol == (try JavaScriptSymbol.wellKnown(runtime, .iterator))) == true)
  }

  // MARK: - Property keys

  @Test
  func `symbol property key sets and gets a property`() throws {
    let object = runtime.createObject()
    let key = JavaScriptPropNameID(runtime, symbol: try JavaScriptSymbol.wellKnown(runtime, .toStringTag))
    object.setProperty(key, value: JavaScriptValue(runtime, "Tagged"))

    #expect(object.getProperty(key).getString() == "Tagged")

    let toString = try runtime.eval("(function () { return Object.prototype.toString.call(this) })").asFunction()
    #expect(try toString.call(this: object).asString() == "[object Tagged]")
  }

  @Test
  func `symbols with the same description are different property keys`() throws {
    let object = runtime.createObject()
    let first = JavaScriptPropNameID(runtime, symbol: try JavaScriptSymbol(runtime, description: "key"))
    let second = JavaScriptPropNameID(runtime, symbol: try JavaScriptSymbol(runtime, description: "key"))
    object.setProperty(first, value: JavaScriptValue(runtime, "first"))
    object.setProperty(second, value: JavaScriptValue(runtime, "second"))

    #expect(object.getProperty(first).getString() == "first")
    #expect(object.getProperty(second).getString() == "second")
    #expect(object.getProperty("key").isUndefined() == true)
  }

  // MARK: - JavaScriptCodable

  @Test
  func `decodes and encodes as JavaScriptCodable`() throws {
    try runtime.eval("globalThis.symbol = Symbol('key')")
    let value = try runtime.eval("globalThis.symbol")
    let symbol = try JavaScriptSymbol.decode(value, in: runtime)
    #expect(symbol.toString() == "Symbol(key)")
    let encoded = try JavaScriptSymbol.encode(symbol, in: runtime)
    let isSame = try runtime.eval("(value) => value === globalThis.symbol").getFunction()
    let arguments = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 1)
    arguments.emplace(encoded, at: 0)
    let matches = try isSame.call(arguments: arguments).getBool()
    #expect(matches == true)
  }

  @Test
  func `decodes from a borrowed value`() throws {
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 2)
    buffer.emplace(try runtime.eval("Symbol('key')"), at: 0)
    try buffer.emplace("key", at: 1, in: runtime)
    let symbol = try JavaScriptSymbol.decode(buffer.borrowedValue(at: 0), in: runtime)
    #expect(symbol.toString() == "Symbol(key)")
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try JavaScriptSymbol.decode(buffer.borrowedValue(at: 1), in: runtime)
    }
  }

  @Test
  func `decoding rejects a value that is not a symbol`() throws {
    for source in ["'key'", "42", "({})"] {
      let value = try runtime.eval(source)
      #expect(throws: JavaScriptValue.TypeError.self) {
        _ = try JavaScriptSymbol.decode(value, in: runtime)
      }
    }
  }

  @Test
  func `decodable kinds are symbols`() {
    #expect(JavaScriptSymbol.decodableKinds == .symbol)
  }
}
