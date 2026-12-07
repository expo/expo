import ExpoModulesCore
#if !os(tvOS)
import LocalAuthentication
#endif
import Security

open class SecureStoreModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoSecureStore")

    Constant("AFTER_FIRST_UNLOCK") { SecureStoreAccessible.afterFirstUnlock.rawValue }
    Constant("AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY") { SecureStoreAccessible.afterFirstUnlockThisDeviceOnly.rawValue }
    Constant("ALWAYS") { SecureStoreAccessible.always.rawValue }
    Constant("WHEN_PASSCODE_SET_THIS_DEVICE_ONLY") { SecureStoreAccessible.whenPasscodeSetThisDeviceOnly.rawValue }
    Constant("ALWAYS_THIS_DEVICE_ONLY") { SecureStoreAccessible.alwaysThisDeviceOnly.rawValue }
    Constant("WHEN_UNLOCKED") { SecureStoreAccessible.whenUnlocked.rawValue }
    Constant("WHEN_UNLOCKED_THIS_DEVICE_ONLY") { SecureStoreAccessible.whenUnlockedThisDeviceOnly.rawValue }

    AsyncFunction("getValueWithKeyAsync") { (key: String, options: SecureStoreOptions) -> String? in
      return try get(with: key, options: options)
    }

    Function("getValueWithKeySync") { (key: String, options: SecureStoreOptions) -> String? in
      return try get(with: key, options: options)
    }

    AsyncFunction("setValueWithKeyAsync") { (value: String, key: String, options: SecureStoreOptions) -> Bool in
      guard let key = validate(for: key) else {
        throw InvalidKeyException()
      }

      return try set(value: value, with: key, options: options)
    }

    Function("setValueWithKeySync") {(value: String, key: String, options: SecureStoreOptions) -> Bool in
      guard let key = validate(for: key) else {
        throw InvalidKeyException()
      }

      return try set(value: value, with: key, options: options)
    }

    AsyncFunction("deleteValueWithKeyAsync") { (key: String, options: SecureStoreOptions) in
      // Delete every alias before reporting a failure, so that a failing alias
      // cannot leave the remaining entries behind.
      var statuses = [SecItemDelete(query(with: key, options: options) as CFDictionary)]
      for method in AuthenticationMethod.allCases {
        statuses.append(SecItemDelete(query(with: key, options: options, serviceSuffix: method.serviceSuffix) as CFDictionary))
      }

      if let failure = statuses.first(where: { $0 != errSecSuccess && $0 != errSecItemNotFound }) {
        throw KeyChainException(failure)
      }
    }

    Function("canUseBiometricAuthentication") { () -> Bool in
      return canUseBiometricAuthentication()
    }

    Function("canUseDeviceCredentialsAuthentication") { () -> Bool in
      #if os(tvOS)
      return false
      #else
      var error: NSError?
      return LAContext().canEvaluatePolicy(LAPolicy.deviceOwnerAuthentication, error: &error)
      #endif
    }
  }

  private func get(with key: String, options: SecureStoreOptions) throws -> String? {
    guard let key = validate(for: key) else {
      throw InvalidKeyException()
    }

    for method in AuthenticationMethod.allCases {
      if let item = try searchKeyChain(with: key, options: options, serviceSuffix: method.serviceSuffix) {
        return String(data: item, encoding: .utf8)
      }
    }

    if let legacyItem = try searchKeyChain(with: key, options: options) {
      return String(data: legacyItem, encoding: .utf8)
    }

    return nil
  }

  private func set(value: String, with key: String, options: SecureStoreOptions) throws -> Bool {
    let authenticationMethod = options.requireAuthentication
    var setItemQuery = query(with: key, options: options, serviceSuffix: authenticationMethod.serviceSuffix)

    let valueData = value.data(using: .utf8)
    setItemQuery[kSecValueData as String] = valueData

    let accessibility = attributeWith(options: options)

    if let accessControlFlags = authenticationMethod.accessControlFlags {
      // NSFaceIDUsageDescription is only needed when the authentication prompt can use Face ID.
      // Touch ID and passcode-only devices don't require the plist entry.
      if isFaceIDAvailable() {
        guard Bundle.main.infoDictionary?["NSFaceIDUsageDescription"] is String else {
          throw MissingPlistKeyException()
        }
      }

      setItemQuery[kSecAttrAccessControl as String] = try accessControl(with: accessControlFlags, options: options)
    } else {
      setItemQuery[kSecAttrAccessible as String] = accessibility
    }

    let status = SecItemAdd(setItemQuery as CFDictionary, nil)

    switch status {
    case errSecSuccess:
      SecItemDelete(query(with: key, options: options) as CFDictionary)
      for method in AuthenticationMethod.allCases where method != authenticationMethod {
        SecItemDelete(query(with: key, options: options, serviceSuffix: method.serviceSuffix) as CFDictionary)
      }
      return true
    case errSecDuplicateItem:
      return try update(value: value, with: key, options: options, authenticationMethod: authenticationMethod)
    default:
      throw KeyChainException(status)
    }
  }

  private func update(value: String, with key: String, options: SecureStoreOptions, authenticationMethod: AuthenticationMethod) throws -> Bool {
    var query = query(with: key, options: options, serviceSuffix: authenticationMethod.serviceSuffix)

    let valueData = Data(value.utf8)

    var updateDictionary: [CFString: Any] = [kSecValueData: valueData]

    // Keychain updates keep the existing access settings by default, so include the
    // requested accessibility setting when one is provided.
    if options.keychainAccessible != nil {
      if let accessControlFlags = authenticationMethod.accessControlFlags {
        updateDictionary[kSecAttrAccessControl] = try accessControl(with: accessControlFlags, options: options)
      } else {
        updateDictionary[kSecAttrAccessible] = attributeWith(options: options)
      }
    }

    if let authPrompt = options.authenticationPrompt {
      query[kSecUseOperationPrompt as String] = authPrompt
    }

    let status = SecItemUpdate(query as CFDictionary, updateDictionary as CFDictionary)

    if status == errSecSuccess {
      return true
    }
    throw KeyChainException(status)
  }

  private func searchKeyChain(with key: String, options: SecureStoreOptions, serviceSuffix: String? = nil) throws -> Data? {
    var query = query(with: key, options: options, serviceSuffix: serviceSuffix)

    query[kSecMatchLimit as String] = kSecMatchLimitOne
    query[kSecReturnData as String] = kCFBooleanTrue

    if let authPrompt = options.authenticationPrompt {
      query[kSecUseOperationPrompt as String] = authPrompt
    }

    var item: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &item)

    switch status {
    case errSecSuccess:
      guard let item = item as? Data else {
        return nil
      }
      return item
    case errSecItemNotFound:
      return nil
    default:
      throw KeyChainException(status)
    }
  }

  /**
   Returns the keychain service that stores the items of the given `keychainService` option.
   Expo Go overrides it to keep the items of each project separate.
   */
  open func keychainService(_ keychainService: String) -> String {
    return keychainService
  }

  private func query(with key: String, options: SecureStoreOptions, serviceSuffix: String? = nil) -> [String: Any] {
    var service = keychainService(options.keychainService ?? "app")
    if let serviceSuffix {
      service.append(":\(serviceSuffix)")
    }

    let encodedKey = Data(key.utf8)

    var query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrGeneric as String: encodedKey,
      kSecAttrAccount as String: encodedKey
    ]

    if let accessGroup = options.accessGroup {
      query[kSecAttrAccessGroup as String] = accessGroup
    }

    return query
  }

  private func attributeWith(options: SecureStoreOptions) -> CFString {
    switch options.keychainAccessible ?? .whenUnlocked {
    case .afterFirstUnlock:
      return kSecAttrAccessibleAfterFirstUnlock
    case .afterFirstUnlockThisDeviceOnly:
      return kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    case .always:
      return kSecAttrAccessibleAlways
    case .whenPasscodeSetThisDeviceOnly:
      return kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly
    case .whenUnlocked:
      return kSecAttrAccessibleWhenUnlocked
    case .alwaysThisDeviceOnly:
      return kSecAttrAccessibleAlwaysThisDeviceOnly
    case .whenUnlockedThisDeviceOnly:
      return kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    }
  }

  private func accessControl(with flags: SecAccessControlCreateFlags, options: SecureStoreOptions) throws -> SecAccessControl {
    var error: Unmanaged<CFError>?
    guard let accessControl = SecAccessControlCreateWithFlags(
      kCFAllocatorDefault,
      attributeWith(options: options),
      flags,
      &error
    ) else {
      let errorCode = error.map { CFErrorGetCode($0.takeRetainedValue()) }
      throw SecAccessControlError(errorCode)
    }
    return accessControl
  }

  private func validate(for key: String) -> String? {
    let trimmedKey = key.trimmingCharacters(in: .whitespaces)
    if trimmedKey.isEmpty {
      return nil
    }
    return key
  }

  private func isFaceIDAvailable() -> Bool {
    #if os(tvOS)
    return false
    #else
    let context = LAContext()
    var error: NSError?
    // biometryType is only valid after calling canEvaluatePolicy, even if the evaluation fails.
    _ = context.canEvaluatePolicy(LAPolicy.deviceOwnerAuthenticationWithBiometrics, error: &error)
    return context.biometryType == .faceID
    #endif
  }

  private func canUseBiometricAuthentication() -> Bool {
    #if os(tvOS)
    return false
    #else
    return LAContext().canEvaluatePolicy(
      LAPolicy.deviceOwnerAuthenticationWithBiometrics,
      error: nil
    )
    #endif
  }
}
