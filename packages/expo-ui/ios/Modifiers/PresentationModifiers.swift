// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

// MARK: - Presentation Detents

internal enum PresentationDetentPreset: String, Enumerable {
  case medium
  case large
}

internal struct PresentationDetentItem: Record {
  @Field var fraction: Double?
  @Field var height: Double?
}

@available(iOS 16.0, tvOS 16.0, *)
private func parsePresentationDetent(_ detent: Either<PresentationDetentPreset, PresentationDetentItem>) -> PresentationDetent? {
  if let preset: PresentationDetentPreset = detent.get() {
    switch preset {
    case .medium:
      return .medium
    case .large:
      return .large
    }
  }

  if let item: PresentationDetentItem = detent.get() {
    if let fraction = item.fraction {
      return .fraction(CGFloat(fraction))
    }
    if let height = item.height {
      return .height(CGFloat(height))
    }
  }

  return nil
}

internal struct PresentationDetentsModifier: EventDispatchingViewModifier, Record {
  @Field var detents: [Either<PresentationDetentPreset, PresentationDetentItem>]?
  @Field var selection: Either<PresentationDetentPreset, PresentationDetentItem>?
  var eventDispatcher: EventDispatcher?

  init() {}

  @available(iOS 16.0, tvOS 16.0, *)
  private func parseDetents() -> Set<PresentationDetent> {
    guard let detents, !detents.isEmpty else {
      return [.large]
    }

    var result: Set<PresentationDetent> = []
    for detent in detents {
      if let parsed = parsePresentationDetent(detent) {
        result.insert(parsed)
      }
    }
    return result.isEmpty ? [.large] : result
  }

  func body(content: Content) -> some View {
    if #available(iOS 16.0, tvOS 16.0, *) {
      PresentationDetentsSelectionView(
        detents: parseDetents(),
        rawDetents: detents ?? [],
        initialSelection: selection.flatMap { parsePresentationDetent($0) },
        eventDispatcher: eventDispatcher
      ) {
        content
      }
    } else {
      content
    }
  }
}

@available(iOS 16.0, tvOS 16.0, *)
private func buildDetentSerializationMap(
  from rawDetents: [Either<PresentationDetentPreset, PresentationDetentItem>]
) -> [PresentationDetent: Any] {
  var map: [PresentationDetent: Any] = [:]
  for raw in rawDetents {
    if let parsed = parsePresentationDetent(raw) {
      if let preset: PresentationDetentPreset = raw.get() {
        map[parsed] = preset.rawValue
      } else if let item: PresentationDetentItem = raw.get() {
        if let fraction = item.fraction {
          map[parsed] = ["fraction": fraction]
        } else if let height = item.height {
          map[parsed] = ["height": height]
        }
      }
    }
  }
  return map
}

@available(iOS 16.0, tvOS 16.0, *)
private struct PresentationDetentsSelectionView<WrappedContent: View>: View {
  let detents: Set<PresentationDetent>
  let orderedDetents: [PresentationDetent]
  let detentSerializationMap: [PresentationDetent: Any]
  let initialSelection: PresentationDetent?
  let eventDispatcher: EventDispatcher?
  let wrappedContent: WrappedContent

  @State private var selectedDetent: PresentationDetent
  @State private var outgoingDetents: Set<PresentationDetent> = []

  init(
    detents: Set<PresentationDetent>,
    rawDetents: [Either<PresentationDetentPreset, PresentationDetentItem>],
    initialSelection: PresentationDetent?,
    eventDispatcher: EventDispatcher?,
    @ViewBuilder content: () -> WrappedContent
  ) {
    let orderedDetents = rawDetents.compactMap { parsePresentationDetent($0) }
    self.detents = detents
    self.orderedDetents = orderedDetents
    self.detentSerializationMap = buildDetentSerializationMap(from: rawDetents)
    self.initialSelection = initialSelection
    self.eventDispatcher = eventDispatcher
    self.wrappedContent = content()
    // Default to the first detent in the ordered array, not `detents.first` (the Set's order is
    // randomized per process), so the sheet always opens at the same detent.
    self._selectedDetent = State(initialValue: initialSelection ?? orderedDetents.first ?? .large)
  }

  // UIKit does not animate a selection change when the same update removes the selected detent
  // from the set, for example `.height(420)` to `.height(540)`. Keep the selected detent and the
  // ones before it in the set until UIKit has applied the new selection, so the change animates.
  private var presentedDetents: Set<PresentationDetent> {
    detents.union(outgoingDetents).union([selectedDetent])
  }

  private func select(_ detent: PresentationDetent) {
    guard detent != selectedDetent else {
      return
    }
    let outgoing = selectedDetent
    outgoingDetents.insert(outgoing)
    selectedDetent = detent
    // SwiftUI applies the detents to the UIKit sheet one or two frames after this update. Removing
    // the outgoing detent before that sends the new set and the new selection together.
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
      outgoingDetents.remove(outgoing)
    }
  }

  var body: some View {
    wrappedContent
      .presentationDetents(presentedDetents, selection: $selectedDetent)
      .onChange(of: selectedDetent) { newDetent in
        if let serialized = detentSerializationMap[newDetent] {
          eventDispatcher?(["presentationDetents": ["detent": serialized]])
        }
      }
      .onChange(of: initialSelection) { newSelection in
        if let newSelection {
          select(newSelection)
        }
      }
      // An `onChange` action sees the props of the previous update, so use the new detents from the argument.
      .onChange(of: orderedDetents) { newDetents in
        if !newDetents.contains(selectedDetent) {
          select(newDetents.first ?? .large)
        }
      }
  }
}

// MARK: - Presentation Drag Indicator

internal struct PresentationDragIndicatorModifier: ViewModifier, Record {
  @Field var visibility: VisibilityOptions = .automatic

  func body(content: Content) -> some View {
    if #available(iOS 16.0, tvOS 16.0, *) {
      content.presentationDragIndicator(visibility.toVisibility())
    } else {
      content
    }
  }
}

// MARK: - Presentation Corner Radius

internal struct PresentationCornerRadiusModifier: ViewModifier, Record {
  @Field var cornerRadius: Double?

  func body(content: Content) -> some View {
    content.presentationCornerRadius(cornerRadius.map { CGFloat($0) })
  }
}

// MARK: - Presentation Background Interaction

internal enum PresentationBackgroundInteractionTypeModifier: String, Enumerable {
  case automatic
  case enabled
  case disabled
  case enabledUpThrough
}

internal struct PresentationBackgroundInteractionModifier: ViewModifier, Record {
  @Field var interactionType: PresentationBackgroundInteractionTypeModifier = .automatic
  @Field var detent: Either<PresentationDetentPreset, PresentationDetentItem>?

  func body(content: Content) -> some View {
    if #available(iOS 16.4, tvOS 16.4, *) {
      switch interactionType {
      case .automatic:
        content.presentationBackgroundInteraction(.automatic)
      case .enabled:
        content.presentationBackgroundInteraction(.enabled)
      case .disabled:
        content.presentationBackgroundInteraction(.disabled)
      case .enabledUpThrough:
        if let detent, let parsed = parsePresentationDetent(detent) {
          content.presentationBackgroundInteraction(.enabled(upThrough: parsed))
        } else {
          content.presentationBackgroundInteraction(.enabled)
        }
      }
    } else {
      content
    }
  }
}

// MARK: - Interactive Dismiss Disabled

internal struct InteractiveDismissDisabledModifier: ViewModifier, Record {
  @Field var isDisabled: Bool = true

  func body(content: Content) -> some View {
    content.interactiveDismissDisabled(isDisabled)
  }
}

// MARK: - Presentation Background

internal struct PresentationBackgroundModifier: ViewModifier, Record {
  @Field var style: ShapeStyleValue?

  func body(content: Content) -> some View {
    if let shapeStyle = style?.toAnyShapeStyle() {
      content.presentationBackground(shapeStyle)
    } else {
      content
    }
  }
}

// MARK: - Presentation Sizing

internal enum PresentationSizingOption: String, Enumerable {
  case automatic
  case fitted
  case form
  case page
}

internal struct PresentationSizingFittedAxes: Record {
  @Field var horizontal: Bool = false
  @Field var vertical: Bool = false
}

internal struct PresentationSizingModifier: ViewModifier, Record {
  @Field var sizing: PresentationSizingOption = .automatic
  @Field var fitted: PresentationSizingFittedAxes?

  func body(content: Content) -> some View {
    if #available(iOS 18.0, tvOS 18.0, macOS 15.0, *) {
      switch sizing {
      case .automatic:
        applySizing(content, .automatic)
      case .fitted:
        applySizing(content, .fitted)
      case .form:
        applySizing(content, .form)
      case .page:
        applySizing(content, .page)
      }
    } else {
      content
    }
  }

  @available(iOS 18.0, tvOS 18.0, macOS 15.0, *)
  @ViewBuilder
  private func applySizing(_ content: Content, _ sizing: some PresentationSizing) -> some View {
    if let fitted {
      content.presentationSizing(sizing.fitted(horizontal: fitted.horizontal, vertical: fitted.vertical))
    } else {
      content.presentationSizing(sizing)
    }
  }
}