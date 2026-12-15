// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI

/// Hides the effect that the system draws at the top of a scroll view under a bar. Content right
/// below the title bar of the Mac window has no bar over it, and the system still fades its first
/// lines as if the title bar covered them.
struct TopScrollEdgeEffectHidden: ViewModifier {
  var isHidden = true

  func body(content: Content) -> some View {
#if compiler(>=6.2)
    if #available(iOS 26.0, *) {
      content.scrollEdgeEffectHidden(isHidden, for: .top)
    } else {
      content
    }
#else
    content
#endif
  }
}
#endif
