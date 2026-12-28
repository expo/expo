import { enablePromiseRejectionTracking } from '../promiseRejectionTracking.native';

describe('enablePromiseRejectionTracking', () => {
  const originalHermesInternal = (globalThis as Record<string, unknown>).HermesInternal;
  const originalErrorUtils = (globalThis as Record<string, unknown>).ErrorUtils;

  afterEach(() => {
    (globalThis as Record<string, unknown>).HermesInternal = originalHermesInternal;
    (globalThis as Record<string, unknown>).ErrorUtils = originalErrorUtils;
  });

  test('reports unhandled rejections through global ErrorUtils', () => {
    let onUnhandled: ((id: number, rejection?: unknown) => void) | undefined;
    const globalHandler = jest.fn();

    (globalThis as Record<string, unknown>).HermesInternal = {
      hasPromise: () => true,
      enablePromiseRejectionTracker: (options: {
        onUnhandled?: (id: number, rejection?: unknown) => void;
      }) => {
        onUnhandled = options.onUnhandled;
      },
    };
    (globalThis as Record<string, unknown>).ErrorUtils = {
      getGlobalHandler: () => globalHandler,
    };

    enablePromiseRejectionTracking();
    expect(onUnhandled).toBeDefined();

    const rejection = new Error('boom');
    onUnhandled!(1, rejection);

    expect(globalHandler).toHaveBeenCalledTimes(1);
    const [reportedError, isFatal] = globalHandler.mock.calls[0];
    expect(reportedError).toBeInstanceOf(Error);
    expect(reportedError.message).toContain('Uncaught (in promise, id: 1)');
    expect(reportedError.cause).toBe(rejection);
    expect(isFatal).toBe(false);
  });
});
