// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct MenuProps {
  var label: String?
  var systemImage: String?
  var hasPrimaryAction: Bool = false
  var onPrimaryAction: () -> Void
}
