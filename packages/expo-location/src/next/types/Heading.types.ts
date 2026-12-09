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

/**
 * Initial settings of a heading watcher. Each one has a `with*` setter on the handle for later
 * changes.
 */
export type HeadingWatchOptions = {
  /**
   * The smallest change of the magnetic heading, in degrees, that delivers a new value. `0`
   * delivers every reading.
   * @default 1
   */
  filter?: number;
  /**
   * Whether the watcher may use location to fill `trueHeading`. See
   * `HeadingWatchHandle.withTrueHeading` for what it does and what it needs.
   * @default true
   */
  trueHeading?: boolean;
};

export type WatchHeadingParams = HeadingWatchOptions & {
  onHeading: (heading: Heading) => void;
  /**
   * Called when the heading source reports an error. The watcher stops and needs `resume()` or
   * `restart()`.
   */
  onError?: (error: HeadingWatchError) => void;
};
