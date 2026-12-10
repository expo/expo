import type { LoaderResult } from './LoaderClient';

/**
 * A stored loader read. React `use()` reads `status` to return `value` or throw `reason` without
 * suspending, and it needs the same promise each time it renders a component again.
 */
export type LoaderEntry<T = unknown> = Promise<T> & {
  status: 'pending' | 'fulfilled' | 'rejected';
  value?: T;
  reason?: unknown;
};

/**
 * Stores pending and settled loader reads for React Suspense.
 *
 * Disposal marks an entry reclaimable, teardown confirms its removal, and a replacement written
 * between them cancels reclamation.
 */
export class LoaderSuspenseStore {
  private entries = new Map<string, LoaderEntry>();
  private reclaim = new Set<string>();

  get<T = unknown>(key: string): LoaderEntry<T> | undefined {
    // The store does not record the data type of an entry, so the caller supplies it.
    return this.entries.get(key) as LoaderEntry<T> | undefined;
  }

  /** Stores a pending read as it is, and a settled result as a promise that is already settled. */
  set(key: string, entry: LoaderEntry | LoaderResult) {
    this.reclaim.delete(key);
    this.entries.set(key, entry instanceof Promise ? entry : createSettledEntry(entry));
  }

  seed(key: string, data: unknown) {
    if (!this.entries.has(key)) {
      this.set(key, { data });
    }
  }

  clear(key: string) {
    this.reclaim.delete(key);
    this.entries.delete(key);
  }

  dispose(key: string) {
    this.reclaim.add(key);
  }

  teardown(key: string) {
    if (this.reclaim.delete(key)) {
      this.entries.delete(key);
    }
  }

  retain(livePaths: ReadonlySet<string>) {
    for (const path of this.entries.keys()) {
      if (!livePaths.has(path)) {
        this.clear(path);
      }
    }
  }

  reset() {
    this.entries.clear();
    this.reclaim.clear();
  }
}

function createSettledEntry(result: LoaderResult): LoaderEntry {
  // The casts add the `use()` fields, which the assignments after them fill in.
  if ('error' in result) {
    const entry = Promise.reject(result.error) as LoaderEntry;
    // A reader gets the error from `use()`, so this rejection is not unhandled.
    entry.catch(() => {});
    entry.status = 'rejected';
    entry.reason = result.error;
    return entry;
  }
  const entry = Promise.resolve(result.data) as LoaderEntry;
  entry.status = 'fulfilled';
  entry.value = result.data;
  return entry;
}
