// Copyright 2015-present 650 Industries. All rights reserved.

import SwiftUI

struct SyntaxHighlighter {
  struct Theme: Sendable {
    let keyword: Color
    let string: Color
    let number: Color
    let comment: Color
    let punctuation: Color
    let plain: Color
    let background: Color
    let lineNumber: Color

    static var light: Theme {
      Theme(
        keyword: Color(red: 0.67, green: 0.05, blue: 0.57),
        string: Color(red: 0.77, green: 0.10, blue: 0.09),
        number: Color(red: 0.11, green: 0.44, blue: 0.69),
        comment: Color(red: 0.42, green: 0.47, blue: 0.44),
        punctuation: Color(red: 0.31, green: 0.31, blue: 0.31),
        plain: Color(red: 0.15, green: 0.15, blue: 0.15),
        background: Color(red: 0.98, green: 0.98, blue: 0.98),
        lineNumber: Color(red: 0.6, green: 0.6, blue: 0.6)
      )
    }

    static var dark: Theme {
      Theme(
        keyword: Color(red: 0.78, green: 0.56, blue: 0.90),
        string: Color(red: 0.80, green: 0.58, blue: 0.46),
        number: Color(red: 0.71, green: 0.84, blue: 0.65),
        comment: Color(red: 0.50, green: 0.55, blue: 0.52),
        punctuation: Color(red: 0.80, green: 0.80, blue: 0.80),
        plain: Color(red: 0.92, green: 0.92, blue: 0.92),
        background: Color(red: 0.11, green: 0.12, blue: 0.13),
        lineNumber: Color(red: 0.45, green: 0.45, blue: 0.45)
      )
    }
  }

  private static let keywords = Set([
    "async", "await", "break", "case", "catch", "class", "const", "continue",
    "debugger", "default", "delete", "do", "else", "enum", "export", "extends",
    "false", "finally", "for", "from", "function", "if", "implements", "import",
    "in", "instanceof", "interface", "let", "new", "null", "of", "package",
    "private", "protected", "public", "return", "static", "super", "switch",
    "this", "throw", "true", "try", "type", "typeof", "undefined", "var",
    "void", "while", "with", "yield"
  ])

  private static let punctuationChars: Set<Character> = Set("{}[]();:,.<>+-*/%=!&|?@#~^")

  enum TokenType: Equatable, Sendable {
    case keyword, string, number, comment, punctuation, plain

    func color(in theme: Theme) -> Color {
      switch self {
      case .keyword: return theme.keyword
      case .string: return theme.string
      case .number: return theme.number
      case .comment: return theme.comment
      case .punctuation: return theme.punctuation
      case .plain: return theme.plain
      }
    }
  }

  struct Token: Equatable, Sendable {
    let text: String
    let type: TokenType
  }

  static func tokenize(_ code: String) -> [Token] {
    var inBlockComment = false
    return tokenize(code, inBlockComment: &inBlockComment)
  }

  private static func tokenize(_ code: String, inBlockComment: inout Bool) -> [Token] {
    var tokens: [Token] = []
    var index = code.startIndex

    if inBlockComment && index < code.endIndex {
      let remaining = code[index...]
      if let endRange = remaining.range(of: "*/") {
        let end = endRange.upperBound
        tokens.append(Token(text: String(remaining[..<end]), type: .comment))
        index = end
        inBlockComment = false
      } else {
        tokens.append(Token(text: String(remaining), type: .comment))
        return tokens
      }
    }

    while index < code.endIndex {
      let remaining = code[index...]

      if remaining.hasPrefix("//") {
        let end = remaining.firstIndex(of: "\n") ?? remaining.endIndex
        tokens.append(Token(text: String(remaining[..<end]), type: .comment))
        index = end
        continue
      }

      if remaining.hasPrefix("/*") {
        let searchStart = remaining.index(index, offsetBy: 2)
        if let endRange = remaining[searchStart...].range(of: "*/") {
          let end = endRange.upperBound
          tokens.append(Token(text: String(remaining[..<end]), type: .comment))
          index = end
        } else {
          tokens.append(Token(text: String(remaining), type: .comment))
          inBlockComment = true
          index = remaining.endIndex
        }
        continue
      }

      guard let char = remaining.first else {
        break
      }

      if char == "\"" || char == "'" || char == "`" {
        var end = remaining.index(after: index)
        var escaped = false
        while end < remaining.endIndex {
          let c = remaining[end]
          if escaped {
            escaped = false
          } else if c == "\\" {
            escaped = true
          } else if c == char {
            end = remaining.index(after: end)
            break
          } else if char != "`" && c == "\n" {
            break
          }
          end = remaining.index(after: end)
        }
        tokens.append(Token(text: String(remaining[index..<end]), type: .string))
        index = end
        continue
      }

      if char.isNumber || (char == "." && remaining.dropFirst().first?.isNumber == true) {
        var end = index
        var hasDecimal = char == "."
        let isHex = remaining.hasPrefix("0x") || remaining.hasPrefix("0X")
        while end < remaining.endIndex {
          let c = remaining[end]
          if c.isNumber || c == "_" {
            end = remaining.index(after: end)
          } else if c == "." && !hasDecimal && !isHex {
            hasDecimal = true
            end = remaining.index(after: end)
          } else if c == "x" || c == "X" || c == "e" || c == "E" ||
                    c == "b" || c == "B" || c == "o" || c == "O" ||
                    (isHex && ((c >= "a" && c <= "f") || (c >= "A" && c <= "F"))) {
            end = remaining.index(after: end)
          } else {
            break
          }
        }
        tokens.append(Token(text: String(remaining[index..<end]), type: .number))
        index = end
        continue
      }

      if char.isLetter || char == "_" || char == "$" {
        var end = index
        while end < remaining.endIndex {
          let c = remaining[end]
          if c.isLetter || c.isNumber || c == "_" || c == "$" {
            end = remaining.index(after: end)
          } else {
            break
          }
        }
        let word = String(remaining[index..<end])
        let type: TokenType = keywords.contains(word) ? .keyword : .plain
        tokens.append(Token(text: word, type: type))
        index = end
        continue
      }

      if punctuationChars.contains(char) {
        tokens.append(Token(text: String(char), type: .punctuation))
        index = remaining.index(after: index)
        continue
      }

      var end = remaining.index(after: index)
      while end < remaining.endIndex {
        let c = remaining[end]
        if c == "\"" || c == "'" || c == "`" || c.isNumber || c.isLetter || c == "_" || c == "$" || punctuationChars.contains(c) {
          break
        }
        end = remaining.index(after: end)
      }
      tokens.append(Token(text: String(remaining[index..<end]), type: .plain))
      index = end
    }

    return tokens
  }

  static func highlight(_ code: String, theme: Theme) -> AttributedString {
    var inBlockComment = false
    return highlight(code, theme: theme, inBlockComment: &inBlockComment)
  }

  private static func highlight(_ code: String, theme: Theme, inBlockComment: inout Bool) -> AttributedString {
    let tokens = tokenize(code, inBlockComment: &inBlockComment)
    var result = AttributedString()

    for token in tokens {
      var attributed = AttributedString(token.text)
      attributed.foregroundColor = token.type.color(in: theme)
      result.append(attributed)
    }

    return result
  }

  static func highlightLines(_ lines: [String], theme: Theme) async -> [AttributedString] {
    if Task.isCancelled {
      return []
    }

    let work = Task.detached(priority: .userInitiated) {
      var result: [AttributedString] = []
      result.reserveCapacity(lines.count)
      var inBlockComment = false

      for (index, line) in lines.enumerated() {
        if index & 63 == 0 && Task.isCancelled {
          return [AttributedString]()
        }
        result.append(highlight(line.isEmpty ? " " : line, theme: theme, inBlockComment: &inBlockComment))
      }

      return result
    }

    return await withTaskCancellationHandler {
      await work.value
    } onCancel: {
      work.cancel()
    }
  }
}
