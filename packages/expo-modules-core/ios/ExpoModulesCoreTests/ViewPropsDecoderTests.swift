// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Testing

@testable import ExpoModulesCore

@ViewProps
private struct DecoderTestProps {
  var title = "Untitled"
  var radius = 4.0
  var tint: String?
  var onTap: () -> Void
}

@ViewProps(extending: DecoderTestProps.self)
private struct ExtendedDecoderTestProps {
  var subtitle = "None"
  var onOpen: () -> Void
}

@ViewProps(extending: DecoderTestProps.self)
private struct ShadowingDecoderTestProps {
  var title = "Own title"
}

@Suite
@JavaScriptActor
struct ViewPropsDecoderTests {
  let runtime = JavaScriptRuntime()
  private let decoder = ViewPropsDecoder<DecoderTestProps>(viewName: "TestView")
  private let extendedDecoder = ViewPropsDecoder<ExtendedDecoderTestProps>(viewName: "ExtendedTestView")
  private let shadowingDecoder = ViewPropsDecoder<ShadowingDecoderTestProps>(viewName: "ShadowingTestView")

  private func decode(
    _ source: String,
    previous: DecodedViewProps<DecoderTestProps>? = nil
  ) throws -> DecodedViewProps<DecoderTestProps>? {
    let props = try runtime.eval("(\(source))")
    return runtime.withUnsafePointee { runtimePointer in
      props.withUnsafePointee { propsPointer in
        decoder.decode(propsPointer: propsPointer, runtimePointer: runtimePointer, previous: previous)
      }
    }
  }

  private func decodeExtended(
    _ source: String,
    previous: DecodedViewProps<ExtendedDecoderTestProps>? = nil
  ) throws -> DecodedViewProps<ExtendedDecoderTestProps>? {
    let props = try runtime.eval("(\(source))")
    return runtime.withUnsafePointee { runtimePointer in
      props.withUnsafePointee { propsPointer in
        extendedDecoder.decode(propsPointer: propsPointer, runtimePointer: runtimePointer, previous: previous)
      }
    }
  }

  private func decodeShadowing(
    _ source: String,
    previous: DecodedViewProps<ShadowingDecoderTestProps>? = nil
  ) throws -> DecodedViewProps<ShadowingDecoderTestProps>? {
    let props = try runtime.eval("(\(source))")
    return runtime.withUnsafePointee { runtimePointer in
      props.withUnsafePointee { propsPointer in
        shadowingDecoder.decode(propsPointer: propsPointer, runtimePointer: runtimePointer, previous: previous)
      }
    }
  }

  /// Decodes two values of the given props, the way the component descriptor passes them after picking
  /// them out of the props object.
  private func decodeValues(
    _ first: (name: DecoderTestProps.PropName, source: String),
    _ second: (name: DecoderTestProps.PropName, source: String),
    previous: DecodedViewProps<DecoderTestProps>? = nil
  ) throws -> DecodedViewProps<DecoderTestProps>? {
    let firstValue = try runtime.eval("(\(first.source))")
    let secondValue = try runtime.eval("(\(second.source))")
    let indexes = [first.name, second.name].map { decoder.propNames.firstIndex(of: $0)! }

    return runtime.withUnsafePointee { runtimePointer in
      firstValue.withUnsafePointee { firstPointer in
        secondValue.withUnsafePointee { secondPointer in
          [firstPointer, secondPointer].withUnsafeBufferPointer { valuePointers in
            indexes.withUnsafeBufferPointer { indexes in
              decoder.decode(
                valuePointers: valuePointers.baseAddress!,
                indexes: indexes.baseAddress!,
                count: 2,
                runtimePointer: runtimePointer,
                previous: previous
              )
            }
          }
        }
      }
    }
  }

  @Test
  func `prop names follow the declaration order`() {
    #expect(decoder.propNameStrings == ["title", "radius", "tint"])
  }

  @Test
  func `decodes the values by the index of their prop name`() throws {
    let created = try #require(try decodeValues((.tint, "'red'"), (.title, "'Card'")))

    #expect(created.props.title == "Card")
    #expect(created.props.radius == 4)
    #expect(created.props.tint == "red")
  }

  @Test
  func `decoding values resets null props and keeps the props that don't decode`() throws {
    let created = try decode("{ title: 'Card', radius: 8, tint: 'red' }")
    let updated = try #require(try decodeValues((.tint, "null"), (.radius, "'large'"), previous: created))

    #expect(updated.props.title == "Card")
    #expect(updated.props.radius == 8)
    #expect(updated.props.tint == nil)
    #expect(updated.changedProps(since: created) == .tint)
  }

  @Test
  func `decoding values that don't decode returns the previous props`() throws {
    let created = try decode("{ title: 'Card', radius: 8 }")
    let updated = try decodeValues((.radius, "'large'"), (.radius, "'huge'"), previous: created)

    #expect(updated === created)
  }

  @Test
  func `generated init sets the defaults`() {
    let props = DecoderTestProps()

    #expect(props.title == "Untitled")
    #expect(props.radius == 4)
    #expect(props.tint == nil)
    #expect(DecoderTestProps._eventNames == ["onTap"])
    #expect(DecoderTestProps.PropName.allCases == [.title, .radius, .tint])
  }

  @Test
  func `decodes the props and skips other keys`() throws {
    let decoded = try #require(try decode("{ title: 'Card', tint: 'red', opacity: 0.5 }"))

    #expect(decoded.props.title == "Card")
    #expect(decoded.props.radius == 4)
    #expect(decoded.props.tint == "red")
    #expect(decoded.changedProps(since: nil) == DecoderTestProps.allProps)
  }

  @Test
  func `update keeps the props it doesn't have`() throws {
    let created = try decode("{ title: 'Card', radius: 8 }")
    let updated = try #require(try decode("{ title: 'New card' }", previous: created))

    #expect(updated.props.title == "New card")
    #expect(updated.props.radius == 8)
    #expect(updated.changedProps(since: created) == .title)
  }

  @Test
  func `null resets a prop to its default`() throws {
    let created = try decode("{ title: 'Card', tint: 'red' }")
    let updated = try #require(try decode("{ title: null, tint: null }", previous: created))

    #expect(updated.props.title == "Untitled")
    #expect(updated.props.tint == nil)
    #expect(updated.changedProps(since: created) == [.title, .tint])
  }

  @Test
  func `diff has the changed props and the old values`() throws {
    let created = try #require(try decode("{ title: 'Card', tint: 'red' }"))
    let updated = try #require(try decode("{ title: null, radius: 8 }", previous: created))
    let diff = DecoderTestProps.Diff(old: created, new: updated)

    #expect(diff.changed(.title))
    #expect(diff.changed(.radius))
    #expect(!diff.changed(.tint))
    #expect(diff.changedNames == [.title, .radius])
    #expect(diff.oldValue(\.title) == "Card")
    #expect(diff.newProps.title == "Untitled")
  }

  @Test
  func `update without props returns the previous props`() throws {
    let created = try decode("{ title: 'Card' }")
    let updated = try decode("{ opacity: 0.5 }", previous: created)

    #expect(updated === created)
  }

  @Test
  func `value that doesn't decode keeps the prop`() throws {
    let created = try decode("{ title: 'Card', radius: 8 }")
    let updated = try #require(try decode("{ title: 'New card', radius: 'large' }", previous: created))

    #expect(updated.props.title == "New card")
    #expect(updated.props.radius == 8)
    #expect(updated.changedProps(since: created) == .title)
  }

  @Test
  func `changed props add up over decodes that weren't mounted`() throws {
    let mounted = try decode("{ title: 'Card' }")
    let skipped = try decode("{ title: 'New card' }", previous: mounted)
    let latest = try #require(try decode("{ radius: 8 }", previous: skipped))

    #expect(latest.changedProps(since: mounted) == [.title, .radius])
    #expect(latest.changedProps(since: skipped) == .radius)
    #expect(latest.changedProps(since: latest).isEmpty)
  }

  @Test
  func `props decoded from the same previous props as the mounted ones have the changes of both decodes`() throws {
    let created = try decode("{ title: 'Card' }")
    let mounted = try #require(try decode("{ title: 'New card' }", previous: created))
    let sibling = try #require(try decode("{ radius: 8 }", previous: created))

    #expect(sibling.changedProps(since: mounted) == [.title, .radius])
  }

  @Test
  func `props decoded on top of a sibling of the mounted props have the changes of both branches`() throws {
    // Reanimated's commit hook decodes on top of each React decode, and React decodes from its own copy.
    let reactCreated = try decode("{ title: 'Card' }")
    let mounted = try #require(try decode("{ radius: 8 }", previous: reactCreated))
    let reactUpdated = try #require(try decode("{ tint: 'red' }", previous: reactCreated))
    let latest = try #require(try decode("{ radius: 9 }", previous: reactUpdated))

    #expect(latest.changedProps(since: mounted) == [.radius, .tint])
  }

  @Test
  func `props with no decode in common count as all changed`() throws {
    let other = try decode("{ title: 'Other' }")
    let decoded = try #require(try decode("{ title: 'Card' }"))

    #expect(decoded.changedProps(since: other) == DecoderTestProps.allProps)
  }

  @Test
  func `props from an unknown runtime are not decoded`() throws {
    let created = try decode("{ title: 'Card' }")
    let props = try runtime.eval("({ title: 'New card' })")
    var unknownRuntime = 0

    let updated = withUnsafePointer(to: &unknownRuntime) { runtimePointer in
      props.withUnsafePointee { propsPointer in
        decoder.decode(propsPointer: propsPointer, runtimePointer: UnsafeRawPointer(runtimePointer), previous: created)
      }
    }
    #expect(updated === created)
  }

  // MARK: - Extended props

  @Test
  func `extended props have their own props and events, then the ones of the base`() {
    #expect(extendedDecoder.propNameStrings == ["subtitle", "title", "radius", "tint"])
    #expect(ExtendedDecoderTestProps._eventNames == ["onOpen", "onTap"])
    #expect(ExtendedDecoderTestProps.allProps == [.subtitle, .base(DecoderTestProps.allProps)])
  }

  @Test
  func `extended props decode the props of the base`() throws {
    let decoded = try #require(try decodeExtended("{ subtitle: 'Details', title: 'Card', opacity: 0.5 }"))

    #expect(decoded.props.subtitle == "Details")
    #expect(decoded.props.base.title == "Card")
    #expect(decoded.props.base.radius == 4)
    #expect(decoded.changedProps(since: nil) == ExtendedDecoderTestProps.allProps)
  }

  @Test
  func `null resets a prop of the base, and the diff names the changed base props`() throws {
    let created = try #require(try decodeExtended("{ subtitle: 'Details', title: 'Card', tint: 'red' }"))
    let updated = try #require(try decodeExtended("{ title: null, radius: 8 }", previous: created))
    let diff = ExtendedDecoderTestProps.Diff(old: created, new: updated)

    #expect(updated.props.subtitle == "Details")
    #expect(updated.props.base.title == "Untitled")
    #expect(updated.props.base.radius == 8)
    #expect(updated.props.base.tint == "red")
    #expect(diff.changed(.base(.title)))
    #expect(!diff.changed(.subtitle))
    #expect(!diff.changed(.base(.tint)))
    #expect(diff.changedNames == [.base(.title), .base(.radius)])
    #expect(diff.oldValue(\.base.title) == "Card")
  }

  @Test
  func `extended props with an own prop that hides a base prop track the base props above it`() throws {
    let created = try #require(try decodeShadowing("{ title: 'Card' }"))
    let updated = try #require(try decodeShadowing("{ tint: 'red' }", previous: created))

    #expect(created.props.title == "Card")
    #expect(created.props.base.title == "Untitled")
    #expect(updated.props.base.tint == "red")
    #expect(updated.changedProps(since: created) == .base(.tint))
  }

  @Test
  func `extended props with an own prop that hides a base prop and no decode in common count as all changed`() throws {
    let other = try #require(try decodeShadowing("{ title: 'Other' }"))
    let decoded = try #require(try decodeShadowing("{ title: 'Card' }"))

    #expect(decoded.changedProps(since: other) == ShadowingDecoderTestProps.allProps)
  }
}
