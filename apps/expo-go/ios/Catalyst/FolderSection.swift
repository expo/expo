// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI

/// The open folder at the top of Home: the state of its dev server, its buttons, and the last lines
/// of its log. Show Logs opens the whole log in a sheet. Without an open folder, Home has no section.
struct FolderSection: View {
  @ObservedObject private var controller = LocalProjectController.shared
  @State private var isShowingLog = false

  private static let recentLineCount = 6

  var body: some View {
    if controller.folder != nil {
      VStack(alignment: .leading, spacing: 12) {
        Text("folder".uppercased())
          .font(.caption)
          .foregroundColor(.primary.opacity(0.6))
        card
      }
      .sheet(isPresented: $isShowingLog) {
        DevServerLogView(controller: controller) {
          isShowingLog = false
        }
        .logSheetSize()
      }
      .onChange(of: controller.state) { state in
        // The project opens, and the log panel shows the log beside it.
        if state.isRunning && controller.opensProjectOnStart {
          isShowingLog = false
        }
      }
    }
  }

  private var card: some View {
    VStack(alignment: .leading, spacing: 12) {
      DevServerSummary(controller: controller)
      if !recentLines.isEmpty {
        VStack(alignment: .leading, spacing: 2) {
          ForEach(recentLines) { line in
            Text(line.text)
              .lineLimit(1)
              .truncationMode(.tail)
          }
        }
        .font(.system(.caption, design: .monospaced))
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.expoSystemBackground)
        .clipShape(RoundedRectangle(cornerRadius: BorderRadius.medium))
      }
      HStack(spacing: 8) {
        DevServerButtons(controller: controller)
        Spacer(minLength: 0)
        Button("Show Logs") {
          isShowingLog = true
        }
        .disabled(controller.log.isEmpty)
      }
      .buttonStyle(.bordered)
      .tint(.primary)
      .controlSize(.small)
    }
    .padding()
    .background(Color.expoSecondarySystemBackground)
    .clipShape(RoundedRectangle(cornerRadius: BorderRadius.large))
  }

  /// The last lines of the log that have text, oldest first.
  private var recentLines: [LocalProjectController.LogLine] {
    let lines = controller.log.reversed().lazy.filter { !$0.text.allSatisfy(\.isWhitespace) }
    return Array(lines.prefix(Self.recentLineCount).reversed())
  }
}

private extension View {
  /// Room for about 100 characters of a log line. The default form sheet is too narrow for the log.
  @ViewBuilder
  func logSheetSize() -> some View {
    if #available(iOS 18.0, *) {
      frame(idealWidth: 760, idealHeight: 560)
        .presentationSizing(.fitted)
    } else {
      self
    }
  }
}
#endif
