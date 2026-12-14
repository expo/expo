// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI
import UIKit

/// The dev server of the open folder: its state and its buttons above the whole log. The log panel
/// beside a project shows it, and so does the log sheet of Home.
struct DevServerLogView: View {
  @ObservedObject var controller: LocalProjectController
  /// Closes the sheet that shows the view. `nil` in the log panel.
  var onDone: (() -> Void)?

  var body: some View {
    VStack(spacing: 0) {
      VStack(alignment: .leading, spacing: 12) {
        HStack(alignment: .top, spacing: 8) {
          DevServerSummary(controller: controller)
          Spacer(minLength: 0)
          if let onDone {
            Button("Done", action: onDone)
              .keyboardShortcut(.cancelAction)
          }
        }
        HStack(spacing: 8) {
          DevServerButtons(controller: controller, willOpenProject: onDone ?? {})
          Spacer(minLength: 0)
          // The log panel never becomes key, so Edit > Copy cannot copy a selection in it.
          Button("Copy Log") {
            UIPasteboard.general.string = controller.log.map(\.text).joined(separator: "\n")
          }
          .disabled(controller.log.isEmpty)
        }
        .buttonStyle(.bordered)
        .tint(.primary)
        .controlSize(.small)
      }
      .padding(16)
      .frame(maxWidth: .infinity, alignment: .leading)
      Divider()
      LogTextView(lines: controller.log)
    }
    .background(Color.expoSystemBackground)
  }
}

/// The open folder and the state of its dev server.
struct DevServerSummary: View {
  @ObservedObject var controller: LocalProjectController

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      VStack(alignment: .leading, spacing: 2) {
        Text(controller.folder?.lastPathComponent ?? "No Folder")
          .font(.headline)
        if let folder = controller.folder {
          Text((folder.path as NSString).abbreviatingWithTildeInPath)
            .font(.caption)
            .foregroundColor(.secondary)
            .lineLimit(1)
            .truncationMode(.middle)
        }
      }
      HStack(spacing: 6) {
        if controller.state.isBusy {
          ProgressView()
            .controlSize(.small)
        } else if controller.state.isRunning {
          Circle()
            .fill(Color.green)
            .frame(width: 8, height: 8)
        }
        Text(controller.stateDescription)
          .font(.subheadline)
          .textSelection(.enabled)
      }
      if case .failed(let message, _) = controller.state {
        ErrorBanner(message: message)
          .textSelection(.enabled)
      }
    }
  }

}

extension LocalProjectController {
  var stateDescription: String {
    switch state {
    case .idle:
      return folder == nil ? "Open a folder that holds an Expo app." : "Stopped"
    case .checking:
      return "Checking the project…"
    case .installing:
      return "Installing dependencies…"
    case .starting:
      return "Starting the dev server…"
    case .running(let url):
      return "Running at \(url.absoluteString)"
    case .failed:
      return "Stopped"
    }
  }
}

/// The log panel below a project: a bar with the state of the dev server and its buttons, and the log
/// below the bar while the panel is expanded. Dragging the top edge of the expanded panel changes its
/// height.
struct DevServerLogPanel: View {
  @ObservedObject var controller: LocalProjectController
  @ObservedObject var window: MacWindowController = .shared
  @State private var dragStartHeight: CGFloat?

  var body: some View {
    GeometryReader { geometry in
      VStack(spacing: 0) {
        if window.showsDevServerLogs {
          resizeHandle(height: geometry.size.height)
        } else {
          Divider()
        }
        bar
          .frame(height: LogPanel.barHeight - 1)
        if window.showsDevServerLogs {
          Divider()
          if case .failed(let message, _) = controller.state {
            ErrorBanner(message: message)
              .textSelection(.enabled)
              .padding(12)
            Divider()
          }
          LogTextView(lines: controller.log)
        }
      }
    }
    .background(Color.expoSystemBackground)
  }

  private var bar: some View {
    HStack(spacing: 10) {
      Button {
        window.showsDevServerLogs.toggle()
      } label: {
        Image(systemName: window.showsDevServerLogs ? "chevron.down" : "chevron.up")
          .frame(width: 16)
      }
      .buttonStyle(.borderless)
      .help(window.showsDevServerLogs ? "Hide Dev Server Logs" : "Show Dev Server Logs")
      Text(controller.folder?.lastPathComponent ?? "No Folder")
        .font(.headline)
        .lineLimit(1)
      if controller.state.isBusy {
        ProgressView()
          .controlSize(.small)
      } else if controller.state.isRunning {
        Circle()
          .fill(Color.green)
          .frame(width: 8, height: 8)
      }
      Text(failureMessage ?? controller.stateDescription)
        .font(.subheadline)
        .foregroundColor(failureMessage == nil ? .primary : .red)
        .lineLimit(1)
        .truncationMode(.tail)
        .textSelection(.enabled)
      Spacer(minLength: 8)
      HStack(spacing: 8) {
        DevServerButtons(controller: controller)
        if window.showsDevServerLogs {
          // The log panel never becomes key, so Edit > Copy cannot copy a selection in it.
          Button("Copy Log") {
            UIPasteboard.general.string = controller.log.map(\.text).joined(separator: "\n")
          }
          .disabled(controller.log.isEmpty)
        }
      }
      .buttonStyle(.bordered)
      .tint(.primary)
      .controlSize(.small)
    }
    .padding(.horizontal, 12)
  }

  private var failureMessage: String? {
    if case .failed(let message, _) = controller.state {
      return message
    }
    return nil
  }

  /// The top edge of the expanded panel. The drag uses global coordinates, because the panel moves
  /// with its top edge while the window does not.
  private func resizeHandle(height: CGFloat) -> some View {
    ZStack {
      Color.clear
      Divider()
      Capsule()
        .fill(Color.secondary.opacity(0.5))
        .frame(width: 36, height: 4)
    }
    .frame(height: 9)
    .contentShape(Rectangle())
    .gesture(
      DragGesture(minimumDistance: 1, coordinateSpace: .global)
        .onChanged { value in
          let startHeight = dragStartHeight ?? height
          dragStartHeight = startHeight
          window.setLogPanelHeight(startHeight - value.translation.height)
        }
        .onEnded { _ in
          dragStartHeight = nil
        }
    )
  }
}

/// The buttons that the state of the dev server allows. The container gives them their style and tint.
/// The main action keeps the accent color.
struct DevServerButtons: View {
  @ObservedObject var controller: LocalProjectController
  /// Runs before Open in Expo Go opens the project.
  var willOpenProject: () -> Void = {}

  var body: some View {
    HStack(spacing: 8) {
      if controller.state.isRunning && !controller.isFolderProjectInFront {
        Button("Open in Expo Go") {
          willOpenProject()
          controller.openInExpoGo()
        }
        .buttonStyle(.borderedProminent)
        .tint(.accentColor)
      }
      if case .failed(_, canInstall: true) = controller.state {
        Button("Install Dependencies") {
          controller.installDependencies()
        }
        .buttonStyle(.borderedProminent)
        .tint(.accentColor)
      }
      if controller.state.isBusy || controller.state.isRunning {
        Button("Stop") {
          controller.stop()
        }
      }
      if controller.folder != nil {
        Button("Restart") {
          controller.restart()
        }
      }
    }
  }
}

/// The log as one text view, so that a selection can span lines. New lines are appended, and the
/// view follows the end of the log unless the user scrolled up.
private struct LogTextView: UIViewRepresentable {
  let lines: [LocalProjectController.LogLine]

  final class Coordinator {
    var firstLineID: Int?
    var lastLineID: Int?
  }

  func makeCoordinator() -> Coordinator {
    return Coordinator()
  }

  func makeUIView(context: Context) -> UITextView {
    let textView = UITextView()
    textView.isEditable = false
    textView.isSelectable = true
    textView.backgroundColor = .systemBackground
    textView.textContainerInset = UIEdgeInsets(top: 8, left: 12, bottom: 8, right: 12)
    return textView
  }

  func updateUIView(_ textView: UITextView, context: Context) {
    let coordinator = context.coordinator
    guard lines.first?.id != coordinator.firstLineID || lines.last?.id != coordinator.lastLineID else {
      return
    }
    let isAtEnd = textView.contentOffset.y + textView.bounds.height >= textView.contentSize.height - 24
    if lines.first?.id == coordinator.firstLineID, let lastLineID = coordinator.lastLineID {
      let newLines = lines.drop { $0.id <= lastLineID }
      textView.textStorage.append(Self.text(of: newLines))
    } else {
      textView.attributedText = Self.text(of: lines[...])
    }
    coordinator.firstLineID = lines.first?.id
    coordinator.lastLineID = lines.last?.id
    if isAtEnd {
      textView.layoutIfNeeded()
      textView.scrollRangeToVisible(NSRange(location: textView.textStorage.length, length: 0))
    }
  }

  private static func text(of lines: ArraySlice<LocalProjectController.LogLine>) -> NSAttributedString {
    let text = lines.map { $0.text + "\n" }.joined()
    return NSAttributedString(string: text, attributes: [
      .font: UIFont.monospacedSystemFont(ofSize: 12, weight: .regular),
      .foregroundColor: UIColor.label
    ])
  }
}
#endif
