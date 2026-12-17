import * as AppIntents from 'expo-app-intents';

import { getNotes, notesToEntityCatalog } from './AppIntentsStore';

let syncQueue: Promise<void> = Promise.resolve();

/**
 * Publishes the notes as the `note` entity catalog. The entity is registered natively with
 * `registerIndexed`, so this also indexes the notes in Spotlight, where Siri finds them.
 */
export function syncNoteCatalogAsync(): Promise<void> {
  if (!AppIntents.isAvailable()) {
    return Promise.resolve();
  }

  // Read once this sync reaches the front of the queue, so a sync that started earlier cannot
  // publish an older list after a later one.
  const sync = async () => {
    await AppIntents.setEntityCatalogAsync('note', notesToEntityCatalog(await getNotes()));
  };
  const result = syncQueue.then(sync, sync);
  syncQueue = result.catch(() => {});
  return result;
}
