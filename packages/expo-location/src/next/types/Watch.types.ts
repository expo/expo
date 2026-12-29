/**
 * The reason a watcher stopped delivering updates.
 */
export type WatchError = {
  /**
   * A stable identifier of the failure, for branching in code.
   */
  code: string;
  /**
   * A description of the failure, for logs and error screens.
   */
  message: string;
};

/**
 * One event from a native watcher: a value or an error, never both.
 */
export type WatchUpdate<Data> = { data: Data; error: null } | { data: null; error: WatchError };

/**
 * A snapshot of a watcher's flags, returned by `status()`.
 */
export type WatchStatus = {
  /**
   * Whether the watcher is subscribed to its source. On Android, this does not mean updates are
   * arriving. Check `canDeliverUpdates` for that.
   */
  isSubscribed: boolean;
  /**
   * Whether the watcher can deliver updates. For positions, `false` while no system provider
   * matches the request, or while Google Play services reports location unavailable; it turns
   * `true` again on its own when location becomes available. For headings, `false` when the
   * device has no rotation vector sensor.
   *
   * @platform android
   */
  canDeliverUpdates?: boolean;
  /**
   * Whether the handle can still be brought back to sending. False only once released.
   */
  isHandleAlive: boolean;
  /**
   * Whether delivery has been started. On Android, it is `true` while at least one listener is
   * attached.
   */
  isStarted: boolean;
  /**
   * Whether `pause()` was called and `resume()` was not called yet.
   */
  isPaused: boolean;
  /**
   * Whether the watcher is allowed to run. `true` while the app is in the foreground or the
   * background session is promoted, and always `true` on Android 7 and earlier, where no service is
   * needed.
   *
   * @platform android
   */
  areUpdatesAllowed?: boolean;
  /**
   * Whether the app is in the foreground, as the module last saw it. On Android, the watcher holds
   * the system request or the sensor only while it is `true` or while a location foreground service
   * is running. On iOS, it only reports the state and does not change what the watcher does.
   */
  isInForeground: boolean;
};
