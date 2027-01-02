import type { Notification, NotificationBehavior } from '../Notifications.types';
import {
  NotificationTimeoutError,
  setNotificationHandler,
  type NotificationHandler,
} from '../NotificationsHandler';
import NotificationsHandlerModule from '../NotificationsHandlerModule';

jest.mock('../NotificationsHandlerModule', () => {
  const listeners = new Map<string, Set<(event: object) => void>>();
  return {
    __esModule: true,
    default: {
      addListener(eventName: string, listener: (event: object) => void) {
        const eventListeners = listeners.get(eventName) ?? new Set();
        listeners.set(eventName, eventListeners);
        eventListeners.add(listener);
        return { remove: () => eventListeners.delete(listener) };
      },
      emit(eventName: string, event: object) {
        listeners.get(eventName)?.forEach((listener) => listener(event));
      },
      handleNotificationAsync: jest.fn(),
    },
  };
});

type NativeTask = { notification: Notification; done: boolean };

const nativeModule = NotificationsHandlerModule as unknown as {
  emit(eventName: string, event: object): void;
  handleNotificationAsync: jest.Mock;
};

/**
 * Stands in for the native tasks: one per received notification, each finished by the
 * behavior from JS or by a timeout, whichever comes first.
 */
class FakeNativeTasks {
  tasks = new Map<string, NativeTask>();

  constructor() {
    nativeModule.handleNotificationAsync.mockImplementation(async (id: string) => {
      const task = this.tasks.get(id);
      if (!task || task.done) {
        throw new Error(`Notification ${id} has already been handled.`);
      }
      task.done = true;
    });
  }

  receive(id: string) {
    const notification = {
      date: 0,
      request: { identifier: id, content: {}, trigger: null },
    } as unknown as Notification;
    this.tasks.set(id, { notification, done: false });
    nativeModule.emit('onHandleNotification', { id, notification });
  }

  timeout(id: string) {
    const task = this.tasks.get(id)!;
    nativeModule.emit('onHandleNotificationTimeout', { id, notification: task.notification });
    task.done = true;
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

const showBehavior: NotificationBehavior = {
  shouldShowBanner: true,
  shouldShowList: true,
  shouldPlaySound: false,
  shouldSetBadge: false,
};

afterEach(() => {
  setNotificationHandler(null);
  nativeModule.handleNotificationAsync.mockReset();
});

it('calls handleError once when the handler answers after the timeout', async () => {
  const native = new FakeNativeTasks();
  const answer = deferred<NotificationBehavior>();
  const handler = {
    handleNotification: () => answer.promise,
    handleSuccess: jest.fn(),
    handleError: jest.fn(),
  } satisfies NotificationHandler;
  setNotificationHandler(handler);

  native.receive('notification-1');
  native.timeout('notification-1');
  answer.resolve(showBehavior);
  await flushPromises();

  expect(handler.handleError).toHaveBeenCalledTimes(1);
  expect(handler.handleError.mock.calls[0][1]).toBeInstanceOf(NotificationTimeoutError);
  expect(handler.handleSuccess).not.toHaveBeenCalled();
});

it('reports the timeout to the handler that received the notification', async () => {
  const native = new FakeNativeTasks();
  const answer = deferred<NotificationBehavior>();
  const firstHandler = {
    handleNotification: () => answer.promise,
    handleError: jest.fn(),
  } satisfies NotificationHandler;
  const secondHandler = {
    handleNotification: async () => showBehavior,
    handleError: jest.fn(),
  } satisfies NotificationHandler;

  setNotificationHandler(firstHandler);
  native.receive('notification-1');
  setNotificationHandler(secondHandler);
  native.timeout('notification-1');
  answer.resolve(showBehavior);
  await flushPromises();

  expect(secondHandler.handleError).not.toHaveBeenCalled();
  expect(firstHandler.handleError).toHaveBeenCalledTimes(1);
  expect(firstHandler.handleError.mock.calls[0][1]).toBeInstanceOf(NotificationTimeoutError);
});
