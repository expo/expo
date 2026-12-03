// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesCore
import ExpoSecureStore

/**
 Stores the keychain items of each project under its own keychain service.
 */
final class ExpoGoSecureStoreModule: SecureStoreModule {
  private let scopePrefix: String

  // swiftlint:disable:next unavailable_function
  required init(appContext: AppContext) {
    fatalError("Initializer not implemented, use init(appContext:scopeKey:) instead")
  }

  init(appContext: AppContext, scopeKey: String) {
    // Base64 has no `:`, so the prefix of one project is never the start of the prefix of another project.
    self.scopePrefix = Data(scopeKey.utf8).base64EncodedString() + ":"
    super.init(appContext: appContext)
  }

  override func keychainService(_ keychainService: String) -> String {
    return scopePrefix + keychainService
  }
}
