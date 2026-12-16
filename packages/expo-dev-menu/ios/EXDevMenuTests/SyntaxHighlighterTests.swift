import Testing
import SwiftUI

@testable import EXDevMenu

@Suite("SyntaxHighlighter")
struct SyntaxHighlighterTests {
  @Test
  func `tokenize treats unterminated block comment as comment`() {
    let tokens = SyntaxHighlighter.tokenize("/* unterminated comment")

    #expect(tokens.count == 1)
    #expect(tokens.first?.type == .comment)
    #expect(tokens.first?.text == "/* unterminated comment")
  }

  @Test
  func `tokenize does not treat slash-star-slash as closed block comment`() {
    let tokens = SyntaxHighlighter.tokenize("/*/ still comment")

    #expect(tokens.count == 1)
    #expect(tokens.first?.type == .comment)
    #expect(tokens.first?.text == "/*/ still comment")
  }

  @Test
  func `tokenize batches contiguous whitespace into a single plain token`() {
    let tokens = SyntaxHighlighter.tokenize("    const x = 1")

    #expect(tokens.first?.type == .plain)
    #expect(tokens.first?.text == "    ")
  }

  @Test
  func `highlightLines preserves multi-line block comments across lines`() async {
    let lines = [
      "/* start comment",
      "const insideComment = 1;",
      "end */ const outside = 2;"
    ]
    let theme = SyntaxHighlighter.Theme.light

    let highlighted = await SyntaxHighlighter.highlightLines(lines, theme: theme)

    #expect(highlighted.count == 3)

    let middleRuns = Array(highlighted[1].runs)
    #expect(middleRuns.count == 1)
    #expect(middleRuns.first?.foregroundColor == theme.comment)

    let closingRuns = Array(highlighted[2].runs)
    #expect(closingRuns.first?.foregroundColor == theme.comment)
    #expect(closingRuns.contains { $0.foregroundColor == theme.keyword })
  }

  @Test
  func `highlightLines propagates structured task cancellation`() async {
    let lines = Array(repeating: "const value = 'hello world'; // comment", count: 20_000)
    let task = Task {
      await SyntaxHighlighter.highlightLines(lines, theme: .light)
    }
    task.cancel()
    let result = await task.value

    #expect(result.isEmpty)
  }
}
