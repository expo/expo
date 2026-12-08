// Copyright 2015-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore
#if os(macOS)
import AppKit
#endif

#if os(iOS)
private let toolbarPlacement: ToolbarItemPlacement = .navigationBarTrailing
#else
private let toolbarPlacement: ToolbarItemPlacement = .automatic
#endif

struct SourceMapExplorerView: View {
  @StateObject private var viewModel = SourceMapExplorerViewModel()
  @State private var showNavigationBar = false
  @State private var showContent = false
  @State private var loadTrigger = 0

  private var isSearching: Bool {
    !viewModel.searchText.isEmpty
  }

  private var isLoaded: Bool {
    if case .loaded = viewModel.loadingState {
      return true
    }
    return false
  }

  var body: some View {
    contentView
      .task(id: loadTrigger) {
        await load()
      }
  }

  private func load() async {
    if isLoaded {
      showNavigationBar = true
      showContent = true
      return
    }
    showContent = false
    await viewModel.loadSourceMap()
    guard !Task.isCancelled else { return }
    showNavigationBar = true
    withAnimation(.easeOut(duration: 0.2)) {
      showContent = true
    }
  }

  @ViewBuilder
  private var contentView: some View {
    ZStack {
      switch viewModel.loadingState {
      case .idle, .loading:
        Color.clear
      case .loaded:
        loadedView
          .opacity(showContent ? 1 : 0)
          .animation(.easeOut(duration: 0.2), value: showContent)
      case .error(let error):
        errorView(error)
          .opacity(showContent ? 1 : 0)
          .animation(.easeOut(duration: 0.2), value: showContent)
      }

      if !showContent {
        loadingView
          .transition(.opacity)
      }
    }
    .animation(.easeOut(duration: 0.2), value: showContent)
    .navigationTitle(showNavigationBar ? "Source code explorer" : "")
    .inlineNavigationBar()
#if !os(macOS)
    .navigationBarHidden(!showNavigationBar)
#endif
    .modifier(ConditionalSearchable(isEnabled: showContent && isLoaded, text: $viewModel.searchText))
  }

  private var loadedView: some View {
    FolderListView(
      title: "Source code explorer",
      nodes: isSearching ? viewModel.filteredFileTree : viewModel.fileTree,
      sourceMap: viewModel.sourceMap,
      isSearching: isSearching
    )
  }

  private var loadingView: some View {
    VStack(spacing: 12) {
      ProgressView()
      Text("Loading source code...")
        .font(.subheadline)
        .foregroundColor(.secondary)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    #if os(tvOS)
    .background(Color(uiColor: .systemGray))
    #elseif os(macOS)
    .background(Color(uiColor: .windowBackgroundColor))
    #else
    .background(Color(uiColor: .systemGroupedBackground))
    #endif
    .ignoresSafeArea()
  }

  private func errorView(_ error: SourceMapError) -> some View {
    VStack(spacing: 16) {
      Image(systemName: "exclamationmark.triangle")
        .font(.system(size: 40))
        .foregroundColor(.orange)

      Text("Failed to load source map")
        .font(.headline)

      Text(error.errorDescription ?? "Unknown error")
        .font(.subheadline)
        .foregroundColor(.secondary)
        .multilineTextAlignment(.center)

      Button("Retry") {
        loadTrigger += 1
      }
      #if !os(tvOS)
      .buttonStyle(.borderedProminent)
      #endif
    }
    .padding()
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

private struct ConditionalSearchable: ViewModifier {
  let isEnabled: Bool
  @Binding var text: String

  func body(content: Content) -> some View {
    if isEnabled {
      content.searchable(text: $text, placement: .automatic, prompt: "Search files")
    } else {
      content
    }
  }
}

struct FolderListView: View {
  let title: String
  let nodes: [FileTreeNode]
  let sourceMap: SourceMap?
  let isSearching: Bool

  var body: some View {
    List {
      if nodes.isEmpty {
        Text(isSearching ? "No files found" : "Empty folder")
          .foregroundColor(.secondary)
      } else {
        ForEach(nodes) { node in
          NavigationLink(destination: destinationView(for: node)) {
            FileRow(node: node, showPath: isSearching)
          }
        }
      }
    }
    .defaultListStyle()
    .navigationTitle(isSearching ? "Search Results" : title)
    .inlineNavigationBar()
  }

  @ViewBuilder
  private func destinationView(for node: FileTreeNode) -> some View {
    if node.isDirectory {
      FolderListView(
        title: node.name,
        nodes: node.children,
        sourceMap: sourceMap,
        isSearching: false
      )
    } else {
      CodeFileView(node: node, sourceMap: sourceMap)
    }
  }
}

struct FileRow: View {
  let node: FileTreeNode
  var showPath: Bool = false

  private var parentDirectory: String? {
    let path = node.path
    guard let lastSlash = path.lastIndex(of: "/") else { return nil }
    let parent = String(path[..<lastSlash])
    return parent.isEmpty ? nil : parent
  }

  var body: some View {
    Label {
      VStack(alignment: .leading, spacing: 2) {
        Text(node.name)
          .lineLimit(1)
        if showPath, let parent = parentDirectory {
          Text(parent)
            .font(.caption)
            .foregroundColor(.secondary)
            .lineLimit(1)
        }
      }
    } icon: {
      Image(systemName: node.isDirectory ? "folder.fill" : fileIcon)
        .foregroundColor(node.isDirectory ? .blue : iconColor)
    }
  }

  private var fileIcon: String {
    let ext = (node.name as NSString).pathExtension.lowercased()
    switch ext {
    case "ts", "tsx", "js", "jsx": return "curlybraces"
    case "json": return "doc.text"
    case "css", "scss", "sass": return "paintbrush"
    case "png", "jpg", "jpeg", "gif", "svg": return "photo"
    case "md", "txt": return "doc.plaintext"
    default: return "doc"
    }
  }

  private var iconColor: Color {
    let ext = (node.name as NSString).pathExtension.lowercased()
    switch ext {
    case "ts", "tsx": return .blue
    case "js", "jsx": return .yellow
    case "json": return .orange
    case "css", "scss", "sass": return .pink
    default: return .secondary
    }
  }
}

private struct HighlightTaskKey: Equatable {
  let colorScheme: ColorScheme
  let version: Int
}

struct CodeFileView: View {
  let node: FileTreeNode
  let sourceMap: SourceMap?
  @Environment(\.colorScheme) private var colorScheme
  @State private var highlightedLines: [AttributedString]?
  @State private var isEditing = false
  @State private var displayContent: String = ""
  @State private var lines: [String] = []
  @State private var maxLineLength: Int = 0
  @State private var highlightVersion = 0
  @State private var showCopiedConfirmation = false
  @State private var copyDismissTask: Task<Void, Never>?
  @State private var wrapLines = false
  @State private var fontSize: CGFloat = 12

  private var isImageFile: Bool {
    let ext = (node.name as NSString).pathExtension.lowercased()
    return ["png", "jpg", "jpeg", "gif", "svg", "webp", "ico", "bmp"].contains(ext)
  }

  private var originalContent: String {
    guard let contentIndex = node.contentIndex,
          let sourceMap,
          let sourcesContent = sourceMap.sourcesContent,
          contentIndex < sourcesContent.count,
          let code = sourcesContent[contentIndex] else {
      return "// Content not available"
    }
    return code
  }

  private var theme: SyntaxHighlighter.Theme {
    colorScheme == .dark ? .dark : .light
  }

  private var lineNumberWidth: CGFloat {
    let digits = max(1, String(max(1, lines.count)).count)
    let charWidth = fontSize * 0.65
    return CGFloat(digits) * charWidth + 20
  }

  private var unwrappedContentMinWidth: CGFloat {
    lineNumberWidth + CGFloat(maxLineLength) * fontSize * 0.62
  }

  private func ensureContentLoaded() {
    if lines.isEmpty && displayContent.isEmpty {
      displayContent = originalContent
      updateLines(from: displayContent)
    }
  }

  private func updateLines(from content: String) {
    let split = content.components(separatedBy: "\n")
    lines = split
    maxLineLength = split.lazy.map(\.count).max() ?? 0
  }

  private func copyToPasteboard(_ content: String) {
    #if os(macOS)
    NSPasteboard.general.clearContents()
    NSPasteboard.general.setString(content, forType: .string)
    #elseif !os(tvOS)
    UIPasteboard.general.string = content
    #endif
  }

  private var codeToolbar: some View {
    HStack(spacing: 0) {
      #if os(tvOS)
      Spacer()
      #else
      Button {
        copyToPasteboard(displayContent)
        showCopiedConfirmation = true
        copyDismissTask?.cancel()
        copyDismissTask = Task {
          try? await Task.sleep(nanoseconds: 1_500_000_000)
          if !Task.isCancelled {
            showCopiedConfirmation = false
          }
        }
      } label: {
        Label("Copy", systemImage: "doc.on.doc")
          .font(.system(size: 14))
          .frame(maxWidth: .infinity)
      }
      #endif

      Divider().frame(height: 24)

      Button {
        wrapLines.toggle()
      } label: {
        Label(wrapLines ? "Unwrap" : "Wrap", systemImage: wrapLines ? "arrow.left.and.right.text.vertical" : "text.justify.leading")
          .font(.system(size: 14))
          .frame(maxWidth: .infinity)
      }

      Divider().frame(height: 24)

      Button {
        if fontSize > 8 {
          fontSize -= 1
        }
      } label: {
        HStack(spacing: 2) {
          Image(systemName: "minus")
            .font(.system(size: 10, weight: .bold))
          Text("A")
            .font(.system(size: 16, weight: .medium))
        }
        .frame(maxWidth: .infinity)
      }

      Divider().frame(height: 24)

      Button {
        if fontSize < 24 {
          fontSize += 1
        }
      } label: {
        HStack(spacing: 2) {
          Image(systemName: "plus")
            .font(.system(size: 10, weight: .bold))
          Text("A")
            .font(.system(size: 16, weight: .medium))
        }
        .frame(maxWidth: .infinity)
      }
    }
    .foregroundColor(Color(uiColor: .label))
    .padding(.vertical, 10)
    #if os(tvOS)
    .background(Color(uiColor: .systemGray))
    #elseif os(macOS)
    .background(Color(uiColor: .controlBackgroundColor))
    #else
    .background(Color(uiColor: .secondarySystemBackground))
    #endif
  }

  var body: some View {
    VStack(spacing: 0) {
      if !isImageFile {
        codeToolbar
      }

      Group {
        if isImageFile {
          imagePreviewUnavailableView()
        } else if isEditing {
          editingView()
        } else {
          readOnlyView()
        }
      }
    }
    #if os(tvOS)
    .background(theme.background)
    #elseif os(macOS)
    .background(isImageFile ? Color(uiColor: .windowBackgroundColor) : theme.background)
    #else
    .background(isImageFile ? Color(uiColor: .systemGroupedBackground) : theme.background)
    #endif
    .navigationTitle(node.name)
    .inlineNavigationBar()
    .toolbar {
      ToolbarItem(placement: toolbarPlacement) {
        if !isImageFile {
          Button(isEditing ? "Done" : "Edit") {
            if isEditing {
              isEditing = false
              highlightedLines = nil
              updateLines(from: displayContent)
              highlightVersion += 1
            } else {
              isEditing = true
            }
          }
        }
      }
    }
    .overlay {
      if showCopiedConfirmation {
        copiedConfirmationView
          .transition(.opacity.combined(with: .scale(scale: 0.9)))
      }
    }
    .animation(.easeOut(duration: 0.2), value: showCopiedConfirmation)
    .onAppear {
      ensureContentLoaded()
    }
    .onDisappear {
      copyDismissTask?.cancel()
    }
    .task(id: HighlightTaskKey(colorScheme: colorScheme, version: highlightVersion)) {
      guard !isImageFile else { return }
      ensureContentLoaded()
      let result = await SyntaxHighlighter.highlightLines(lines, theme: theme)
      if !Task.isCancelled && !result.isEmpty {
        highlightedLines = result
      }
    }
  }

  private func imagePreviewUnavailableView() -> some View {
    VStack(spacing: 12) {
      Image(systemName: "photo")
        .font(.system(size: 40))
        .foregroundColor(.secondary)
      Text("Image preview not available")
        .font(.subheadline)
        .foregroundColor(.secondary)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }

  private var copiedConfirmationView: some View {
    HStack(spacing: 8) {
      Image(systemName: "checkmark")
        .font(.system(size: 14, weight: .semibold))
      Text("Copied")
        .font(.system(size: 16, weight: .medium))
    }
    .foregroundColor(.white)
    .padding(.horizontal, 16)
    .padding(.vertical, 10)
    .background(Color(uiColor: .darkGray))
    .cornerRadius(8)
  }

  private func readOnlyView() -> some View {
    Group {
      if wrapLines {
        ScrollView(.vertical) {
          codeRows(wrap: true)
            .padding(.vertical, 12)
            .padding(.trailing, 16)
        }
      } else {
        ScrollView([.horizontal, .vertical]) {
          codeRows(wrap: false)
            .frame(minWidth: unwrappedContentMinWidth, alignment: .leading)
            .padding(.vertical, 12)
            .padding(.trailing, 16)
        }
      }
    }
  }

  private func codeRows(wrap: Bool) -> some View {
    LazyVStack(alignment: .leading, spacing: 0) {
      ForEach(lines.indices, id: \.self) { index in
        CodeLineRow(
          lineNumber: index + 1,
          line: lines[index],
          highlightedLine: highlightedLine(at: index),
          theme: theme,
          lineNumberWidth: lineNumberWidth,
          fontSize: fontSize,
          wrapLines: wrap
        )
      }
    }
  }

  private func highlightedLine(at index: Int) -> AttributedString? {
    guard let highlightedLines, index < highlightedLines.count else {
      return nil
    }
    return highlightedLines[index]
  }

  private func editingView() -> some View {
    #if os(tvOS)
    readOnlyView()
    #else
    TextEditor(text: $displayContent)
      .font(.system(size: fontSize, weight: .regular, design: .monospaced))
      #if os(iOS) || os(tvOS)
      .textInputAutocapitalization(.never)
      #endif
      .autocorrectionDisabled()
      .modifier(ScrollContentBackgroundModifier())
      .background(theme.background)
      .foregroundColor(theme.plain)
    #endif
  }
}

private struct ScrollContentBackgroundModifier: ViewModifier {
  func body(content: Content) -> some View {
    #if os(tvOS)
    content
    #else
    if #available(iOS 16.0, macOS 13.0, *) {
      content.scrollContentBackground(.hidden)
    } else {
      content
    }
    #endif
  }
}

struct CodeLineRow: View {
  let lineNumber: Int
  let line: String
  let highlightedLine: AttributedString?
  let theme: SyntaxHighlighter.Theme
  let lineNumberWidth: CGFloat
  let fontSize: CGFloat
  let wrapLines: Bool

  private var lineHeight: CGFloat {
    fontSize * 1.5
  }

  var body: some View {
    let gutterWidth = max(0, lineNumberWidth - 8)
    HStack(alignment: .top, spacing: 0) {
      Text("\(lineNumber)")
        .font(.system(size: fontSize, weight: .regular, design: .monospaced))
        .foregroundColor(theme.lineNumber)
        .frame(minWidth: gutterWidth, maxWidth: gutterWidth, minHeight: lineHeight, alignment: .topTrailing)
        .padding(.trailing, 8)
        .background(theme.background.opacity(0.8))

      codeText
        .font(.system(size: fontSize, weight: .regular, design: .monospaced))
        .frame(maxWidth: wrapLines ? .infinity : nil, minHeight: lineHeight, alignment: .topLeading)
        .fixedSize(horizontal: !wrapLines, vertical: true)
    }
  }

  @ViewBuilder
  private var codeText: some View {
    if let highlightedLine {
      Text(highlightedLine)
    } else {
      Text(line.isEmpty ? " " : line)
        .foregroundColor(theme.plain)
    }
  }
}

private extension View {
  func inlineNavigationBar() -> some View {
    #if os(iOS)
    self.navigationBarTitleDisplayMode(.inline)
    #else
    self
    #endif
  }

  func defaultListStyle() -> some View {
    #if os(iOS)
    self.listStyle(.insetGrouped)
    #elseif os(tvOS)
    self.listStyle(.plain)
    #else
    self
    #endif
  }
}
