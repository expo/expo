// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesCore
import SwiftUI

internal enum ScrollTargetBehaviorType: String, Enumerable {
  case paging
  case viewAligned
}

internal enum ScrollTargetLimitBehavior: String, Enumerable {
  case automatic
  case always
  case alwaysByFew
  case alwaysByOne
  case never

  @available(iOS 17.0, tvOS 17.0, macOS 14.0, *)
  var toLimitBehavior: ViewAlignedScrollTargetBehavior.LimitBehavior {
    switch self {
    case .automatic: return .automatic
    case .always: return .always
    case .alwaysByFew, .alwaysByOne:
      if #available(iOS 18.0, tvOS 18.0, macOS 15.0, *) {
        return self == .alwaysByOne ? .alwaysByOne : .alwaysByFew
      }
      return .always
    case .never: return .never
    }
  }
}

internal struct ScrollTargetBehaviorModifier: ViewModifier, Record {
  @Field var behavior: ScrollTargetBehaviorType = .paging
  @Field var limitBehavior: ScrollTargetLimitBehavior = .automatic

  func body(content: Content) -> some View {
    if #available(iOS 17.0, tvOS 17.0, macOS 14.0, *) {
      switch behavior {
      case .viewAligned:
        content.scrollTargetBehavior(.viewAligned(limitBehavior: limitBehavior.toLimitBehavior))
      case .paging:
        content.scrollTargetBehavior(.paging)
      }
    } else {
      content
    }
  }
}
