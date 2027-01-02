import Testing
import Foundation

@testable import EXDevMenu

@Suite("SourceMapService")
struct SourceMapServiceTests {
  private static func encodedSourceMapJSON(sources: [String]) throws -> Data {
    let sourceMap = SourceMap(
      version: 3,
      sources: sources,
      sourcesContent: sources.map { "// \($0)" },
      mappings: "",
      names: []
    )
    return try JSONEncoder().encode(sourceMap)
  }

  @Test
  func `sourceMapURL rewrites bundle extension in path without altering query parameters`() {
    let url = URL(string: "http://localhost:8081/index.bundle?entry=app.bundle&platform=ios")!
    let result = SourceMapService.sourceMapURL(for: url)

    #expect(result?.absoluteString == "http://localhost:8081/index.map?entry=app.bundle&platform=ios")
  }

  @Test
  func `sourceMapURL appends map extension when path has no bundle extension`() {
    let url = URL(string: "http://localhost:8081/index?platform=ios")!
    let result = SourceMapService.sourceMapURL(for: url)

    #expect(result?.absoluteString == "http://localhost:8081/index.map?platform=ios")
  }

  @Test
  func `extractInlineSourceMap prefers trailing directive across different patterns`() throws {
    let realJSON = try Self.encodedSourceMapJSON(sources: ["src/Real.tsx"])
    let base64 = realJSON.base64EncodedString()
    let bundle = """
    const decoy = "//# sourceMappingURL=data:application/json;charset=utf-8;base64,not-valid-base64";
    console.log(decoy);
    //# sourceMappingURL=data:application/json;base64,\(base64)
    """

    let parsed = try SourceMapService.extractInlineSourceMap(from: bundle)

    #expect(parsed.sources == ["src/Real.tsx"])
  }

  @Test
  func `SourceMap decodes indexed sections format, skips url-only sections, and keeps content indices aligned`() throws {
    let json = """
    {
      "version": 3,
      "sections": [
        {
          "offset": { "line": 0, "column": 0 },
          "map": {
            "version": 3,
            "sources": ["src/App.tsx"],
            "sourcesContent": ["export default function App() {}", "extra-entry"],
            "names": [],
            "mappings": ""
          }
        },
        {
          "offset": { "line": 5, "column": 0 },
          "url": "https://example.com/external.map"
        },
        {
          "offset": { "line": 10, "column": 0 },
          "map": {
            "version": 3,
            "sources": ["src/Utils.ts"],
            "sourcesContent": ["export const x = 1;"],
            "names": [],
            "mappings": ""
          }
        }
      ]
    }
    """

    let parsed = try JSONDecoder().decode(SourceMap.self, from: Data(json.utf8))

    #expect(parsed.version == 3)
    #expect(parsed.sources == ["src/App.tsx", "src/Utils.ts"])
    #expect(parsed.sourcesContent == ["export default function App() {}", "export const x = 1;"])
  }

  @Test
  func `fetchSourceMap surfaces HTTP error when no local bundle fallback exists`() async {
    let bundleURL = URL(string: "http://localhost:8081/index.bundle?platform=ios")!
    let service = SourceMapService(
      bundleURLProvider: { bundleURL },
      localBundleURLProvider: { nil },
      dataFetcher: { url in
        let response = HTTPURLResponse(url: url, statusCode: 500, httpVersion: nil, headerFields: nil)!
        return (Data(), response)
      }
    )

    do {
      _ = try await service.fetchSourceMap()
      Issue.record("Expected SourceMapError.httpError(500)")
    } catch let error as SourceMapError {
      if case .httpError(let code) = error {
        #expect(code == 500)
      } else {
        Issue.record("Unexpected SourceMapError: \(error)")
      }
    } catch {
      Issue.record("Unexpected error: \(error)")
    }
  }

  @Test
  @MainActor
  func `fetchSourceMap reads local bundle off the main thread`() async throws {
    let json = try Self.encodedSourceMapJSON(sources: ["src/Local.tsx"])
    let bundleContent = "console.log('hi');\n//# sourceMappingURL=data:application/json;base64,\(json.base64EncodedString())\n"
    let tempURL = FileManager.default.temporaryDirectory
      .appendingPathComponent("source-map-test-\(UUID().uuidString).bundle")
    try bundleContent.write(to: tempURL, atomically: true, encoding: .utf8)
    defer { try? FileManager.default.removeItem(at: tempURL) }

    nonisolated(unsafe) var providerRanOffMainThread = false
    let service = SourceMapService(
      bundleURLProvider: {
        providerRanOffMainThread = !Thread.isMainThread
        return tempURL
      },
      localBundleURLProvider: { nil }
    )

    let parsed = try await service.fetchSourceMap()

    #expect(providerRanOffMainThread == true)
    #expect(parsed.sources == ["src/Local.tsx"])
  }

  @Test
  func `buildFileTree groups node_modules under parent modules folder and skips app ctx`() async {
    let service = SourceMapService()
    let sourceMap = SourceMap(
      version: 3,
      sources: [
        "/project/src/App.tsx",
        "/project/src/utils/math.ts",
        "/project/node_modules/react/index.js",
        "/project/node_modules/expo/index.js",
        "/project/app?ctx=abc123"
      ],
      sourcesContent: ["app", "math", "react", "expo", "ctx"],
      mappings: "",
      names: []
    )

    let tree = await service.buildFileTree(from: sourceMap)
    let names = tree.map(\.name)

    #expect(names.contains(".."))
    #expect(names.contains("src"))
    #expect(!names.contains { $0.hasPrefix("app?ctx=") })

    let modulesContainer = tree.first { $0.name == ".." }
    #expect(modulesContainer?.children.first?.name == "modules")
  }

  @Test
  @MainActor
  func `viewModel retries after error and reaches loaded state`() async throws {
    let json = try Self.encodedSourceMapJSON(sources: ["src/App.tsx"])
    let bundleURL = URL(string: "http://localhost:8081/index.bundle")!
    let attempts = LockBox(0)

    let service = SourceMapService(
      bundleURLProvider: { bundleURL },
      localBundleURLProvider: { nil },
      dataFetcher: { url in
        let attempt = attempts.increment()
        if attempt == 1 {
          let response = HTTPURLResponse(url: url, statusCode: 503, httpVersion: nil, headerFields: nil)!
          return (Data(), response)
        }
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!
        return (json, response)
      }
    )

    let viewModel = SourceMapExplorerViewModel(service: service)

    await viewModel.loadSourceMap()
    if case .error = viewModel.loadingState {
      // expected first failure
    } else {
      Issue.record("Expected error state after first attempt")
    }

    await viewModel.loadSourceMap()
    if case .loaded(let map) = viewModel.loadingState {
      #expect(map.sources == ["src/App.tsx"])
    } else {
      Issue.record("Expected loaded state after retry")
    }
  }
}

private final class LockBox: @unchecked Sendable {
  private let lock = NSLock()
  private var value: Int

  init(_ value: Int) {
    self.value = value
  }

  func increment() -> Int {
    lock.lock()
    defer { lock.unlock() }
    value += 1
    return value
  }
}
