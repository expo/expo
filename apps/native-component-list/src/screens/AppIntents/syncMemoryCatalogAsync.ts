import * as AppIntents from 'expo-app-intents';

import { getMemories, memoriesToEntityCatalog } from './AppIntentsStore';

let syncQueue: Promise<void> = Promise.resolve();

/**
 * Publishes the memories as the `memory` entity catalog. The entity is registered natively with
 * `registerIndexed`, so this also indexes the memories in Spotlight, where Siri finds them.
 */
export function syncMemoryCatalogAsync(): Promise<void> {
  if (!AppIntents.isAvailable()) {
    return Promise.resolve();
  }

  // Read once this sync reaches the front of the queue, so a sync that started earlier cannot
  // publish an older list after a later one.
  const sync = async () => {
    await AppIntents.setEntityCatalogAsync('memory', memoriesToEntityCatalog(await getMemories()));
  };
  const result = syncQueue.then(sync, sync);
  syncQueue = result.catch(() => {});
  return result;
}
