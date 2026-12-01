import type { WatchError, WatchStatus, WatchUpdate } from './Watch.types';

export type Heading = {
  trueHeading: number | null;
  magneticHeading: number;
  accuracy: number | null;
  timestamp: number;
};

export type HeadingWatchError = WatchError;

export type HeadingUpdate = WatchUpdate<Heading>;

/**
 * A snapshot of the heading watcher's flags, returned by `status()`.
 */
export type HeadingWatchStatus = WatchStatus;

export type WatchHeadingParams = {
  filter?: number;
  onHeading: (heading: Heading) => void;
  /**
   * Called when the heading source reports an error. On iOS, the watcher stops and needs
   * `resume()` or `restart()`. On Android, the error reports an unreliable sensor and headings
   * keep arriving.
   */
  onError?: (error: HeadingWatchError) => void;
};
