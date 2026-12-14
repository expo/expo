import type { WatchError, WatchStatus, WatchUpdate } from './Watch.types';

/**
 * One compass reading, in degrees clockwise from north.
 */
export type Heading = {
  /**
   * The heading relative to true north. `null` until the device position is known.
   */
  trueHeading: number | null;
  /**
   * The heading relative to magnetic north.
   */
  magneticHeading: number;
  /**
   * The expected error of the heading, in degrees. `null` when unknown.
   */
  accuracy: number | null;
  /**
   * When the reading was taken, in milliseconds since the Unix epoch.
   */
  timestamp: number;
};

export type HeadingWatchError = WatchError;

export type HeadingUpdate = WatchUpdate<Heading>;

/**
 * A snapshot of the heading watcher's flags, returned by `status()`.
 */
export type HeadingWatchStatus = WatchStatus;

/**
 * Initial settings of a heading watcher.
 */
export type HeadingWatchOptions = {
  /**
   * The smallest heading change, in degrees, that delivers a new value.
   * @default 1
   */
  filter?: number;
  /**
   * Whether the watcher uses location to report `trueHeading`.
   * @default true
   */
  trueHeading?: boolean;
};

export type WatchHeadingParams = HeadingWatchOptions & {
  onHeading: (heading: Heading) => void;
  /**
   * Called when the watcher stops because of an error.
   */
  onError?: (error: HeadingWatchError) => void;
};
