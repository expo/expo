// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI

extension Image {
  /// An SF Symbol, or a symbol or image from the app's asset catalog when no SF Symbol has that name.
  init(symbol name: String) {
    #if os(macOS)
    let isSystemSymbol = NSImage(systemSymbolName: name, accessibilityDescription: nil) != nil
    #else
    let isSystemSymbol = UIImage(systemName: name) != nil
    #endif
    if isSystemSymbol {
      self.init(systemName: name)
    } else {
      self.init(name)
    }
  }
}

extension Label where Title == Text, Icon == Image {
  init(_ titleKey: LocalizedStringKey, symbol name: String) {
    self.init { Text(titleKey) } icon: { Image(symbol: name) }
  }

  init(_ title: some StringProtocol, symbol name: String) {
    self.init { Text(title) } icon: { Image(symbol: name) }
  }
}
