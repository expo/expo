import type { EventSubscription } from 'expo';
import { Platform } from 'react-native';

import ExpoWidgetsModule from './ExpoWidgets';
import type {
  ExpoWidgetsEvents,
  LiveActivityComponent,
  LiveActivityDismissalPolicy,
  LiveActivityStartOptions,
  LiveActivityState,
  LiveActivityStateEvent,
  LiveActivityUpdateOptions,
  NativeLiveActivity,
  NativeLiveActivityFactory,
  NativeWidgetObject,
  PushTokenEvent,
  WidgetConfigurationEnum,
  WidgetEnvironment,
  WidgetTimelineEntry,
} from './Widgets.types';

/**
 * Represents a widget instance. Provides methods to manage the widget's timeline.
 */
export class Widget<
  PropsType extends object = object,
  ConfigurationType extends object | undefined = undefined,
> {
  /** @hidden */
  private nativeWidgetObject: NativeWidgetObject;
  constructor(
    name: string,
    layout: (
      props: PropsType,
      environment: WidgetEnvironment<ConfigurationType>
    ) => React.JSX.Element,
    initialProps?: PropsType
  ) {
    this.nativeWidgetObject = new ExpoWidgetsModule.Widget(
      name,
      layout as unknown as string,
      initialProps
    );
  }

  /**
   * Force reloads the widget, causing it to refresh its content and timeline.
   */
  reload() {
    this.nativeWidgetObject.reload();
  }

  /**
   * Schedules a series of updates for the widget's content and reloads the widget.
   * @param entries Timeline entries, each specifying a date and the props to display at that time.
   * @platform ios
   */
  updateTimeline(entries: WidgetTimelineEntry<PropsType>[]) {
    if (Platform.OS === 'android') {
      return;
    }
    this.nativeWidgetObject.updateTimeline(
      entries.map((entry) => ({ timestamp: entry.date.getTime(), props: entry.props }))
    );
  }

  /**
   * Sets the widget's content to the given props immediately, without scheduling a timeline.
   * @param props The properties to display in the widget.
   */
  updateSnapshot(props: PropsType) {
    if (Platform.OS === 'android') {
      this.nativeWidgetObject.updateSnapshot(props as Record<string, any>);
    } else {
      this.nativeWidgetObject.updateTimeline([{ timestamp: Date.now(), props }]);
    }
  }

  /**
   * Returns the current timeline entries for the widget, including past and future entries.
   * @platform ios
   */
  async getTimeline(): Promise<WidgetTimelineEntry<PropsType>[]> {
    return (await this.nativeWidgetObject.getTimeline()).map((entry) => ({
      date: new Date(entry.timestamp),
      props: entry.props as PropsType,
    }));
  }

  /**
   * Replaces the runtime options for a dynamic enum configuration parameter.
   * The app config values remain the fallback when no runtime options are set.
   * @platform ios
   */
  setConfigurationParameterEnum(
    parameterName: keyof ConfigurationType & string,
    options?: WidgetConfigurationEnum[]
  ) {
    this.nativeWidgetObject.setConfigurationParameterEnum(parameterName, options);
  }
}

/**
 * Represents a Live Activity instance. Provides methods to update its content and end it.
 * @platform ios
 */
export class LiveActivity<T extends object = object> {
  /** @hidden */
  private nativeLiveActivity: NativeLiveActivity;
  constructor(nativeLiveActivity: NativeLiveActivity) {
    this.nativeLiveActivity = nativeLiveActivity;
  }

  /**
   * Returns the stable ActivityKit identifier for this Live Activity.
   * @platform ios
   */
  getId(): string {
    return this.nativeLiveActivity.getId();
  }

  /**
   * Returns the current state of this Live Activity.
   * Throws if ActivityKit no longer returns the activity.
   * @platform ios
   */
  getState(): LiveActivityState {
    return this.nativeLiveActivity.getState();
  }

  /**
   * Returns the current props of this Live Activity. If a push-to-start notification set `props`
   * in `attributes`, the result includes them, and the content-state props override the same keys.
   * Throws if ActivityKit no longer returns the activity.
   * @platform ios
   */
  getProps(): T {
    return this.nativeLiveActivity.getProps() as T;
  }

  /**
   * Updates the Live Activity's content. The UI reflects the new properties immediately.
   * @param props The updated content properties.
   * @param options Options for updating the content's stale date, relevance score, and content date.
   * @platform ios
   */
  update(props: T, options?: LiveActivityUpdateOptions): Promise<void>;
  /**
   * @deprecated Use `update(props, options)` instead.
   * @platform ios
   */
  update(props: T, staleDate?: Date): Promise<void>;
  update(props: T, optionsOrDate?: LiveActivityUpdateOptions | Date): Promise<void> {
    const options =
      optionsOrDate && 'getTime' in optionsOrDate ? { staleDate: optionsOrDate } : optionsOrDate;
    return this.nativeLiveActivity.update(JSON.stringify(props), {
      ...options,
      staleDate: options?.staleDate?.getTime(),
      contentDate: options?.contentDate?.getTime(),
    });
  }

  /**
   * Ends the Live Activity.
   * @param dismissalPolicy Controls when the Live Activity is removed from the Lock Screen after ending.
   * Can be `'default'`, `'immediate'`, or `after(date)`.
   * @param props Final content properties to update after the activity ends.
   * @param contentDate The time the data in the payload was generated. If this is older than a previous update or push payload, the system ignores this update.
   * @platform ios
   */
  end(dismissalPolicy?: LiveActivityDismissalPolicy, props?: T, contentDate?: Date): Promise<void> {
    const serializedProps = props ? JSON.stringify(props) : undefined;
    if (
      typeof dismissalPolicy === 'object' &&
      dismissalPolicy !== null &&
      'after' in dismissalPolicy
    ) {
      return this.nativeLiveActivity.end(
        'after',
        dismissalPolicy.after?.getTime(),
        serializedProps,
        contentDate?.getTime()
      );
    }
    return this.nativeLiveActivity.end(
      dismissalPolicy,
      undefined,
      serializedProps,
      contentDate?.getTime()
    );
  }

  /**
   * Returns the push token for this Live Activity, used to send push notification updates via APNs.
   * Returns `null` if push notifications are not enabled or the token is not yet available.
   * @platform ios
   */
  getPushToken(): Promise<string | null> {
    return this.nativeLiveActivity.getPushToken();
  }

  /**
   * Adds a listener for push token update events on this Live Activity instance.
   * The token can be used to send content updates to this specific activity via APNs.
   * @param listener Callback invoked when a new push token is available.
   * @returns An event subscription that can be used to remove the listener.
   * @platform ios
   */
  addPushTokenListener(listener: (event: PushTokenEvent) => void): EventSubscription {
    return this.nativeLiveActivity.addListener('onExpoWidgetsTokenReceived', listener);
  }

  /**
   * Adds a listener for state changes of this Live Activity, for example when the user dismisses it.
   * The listener receives events only while your app runs.
   * @param listener Callback invoked when the state changes.
   * @returns An event subscription that can be used to remove the listener.
   * @platform ios
   */
  addStateListener(listener: (event: LiveActivityStateEvent) => void): EventSubscription {
    return this.nativeLiveActivity.addListener('onExpoWidgetsLiveActivityStateChanged', listener);
  }
}

/**
 * Manages Live Activity instances of a specific type. It starts or schedules activities and
 * retrieves their instances.
 * @platform ios
 */
export class LiveActivityFactory<T extends object = object> {
  /** @hidden */
  private nativeLiveActivityFactory: NativeLiveActivityFactory;
  /** @hidden */
  private name: string;
  constructor(name: string, layout: LiveActivityComponent<T>) {
    this.name = name;
    this.nativeLiveActivityFactory = new ExpoWidgetsModule.LiveActivityFactory(
      name,
      layout as unknown as string
    );
  }

  /**
   * Starts a new Live Activity with the given properties.
   * @param props The initial content properties for the Live Activity.
   * @param options Options for starting the Live Activity.
   * @returns The new Live Activity instance.
   * @platform ios
   */
  start(props: T, options?: LiveActivityStartOptions): LiveActivity<T>;
  /**
   * @deprecated Use `start(props, options)` instead.
   * @platform ios
   */
  start(props: T, url?: string, staleDate?: Date): LiveActivity<T>;
  start(props: T, optionsOrUrl?: LiveActivityStartOptions | string, staleDate?: Date) {
    const options: LiveActivityStartOptions =
      typeof optionsOrUrl === 'object' && optionsOrUrl !== null
        ? optionsOrUrl
        : { url: optionsOrUrl, staleDate };
    return new LiveActivity<T>(
      this.nativeLiveActivityFactory.start(JSON.stringify(props), {
        ...options,
        staleDate: options.staleDate?.getTime(),
        schedule: options.schedule && {
          ...options.schedule,
          startDate: options.schedule.startDate.getTime(),
        },
      })
    );
  }

  /**
   * Returns all instances of this Live Activity type that ActivityKit still tracks, including ended activities.
   * Use `getState()` to filter by state, and `end('immediate')` to dismiss an ended activity from the Lock Screen.
   * @platform ios
   */
  getInstances() {
    return this.nativeLiveActivityFactory
      .getInstances()
      .map((instance) => new LiveActivity<T>(instance));
  }

  /**
   * Adds a listener for starts of this Live Activity type. The listener receives activities that
   * your app starts with `start()` and activities that a push-to-start notification starts.
   * The listener receives events only while your app runs, so also call `getInstances()` when your app launches.
   * @param listener Callback invoked with the new Live Activity.
   * @returns An event subscription that can be used to remove the listener.
   * @platform ios
   */
  addStartListener(listener: (activity: LiveActivity<T>) => void): EventSubscription {
    return ExpoWidgetsModule.addListener('onExpoWidgetsLiveActivityStarted', (event) => {
      if (event.name !== this.name) {
        return;
      }
      const activity = this.getInstances().find(
        (instance) => instance.getId() === event.activityId
      );
      if (activity) {
        listener(activity);
      }
    });
  }
}

/**
 * Creates a dismissal policy that removes the Live Activity at the specified time within a four-hour window.
 * @param date The date after which the Live Activity should be removed from the Lock Screen.
 * @hidden
 */
export function after(date: Date): { after: Date } {
  return { after: date };
}

/**
 * Creates a Widget instance.
 * @param name The widget name. Must match the `'name'` field in your widget configuration in the app config.
 * @param widget The widget component, marked with the `'widget'` directive.
 * @param initialProps The initial properties to display before the widget timeline is updated.
 */
export function createWidget<
  PropsType extends object = object,
  ConfigurationType extends object | undefined = undefined,
>(
  name: string,
  widget: (props: PropsType, context: WidgetEnvironment<ConfigurationType>) => React.JSX.Element,
  initialProps?: PropsType
): Widget<PropsType, ConfigurationType> {
  return new Widget<PropsType, ConfigurationType>(name, widget, initialProps);
}

/**
 * Creates a Live Activity Factory for managing Live Activities of a specific type.
 * @param name The Live Activity name. Must match the `'name'` field in your widget configuration in the app config.
 * @param liveActivity The Live Activity component, marked with the `'widget'` directive.
 * @platform ios
 */
export function createLiveActivity<T extends object = object>(
  name: string,
  liveActivity: LiveActivityComponent<T>
): LiveActivityFactory<T> {
  return new LiveActivityFactory<T>(name, liveActivity);
}

/**
 * Adds a listener for widget interaction events (for example, button taps).
 * @param listener Callback function to handle user interaction events.
 * @return An event subscription that can be used to remove the listener.
 */
export function addUserInteractionListener(
  listener: ExpoWidgetsEvents['onExpoWidgetsUserInteraction']
): EventSubscription {
  return ExpoWidgetsModule.addListener('onExpoWidgetsUserInteraction', listener);
}

/**
 * Adds a listener for push-to-start token events.
 * This token can be used to start live activities remotely via APNs.
 * @param listener Callback function to handle push-to-start token events.
 * @return An event subscription that can be used to remove the listener.
 * @platform ios
 */
export function addPushToStartTokenListener(
  listener: ExpoWidgetsEvents['onExpoWidgetsPushToStartTokenReceived']
): EventSubscription {
  return ExpoWidgetsModule.addListener('onExpoWidgetsPushToStartTokenReceived', listener);
}

/**
 * Returns whether the user allows this app to start Live Activities (Settings > Live Activities).
 * Read it again before each `start()`, because the user can change it while the app is running.
 * Use `addActivitiesEnabledListener()` to learn when it changes.
 * Always `false` on Android and web.
 * @platform ios
 */
export function areActivitiesEnabled(): boolean {
  if (Platform.OS !== 'ios') {
    return false;
  }
  return ExpoWidgetsModule.areActivitiesEnabled();
}

/**
 * Adds a listener that is called when the user allows or disallows Live Activities for the app
 * (Settings > Live Activities). The listener receives events only while your app runs, so also
 * call `areActivitiesEnabled()` when your app launches or returns to the foreground.
 * @param listener Callback invoked with the new value.
 * @return An event subscription that can be used to remove the listener.
 * @platform ios
 */
export function addActivitiesEnabledListener(
  listener: ExpoWidgetsEvents['onExpoWidgetsActivitiesEnabledChanged']
): EventSubscription {
  return ExpoWidgetsModule.addListener('onExpoWidgetsActivitiesEnabledChanged', listener);
}

/**
 * A directory that can be used to store shared images for widgets.
 * The contents of this directory are accessible by both the main app and widgets.
 */
export const widgetsDirectory = ExpoWidgetsModule.widgetsDirectory;
