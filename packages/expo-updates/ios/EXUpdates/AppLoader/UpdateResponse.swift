// Copyright 2015-present 650 Industries. All rights reserved.

import React

internal enum RemoteUpdateError: Error, Sendable, LocalizedError {
  case directiveParsingError
  case invalidDirectiveType(messageType: String)

  var errorDescription: String? {
    switch self {
    case .directiveParsingError:
      return "Directive JSON could not be parsed"
    case let .invalidDirectiveType(messageType):
      return "Unsupported directive type: \(messageType)"
    }
  }
}

internal final class SigningInfo {
  let easProjectId: String
  let scopeKey: String

  required init(easProjectId: String, scopeKey: String) {
    self.easProjectId = easProjectId
    self.scopeKey = scopeKey
  }
}

@objc(EXUpdatesUpdateDirective)
public class UpdateDirective: NSObject {
  let signingInfo: SigningInfo?

  init(signingInfo: SigningInfo?) {
    self.signingInfo = signingInfo
  }

  /**
   The top-level fields that the Expo Updates protocol defines for a directive. A code signature
   covers the body of a response part but not the name of the part, and `fromJSONData` ignores
   fields it does not read. A signed update manifest that also has `type` and `parameters` fields
   would therefore pass as a signed directive if signed directives could have other fields.
   */
  static let signedDirectiveFields = ["type", "parameters", "extra"]

  /**
   Returns the top-level fields of a directive that a signed directive must not have, sorted.
   */
  static func unexpectedFieldsInSignedDirective(_ jsonData: Data) throws -> [String] {
    guard let json = try JSONSerialization.jsonObject(with: jsonData) as? [String: Any] else {
      throw RemoteUpdateError.directiveParsingError
    }
    return json.keys.filter { !signedDirectiveFields.contains($0) }.sorted()
  }

  static func fromJSONData(_ jsonData: Data) throws -> UpdateDirective {
    let jsonRaw = try JSONSerialization.jsonObject(with: jsonData)
    guard let json = jsonRaw as? [String: Any] else {
      throw RemoteUpdateError.directiveParsingError
    }

    let extraDict: [String: Any]? = json.optionalValue(forKey: "extra")
    let signingInfoDict: [String: Any]? = extraDict?.optionalValue(forKey: "signingInfo")
    let signingInfo = signingInfoDict.let { it in
      SigningInfo(easProjectId: it.requiredValue(forKey: "projectId"), scopeKey: it.requiredValue(forKey: "scopeKey"))
    }

    let messageType: String = json.requiredValue(forKey: "type")

    switch messageType {
    case "noUpdateAvailable":
      return NoUpdateAvailableUpdateDirective(signingInfo: signingInfo)
    case "rollBackToEmbedded":
      let parametersDict: [String: Any] = json.requiredValue(forKey: "parameters")
      let commitTimeString: String = parametersDict.requiredValue(forKey: "commitTime")
      guard let commitTime = RCTConvert.nsDate(commitTimeString) else {
        throw RemoteUpdateError.directiveParsingError
      }
      return RollBackToEmbeddedUpdateDirective(commitTime: commitTime, signingInfo: signingInfo)
    default:
      throw RemoteUpdateError.invalidDirectiveType(messageType: messageType)
    }
  }
}

public final class NoUpdateAvailableUpdateDirective: UpdateDirective {}

@objc(EXUpdatesRollBackToEmbeddedUpdateDirective)
public final class RollBackToEmbeddedUpdateDirective: UpdateDirective {
  let commitTime: Date

  required init(commitTime: Date, signingInfo: SigningInfo?) {
    self.commitTime = commitTime
    super.init(signingInfo: signingInfo)
  }
}

public class UpdateResponsePart {}

public final class DirectiveUpdateResponsePart: UpdateResponsePart {
  let updateDirective: UpdateDirective

  required init(updateDirective: UpdateDirective) {
    self.updateDirective = updateDirective
  }
}

public final class ManifestUpdateResponsePart: UpdateResponsePart {
  public let updateManifest: Update

  public required init(updateManifest: Update) {
    self.updateManifest = updateManifest
  }
}

public final class UpdateResponse {
  public let responseHeaderData: ResponseHeaderData?
  public let manifestUpdateResponsePart: ManifestUpdateResponsePart?
  public let directiveUpdateResponsePart: DirectiveUpdateResponsePart?

  public required init(
    responseHeaderData: ResponseHeaderData?,
    manifestUpdateResponsePart: ManifestUpdateResponsePart?,
    directiveUpdateResponsePart: DirectiveUpdateResponsePart?
  ) {
    self.responseHeaderData = responseHeaderData
    self.manifestUpdateResponsePart = manifestUpdateResponsePart
    self.directiveUpdateResponsePart = directiveUpdateResponsePart
  }
}
