import type { EventSubscription } from 'expo';

import type {
  CustomNotificationUpdateOptions,
  NativeCustomNotification,
  NativeCustomNotificationFactory,
} from './CustomNotifications.types';
import type {
  ExpoTimelineEntry,
  ExpoWidgetsEvents,
  NativeLiveActivity,
  NativeLiveActivityFactory,
  NativeLiveActivityStartOptions,
  NativeLiveActivityUpdateOptions,
  NativeWidgetObject,
  WidgetConfigurationEnum,
} from './Widgets.types';

const noopSubscription: EventSubscription = { remove() {} };

class WidgetStub {
  // eslint-disable-next-line @typescript-eslint/no-useless-constructor
  constructor(_name: string, _layout: string, _initialProps?: Record<string, any>) {}
  reload(): void {}
  updateSnapshot(_props: Record<string, any>): void {}
  updateTimeline(_entries: ExpoTimelineEntry[]): void {}
  async getTimeline(): Promise<ExpoTimelineEntry[]> {
    return [];
  }
  setConfigurationParameterEnum(
    _parameterName: string,
    _options?: WidgetConfigurationEnum[]
  ): void {}
}

class LiveActivityStub {
  getId(): string {
    return '';
  }
  async update(_props: string, _options: NativeLiveActivityUpdateOptions): Promise<void> {}
  async end(
    _dismissalPolicy?: string,
    _afterDate?: number,
    _state?: string,
    _contentDate?: number
  ): Promise<void> {}
  async getPushToken(): Promise<string | null> {
    return null;
  }
  addListener(_eventName: string, _listener: (...args: unknown[]) => void): EventSubscription {
    return noopSubscription;
  }
}

class LiveActivityFactoryStub {
  // eslint-disable-next-line @typescript-eslint/no-useless-constructor
  constructor(_name: string, _layout: string) {}
  start(_props: string, _options: NativeLiveActivityStartOptions): NativeLiveActivity {
    return new LiveActivityStub() as NativeLiveActivity;
  }
  async startAsync(
    _props: string,
    _options: NativeLiveActivityStartOptions
  ): Promise<NativeLiveActivity> {
    return new LiveActivityStub() as NativeLiveActivity;
  }
  getInstances(): NativeLiveActivity[] {
    return [];
  }
}

class CustomNotificationStub {
  getId(): string {
    return '';
  }
  async getProps(): Promise<Record<string, any>> {
    return {};
  }
  async update(
    _props: Record<string, any>,
    _options: CustomNotificationUpdateOptions
  ): Promise<void> {}
  async cancel(): Promise<void> {}
}

class CustomNotificationFactoryStub {
  // eslint-disable-next-line @typescript-eslint/no-useless-constructor
  constructor(_name: string, _layout: string) {}
  async post(
    _id: string,
    _props: Record<string, any>,
    _options: CustomNotificationUpdateOptions
  ): Promise<NativeCustomNotification> {
    return new CustomNotificationStub() as unknown as NativeCustomNotification;
  }
  async get(_id: string): Promise<NativeCustomNotification | null> {
    return null;
  }
  async getActive(): Promise<NativeCustomNotification[]> {
    return [];
  }
  async cancelAll(): Promise<void> {}
}

const ExpoWidgetsModule = {
  widgetsDirectory: '',
  reloadAllWidgets(): void {},
  areActivitiesEnabled(): boolean {
    return false;
  },
  Widget: WidgetStub as typeof NativeWidgetObject,
  LiveActivityFactory: LiveActivityFactoryStub as typeof NativeLiveActivityFactory,
  LiveActivity: LiveActivityStub as typeof NativeLiveActivity,
  CustomNotificationFactory:
    CustomNotificationFactoryStub as typeof NativeCustomNotificationFactory,
  CustomNotification: CustomNotificationStub as typeof NativeCustomNotification,
  addListener<EventName extends keyof ExpoWidgetsEvents>(
    _eventName: EventName,
    _listener: ExpoWidgetsEvents[EventName]
  ): EventSubscription {
    return noopSubscription;
  },
};

export default ExpoWidgetsModule;
