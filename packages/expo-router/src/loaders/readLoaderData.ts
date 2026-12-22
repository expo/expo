import type { LoaderContextValue } from './LoaderContext';
import type { LoaderEntry } from './LoaderSuspenseStore';

type LoaderFetcher<T> = (path: string, requestInit: RequestInit) => Promise<T>;

/**
 * Returns the promise that the store holds for a path, and starts the loader on a miss.
 *
 * The store keeps the promise after it settles, so each read gets the same object until a new result
 * replaces it.
 */
export function readLoaderData<T>(
  { client, store }: LoaderContextValue,
  resolvedPath: string,
  fetcher: LoaderFetcher<T>
): Promise<T> {
  const existing = store.get<T>(resolvedPath);
  if (existing) {
    if (existing.status === 'rejected') {
      queueMicrotask(() => {
        if (store.get(resolvedPath) === existing) {
          store.clear(resolvedPath);
        }
      });
    }
    return existing;
  }

  // The cast adds the `use()` fields, which the lines below and the subscriber fill in.
  const entry = new Promise<T>((resolve, reject) => {
    const unsubscribe = client.subscribeLoader(resolvedPath, (result) => {
      unsubscribe();
      if ('error' in result) {
        entry.status = 'rejected';
        entry.reason = result.error;
        reject(result.error);
      } else {
        entry.status = 'fulfilled';
        // The client does not know the loader's data type; the caller supplies it.
        entry.value = result.data as T;
        resolve(entry.value);
      }
    });
    client.execute(resolvedPath, fetcher);
  }) as LoaderEntry<T>;
  entry.status = 'pending';
  store.set(resolvedPath, entry);
  return entry;
}
