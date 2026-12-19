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

type NativeTask = { id: string; notification: Notification; done: boolean };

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
  presented = new Map<string, NotificationBehavior | 'timeout'>();

  constructor() {
    nativeModule.handleNotificationAsync.mockImplementation(
      async (key: string, behavior: NotificationBehavior) => {
        const task =
          this.tasks.get(key) ?? [...this.tasks.values()].find((task) => task.id === key);
        if (!task || task.done) {
          throw new Error(`Notification ${key} has already been handled.`);
        }
        this.finish(task, behavior);
      }
    );
  }

  receive(taskId: string, id: string, title: string) {
    const notification = {
      date: 0,
      request: { identifier: id, content: { title }, trigger: null },
    } as unknown as Notification;
    this.tasks.set(taskId, { id, notification, done: false });
    nativeModule.emit('onHandleNotification', { id, taskId, notification });
  }

  timeout(taskId: string) {
    const task = this.tasks.get(taskId)!;
    nativeModule.emit('onHandleNotificationTimeout', {
      id: task.id,
      taskId,
      notification: task.notification,
    });
    this.finish(task, 'timeout');
  }

  private finish(task: NativeTask, behavior: NotificationBehavior | 'timeout') {
    task.done = true;
    const taskId = [...this.tasks.entries()].find(([, value]) => value === task)![0];
    this.presented.set(taskId, behavior);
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
const hideBehavior: NotificationBehavior = {
  shouldShowBanner: false,
  shouldShowList: false,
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

  native.receive('task-1', 'notification-1', 'A');
  native.timeout('task-1');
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
  native.receive('task-1', 'notification-1', 'A');
  setNotificationHandler(secondHandler);
  native.timeout('task-1');
  answer.resolve(showBehavior);
  await flushPromises();

  expect(secondHandler.handleError).not.toHaveBeenCalled();
  expect(firstHandler.handleError).toHaveBeenCalledTimes(1);
  expect(firstHandler.handleError.mock.calls[0][1]).toBeInstanceOf(NotificationTimeoutError);
});

it('applies each behavior to its own notification when two notifications have the same identifier', async () => {
  const native = new FakeNativeTasks();
  const answers = { A: deferred<NotificationBehavior>(), B: deferred<NotificationBehavior>() };
  setNotificationHandler({
    handleNotification: (notification) =>
      answers[notification.request.content.title as 'A' | 'B'].promise,
  });

  native.receive('task-1', 'same-id', 'A');
  native.receive('task-2', 'same-id', 'B');
  answers.B.resolve(hideBehavior);
  await flushPromises();
  answers.A.resolve(showBehavior);
  await flushPromises();

  expect(native.presented.get('task-1')).toEqual(showBehavior);
  expect(native.presented.get('task-2')).toEqual(hideBehavior);
});
