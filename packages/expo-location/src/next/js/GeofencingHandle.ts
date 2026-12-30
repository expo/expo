import { NativeGeofencingHandle } from '../native';
import type { NativeGeofencingHandleClass } from '../native';
import type { GeofencingRegion, GeofencingEvent, GeofencingTaskOptions } from '../types';
import { requireTaskManager } from './requireTaskManager';

const DEFAULT_GEOFENCING_TASK_NAME = 'ExpoLocationGeofencing';

/**
 * Starts and stops the monitoring of regions for the task defined with `defineGeofencingTask`.
 * The monitoring is registered with the system, so it outlives the JS context and the app process.
 *
 * Requires the background permission. On Android, it also requires the precise location and
 * Google Play services; the Android provider cannot monitor regions. On iOS, it does not need the
 * `location` background mode.
 *
 * See [Monitor regions](#monitor-regions).
 */
export class GeofencingHandle {
  private readonly nativeHandle: NativeGeofencingHandleClass;

  /**
   * @param taskName The task that receives the events. Must match the name passed to
   * `defineGeofencingTask`; both default to the same name. ASCII letters and digits only.
   */
  constructor(taskName: string = DEFAULT_GEOFENCING_TASK_NAME) {
    this.nativeHandle = new NativeGeofencingHandle(taskName);
  }

  /**
   * Registers the monitoring with the system and starts delivering events for `regions` to the
   * task. Calling it again replaces the monitored regions.
   *
   * @param regions The regions to monitor. Each needs a non-empty identifier, unique within the
   *   call, and a radius greater than `0` meters.
   * @throws When location services are off.
   * @throws When the background permission is not granted.
   * @throws When the task name or a region is invalid.
   * @throws On Android, when the precise location is not granted.
   * @throws On Android, when the selected provider cannot monitor regions.
   * @throws On Android, when `regions` has more than 100 entries. On iOS, more than 20 regions per
   *   app do not make `start` throw: the task's `onError` receives the error and no region delivers
   *   events.
   */
  start(regions: GeofencingRegion[]): Promise<void> {
    return this.nativeHandle.start(regions);
  }

  /**
   * Unregisters the monitoring. Events stop arriving and the app is no longer relaunched for them.
   */
  stop(): Promise<void> {
    return this.nativeHandle.stop();
  }

  /**
   * Checks whether the monitoring is registered with the system. It stays registered across app
   * restarts, so check it on launch before calling `start()` again.
   */
  hasStarted(): Promise<boolean> {
    return this.nativeHandle.hasStarted();
  }
}

/**
 * Defines the task that receives the events started with `GeofencingHandle`.
 * Wraps `TaskManager.defineTask`, so call it in the global scope of a module imported at startup.
 * See [Monitor regions](#monitor-regions).
 *
 * @param options The task name and the callbacks for events and errors.
 */
export function defineGeofencingTask({
  taskName = DEFAULT_GEOFENCING_TASK_NAME,
  onEvent,
  onError,
}: GeofencingTaskOptions): void {
  requireTaskManager('defineGeofencingTask').defineTask<GeofencingEvent>(
    taskName,
    async ({ data, error }) => {
      if (error) {
        onError?.(error);
        return;
      }
      onEvent(data);
    }
  );
}
