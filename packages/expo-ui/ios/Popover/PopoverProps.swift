import ExpoModulesCore
import SwiftUI

@ViewProps(extending: ExpoUIViewProps.self)
public struct PopoverViewProps {
  var isPresented: Bool = false
  var onIsPresentedChange: (IsPresentedChangeEvent) -> Void
  var attachmentAnchor: PopoverAttachmentAnchorOption?
  var arrowEdge: PopoverArrowEdgeOption?
}

internal enum PopoverAttachmentAnchorOption: String, Enumerable {
  case top
  case center
  case bottom
  case leading
  case trailing

  var anchor: PopoverAttachmentAnchor {
    switch self {
    case .top:
      return .point(.top)
    case .center:
      return .point(.center)
    case .bottom:
      return .point(.bottom)
    case .leading:
      return .point(.leading)
    case .trailing:
      return .point(.trailing)
    }
  }
}

internal enum PopoverArrowEdgeOption: String, Enumerable {
  case top
  case bottom
  case leading
  case trailing
  case none

  var edge: Edge? {
    switch self {
    case .top:
      return .top
    case .bottom:
      return .bottom
    case .leading:
      return .leading
    case .trailing:
      return .trailing
    case .none:
      return nil
    }
  }
}
