//  Copyright © 2019 650 Industries. All rights reserved.

import Foundation

/**
 * A LoaderSelectionPolicy which decides whether or not to load an update or directive, taking filters into
 * account. Returns true (should load the update) if we don't have an existing newer update that
 * matches the given manifest filters.
 *
 * Uses `commitTime` to determine ordering of updates.
 */
@objc(EXUpdatesLoaderSelectionPolicyFilterAware)
@objcMembers
public final class LoaderSelectionPolicyFilterAware: NSObject, LoaderSelectionPolicy {
  private let config: UpdatesConfig
  private let ignoredRequestHeaderKeys: Set<String>

  public required convenience init(config: UpdatesConfig) {
    self.init(config: config, ignoredRequestHeaderKeys: [])
  }

  /**
   * The policy leaves out `ignoredRequestHeaderKeys` when it compares the request headers of an update with the
   * configured ones. Use it for headers that have a new value in each request.
   */
  public init(config: UpdatesConfig, ignoredRequestHeaderKeys: Set<String>) {
    self.config = config
    self.ignoredRequestHeaderKeys = ignoredRequestHeaderKeys
  }

  public func shouldLoadNewUpdate(_ newUpdate: Update?, withLaunchedUpdate launchedUpdate: Update?, filters: [String: Any]?) -> Bool {
    guard let newUpdate = newUpdate,
      SelectionPolicies.doesUpdate(newUpdate, matchFilters: filters) else {
      return false
    }

    guard let launchedUpdate = launchedUpdate else {
      return true
    }

    // if the current update doesn't pass the manifest filters
    // we should load the new update no matter the commitTime
    if !SelectionPolicies.doesUpdate(launchedUpdate, matchFilters: filters) {
      return true
    }

    // if new update doesn't match the configured URL, don't load it
    if newUpdate.url != nil && newUpdate.url != config.updateUrl {
      return false
    }

    // if new update doesn't match the configured request headers, don't load it
    if newUpdate.requestHeaders != nil && !hasConfiguredRequestHeaders(newUpdate.requestHeaders) {
      return false
    }

    // if the launched update no longer matches the configured URL, we should load the new update
    if launchedUpdate.url != nil && launchedUpdate.url != config.updateUrl {
      return true
    }

    // if the launched update no longer matches the configured request headers, we should load the new update
    if launchedUpdate.requestHeaders != nil && !hasConfiguredRequestHeaders(launchedUpdate.requestHeaders) {
      return true
    }

    return launchedUpdate.commitTime.compare(newUpdate.commitTime) == .orderedAscending
  }

  public func shouldLoadRollBackToEmbeddedDirective(
    _ directive: RollBackToEmbeddedUpdateDirective,
    withEmbeddedUpdate embeddedUpdate: Update,
    launchedUpdate: Update?,
    filters: [String: Any]?
  ) -> Bool {
    // if the embedded update doesn't match the filters, don't roll back to it (changing the
    // timestamp of it won't change filter validity)
    guard SelectionPolicies.doesUpdate(embeddedUpdate, matchFilters: filters) else {
      return false
    }

    guard let launchedUpdate = launchedUpdate else {
      return true
    }

    // if the current update doesn't pass the manifest filters
    // we should roll back to the embedded update no matter the commitTime
    if !SelectionPolicies.doesUpdate(launchedUpdate, matchFilters: filters) {
      return true
    }

    return launchedUpdate.commitTime.compare(directive.commitTime) == .orderedAscending
  }

  private func hasConfiguredRequestHeaders(_ requestHeaders: [String: String]?) -> Bool {
    return requestHeaders?.filter { !ignoredRequestHeaderKeys.contains($0.key) } ==
      config.requestHeaders.filter { !ignoredRequestHeaderKeys.contains($0.key) }
  }
}
