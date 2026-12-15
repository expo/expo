// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI

/// The parts of a tab of the Mac inspector, as in the inspectors of other Mac apps: a section has a
/// header and rows on the background of the pane, and a line parts it from the next section.
enum InspectorMetrics {
  static let horizontalPadding = CGFloat(16).macPoints
  static let rowHeight = CGFloat(26).macPoints
  static let symbolWidth = CGFloat(18).macPoints
  /// A highlight reaches this far past the content of its row at each side.
  static let highlightOutset = CGFloat(8).macPoints
}

struct InspectorSection<Content: View>: View {
  let title: String
  @ViewBuilder let content: Content

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(title)
        .font(.macSectionHeader)
        .foregroundColor(.secondary)
        .padding(.horizontal, InspectorMetrics.horizontalPadding)
        .padding(.bottom, CGFloat(4).macPoints)
      content
    }
    .padding(.vertical, CGFloat(12).macPoints)
    .frame(maxWidth: .infinity, alignment: .leading)
    .overlay(alignment: .bottom) {
      Divider()
        .padding(.leading, InspectorMetrics.horizontalPadding)
    }
  }
}

/// A label with its value at the trailing edge.
struct InspectorValueRow: View {
  let label: String
  let value: String

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: CGFloat(12).macPoints) {
      Text(label)
      Spacer(minLength: 0)
      Text(value)
        .foregroundColor(.secondary)
        .multilineTextAlignment(.trailing)
        .lineLimit(2)
    }
    .font(.macBody)
    .padding(.horizontal, InspectorMetrics.horizontalPadding)
    .frame(minHeight: InspectorMetrics.rowHeight)
  }
}

/// A label with a control at the trailing edge.
struct InspectorControlRow<Control: View>: View {
  let label: String
  @ViewBuilder let control: Control

  var body: some View {
    HStack(spacing: CGFloat(12).macPoints) {
      Text(label)
        .font(.macBody)
      Spacer(minLength: 0)
      control
    }
    .padding(.horizontal, InspectorMetrics.horizontalPadding)
    .frame(minHeight: InspectorMetrics.rowHeight)
  }
}

/// A row that is a command. The row under the pointer has a highlight.
struct InspectorButtonRow: View {
  let title: String
  let symbol: String
  var tint: Color = .primary
  let action: () -> Void
  @State private var isHovered = false
  @Environment(\.isEnabled) private var isEnabled

  var body: some View {
    Button(action: action) {
      InspectorRowLabel(title: title, symbol: symbol, tint: tint)
        .padding(.horizontal, InspectorMetrics.highlightOutset)
        .frame(minHeight: InspectorMetrics.rowHeight)
        .background(
          isHovered && isEnabled ? Color.primary.opacity(0.07) : .clear,
          in: RoundedRectangle(cornerRadius: CGFloat(5).macPoints)
        )
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .onHover { isHovered = $0 }
    .padding(.horizontal, InspectorMetrics.horizontalPadding - InspectorMetrics.highlightOutset)
  }
}

/// A row with a switch at the trailing edge.
struct InspectorToggleRow: View {
  let title: String
  let symbol: String
  let isOn: Bool
  let action: () -> Void

  var body: some View {
    HStack(spacing: 0) {
      InspectorRowLabel(title: title, symbol: symbol)
      Toggle(title, isOn: Binding(get: { isOn }, set: { _ in action() }))
        .labelsHidden()
        // The switch of iOS is larger than the small switch of a Mac inspector.
        .scaleEffect(0.75, anchor: .trailing)
    }
    .padding(.horizontal, InspectorMetrics.horizontalPadding)
    .frame(minHeight: InspectorMetrics.rowHeight)
  }
}

/// A line of text that explains the rows above it.
struct InspectorNote: View {
  let text: String

  var body: some View {
    Text(text)
      .font(.macSubheadline)
      .foregroundColor(.secondary)
      .fixedSize(horizontal: false, vertical: true)
      .padding(.horizontal, InspectorMetrics.horizontalPadding)
      .padding(.top, CGFloat(4).macPoints)
  }
}

private struct InspectorRowLabel: View {
  let title: String
  let symbol: String
  var tint: Color = .primary
  @Environment(\.isEnabled) private var isEnabled

  var body: some View {
    HStack(spacing: CGFloat(6).macPoints) {
      Image(systemName: symbol)
        .foregroundColor(tint == .primary ? .secondary : tint)
        .frame(width: InspectorMetrics.symbolWidth)
      Text(title)
        .foregroundColor(tint)
        .lineLimit(1)
      Spacer(minLength: 0)
    }
    .font(.macBody)
    .opacity(isEnabled ? 1 : 0.4)
  }
}
#endif
