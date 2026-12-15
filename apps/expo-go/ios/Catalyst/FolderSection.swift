// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI

/// The open folder at the top of Home: the state of its dev server, its buttons, and the last lines
/// of its log. Show Logs opens the drawer with the whole log. Without an open folder, Home has no
/// section.
struct FolderSection: View {
  @ObservedObject private var controller = LocalProjectController.shared

  private static let recentLineCount = 6

  var body: some View {
    if controller.folder != nil {
      VStack(alignment: .leading, spacing: 12) {
        Text("folder".uppercased())
          .font(.caption)
          .foregroundColor(.primary.opacity(0.6))
        card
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
      // A label of a button must not wrap. A narrow Home has no room for all the buttons on one line.
      ViewThatFits(in: .horizontal) {
        HStack(spacing: 8) {
          DevServerButtons(controller: controller)
          Spacer(minLength: 0)
          showLogsButton
        }
        VStack(alignment: .leading, spacing: 8) {
          DevServerButtons(controller: controller)
          showLogsButton
        }
      }
      .buttonStyle(.bordered)
      .tint(.primary)
      .controlSize(.small)
    }
    .padding()
    .background(Color.expoSecondarySystemBackground)
    .clipShape(RoundedRectangle(cornerRadius: BorderRadius.large))
  }

  private var showLogsButton: some View {
    Button("Show Logs") {
      MacWindowController.shared.showsDevServerLogs = true
    }
    .disabled(controller.log.isEmpty)
  }

  /// The last lines of the log that have text, oldest first.
  private var recentLines: [LocalProjectController.LogLine] {
    let lines = controller.log.reversed().lazy.filter { !$0.text.allSatisfy(\.isWhitespace) }
    return Array(lines.prefix(Self.recentLineCount).reversed())
  }
}
#endif
