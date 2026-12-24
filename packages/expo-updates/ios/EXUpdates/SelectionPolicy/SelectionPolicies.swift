//  Copyright © 2019 650 Industries. All rights reserved.

import Foundation

@objc(EXUpdatesSelectionPolicies)
@objcMembers
public final class SelectionPolicies: NSObject {
  public static func doesUpdate(_ update: Update, matchFilters filters: [String: Any]?) -> Bool {
    guard let filters = filters else {
      return true
    }

    guard let metadata = update.manifest.getMetadata() else {
      return true
    }

    var metadataLCKeys: [String: Any] = [:]
    for key in metadata.keys.sorted() {
      let lowerKey = key.lowercased()
      if metadataLCKeys[lowerKey] == nil || key == lowerKey {
        metadataLCKeys[lowerKey] = metadata[key]
      }
    }

    var passes = true
    for (key, filter) in filters {
      if let filter = filter as? NSObject,
        let valueFromManifest = metadataLCKeys[key.lowercased()] as? NSObject {
        passes = filter.isEqual(valueFromManifest)
      }

      // once an update fails one filter, break early; we don't need to check the rest
      if !passes {
        break
      }
    }

    return passes
  }
}
