package expo.modules.updates.selectionpolicy

import expo.modules.updates.db.entity.UpdateEntity
import expo.modules.updates.db.enums.UpdateStatus
import org.json.JSONObject

private const val DEFAULT_MAX_UPDATES_TO_KEEP = 2
private const val MIN_MAX_UPDATES_TO_KEEP = 2

/**
 * ReaperSelectionPolicy which chooses which updates to delete taking into account manifest filters
 * originating from the server. If older updates are available, it will choose to keep up to
 * `maxUpdatesToKeep - 1` older updates in addition to the one currently running, preferring
 * launchable updates and then updates that match the same filters if available.
 *
 * Uses `commitTime` to determine ordering of updates.
 *
 * Chooses only to delete updates whose scope matches that of `launchedUpdate`.
 */
class ReaperSelectionPolicyFilterAware @JvmOverloads constructor(
  private val maxUpdatesToKeep: Int = DEFAULT_MAX_UPDATES_TO_KEEP
) : ReaperSelectionPolicy {
  override fun selectUpdatesToDelete(
    updates: List<UpdateEntity>,
    launchedUpdate: UpdateEntity?,
    filters: JSONObject?
  ): List<UpdateEntity> {
    if (launchedUpdate == null) {
      return listOf()
    }
    val updatesToDelete = mutableListOf<UpdateEntity>()
    val olderUpdates = mutableListOf<UpdateEntity>()

    for (update in updates) {
      // ignore any updates whose scopeKey doesn't match that of the launched update
      if (update.scopeKey != launchedUpdate.scopeKey) {
        continue
      }
      if (update.commitTime.before(launchedUpdate.commitTime)) {
        updatesToDelete.add(update)
        olderUpdates.add(update)
      }
    }

    val maxOlderUpdatesToKeep = maxUpdatesToKeep - 1
    // Use a set so fallback selection and deletion do not scan all retained updates per candidate.
    val olderUpdatesToKeep = mutableSetOf<UpdateEntity>()
    fun keepNewest(candidates: List<UpdateEntity>) {
      val remainingSlots = maxOlderUpdatesToKeep - olderUpdatesToKeep.size
      if (remainingSlots > 0) {
        olderUpdatesToKeep.addAll(
          candidates
            .filter { !olderUpdatesToKeep.contains(it) }
            .sortedByDescending { it.commitTime }
            .take(remainingSlots)
        )
      }
    }

    // Updates that failed and never launched successfully cannot be launched again. Keep them only
    // in slots left after launchable fallbacks, or error recovery may find no update to fall back to.
    val launchableOlderUpdates = olderUpdates.filter { it.successfulLaunchCount > 0 || it.failedLaunchCount < 1 }
    keepNewest(launchableOlderUpdates.filter { SelectionPolicies.matchesFilters(it, filters) })
    keepNewest(launchableOlderUpdates)
    keepNewest(olderUpdates)
    updatesToDelete.removeAll(olderUpdatesToKeep)

    // don't delete embedded update
    return updatesToDelete.filter { it.status != UpdateStatus.EMBEDDED }
  }

  init {
    if (maxUpdatesToKeep < MIN_MAX_UPDATES_TO_KEEP) {
      throw AssertionError(
        "Cannot initialize ReaperSelectionPolicyFilterAware with maxUpdatesToKeep < $MIN_MAX_UPDATES_TO_KEEP"
      )
    }
  }
}
