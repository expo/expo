import type { EventSubscription } from 'expo';

import { NativeLocationModuleNext } from '../native';
import type { NativeHeadingWatchHandleClass } from '../native';
import type {
  Heading,
  HeadingWatchError,
  HeadingWatchOptions,
  HeadingWatchStatus,
  WatchHeadingParams,
} from '../types';

export class HeadingWatchHandle {
  private readonly nativeHandle: NativeHeadingWatchHandleClass;

  constructor(options: HeadingWatchOptions = {}) {
    this.nativeHandle = NativeLocationModuleNext.watchHeading(options);
  }

  pause(): void {
    this.nativeHandle.pause();
  }

  resume(): boolean {
    return this.nativeHandle.resume();
  }

  withFilter(degrees: number): this {
    this.nativeHandle.withFilter(degrees);
    return this;
  }

  /**
   * Stages whether the watcher may use location to fill `trueHeading`. It has no effect until
   * `restart()`. With `true`, the watcher reads the device position to find the magnetic
   * declination there, which needs foreground location permission. This helps the watcher report
   * a true heading, but is not required for heading updates and does not guarantee one:
   * `trueHeading` stays `null` until a position is known. With `false`, the watcher does not read
   * the location; `trueHeading` is `null` unless a declination is already known from an earlier
   * read. A new watcher starts with the value given in its options, `true` by default.
   *
   * @return The same handle, for chaining.
   */
  withTrueHeading(enabled: boolean): this {
    this.nativeHandle.withTrueHeading(enabled);
    return this;
  }

  restart(): boolean {
    return this.nativeHandle.restart();
  }

  status(): HeadingWatchStatus {
    return this.nativeHandle.status();
  }

  dispose(): void {
    this.nativeHandle.removeAllListeners('headingChanged');
    this.nativeHandle.release();
  }

  addListener(
    onHeading: (heading: Heading) => void,
    onError?: (error: HeadingWatchError) => void
  ): EventSubscription {
    return this.nativeHandle.addListener('headingChanged', ({ data, error }) => {
      if (error != null) {
        onError?.(error);
        return;
      }
      if (data != null) {
        onHeading(data);
      }
    });
  }
}

export function watchHeading({
  onHeading,
  onError,
  ...options
}: WatchHeadingParams): HeadingWatchHandle {
  const handle = new HeadingWatchHandle(options);
  handle.addListener(onHeading, onError);
  return handle;
}
