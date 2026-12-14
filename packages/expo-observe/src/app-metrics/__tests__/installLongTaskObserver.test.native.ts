/* eslint-disable @typescript-eslint/no-require-imports */
export {};

const mockAppMetrics = {
  reportLongTask: jest.fn(),
};
const disconnect = jest.fn();

type EntryListCallback = (list: { getEntries: () => { duration: number }[] }) => void;

let observerCallback: EntryListCallback | undefined;
let observedOptions: unknown[];

class MockPerformanceObserver {
  static supportedEntryTypes = ['mark', 'measure', 'longtask'];

  constructor(callback: EntryListCallback) {
    observerCallback = callback;
  }

  observe(options: unknown) {
    observedOptions.push(options);
  }

  disconnect = disconnect;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.resetModules();
  jest.doMock('../module', () => ({ __esModule: true, default: mockAppMetrics }));
  observerCallback = undefined;
  observedOptions = [];
  MockPerformanceObserver.supportedEntryTypes = ['mark', 'measure', 'longtask'];
  (globalThis as any).PerformanceObserver = MockPerformanceObserver;
});

afterEach(() => {
  delete (globalThis as any).PerformanceObserver;
});

function loadModule() {
  return require('../installLongTaskObserver') as typeof import('../installLongTaskObserver');
}

function emitLongTasks(...durations: number[]) {
  observerCallback!({ getEntries: () => durations.map((duration) => ({ duration })) });
}

describe('setLongTaskThreshold', () => {
  it('observes long task entries after a threshold is set', () => {
    loadModule().setLongTaskThreshold(500);
    expect(observedOptions).toEqual([{ type: 'longtask' }]);
  });

  it('reports a long task over the threshold with its duration', () => {
    loadModule().setLongTaskThreshold(500);
    emitLongTasks(812.4);
    expect(mockAppMetrics.reportLongTask).toHaveBeenCalledTimes(1);
    expect(mockAppMetrics.reportLongTask).toHaveBeenCalledWith(812.4);
  });

  it('does not report a long task at or under the threshold', () => {
    loadModule().setLongTaskThreshold(500);
    emitLongTasks(120, 500);
    expect(mockAppMetrics.reportLongTask).not.toHaveBeenCalled();
  });

  it('installs the observer only once', () => {
    const module = loadModule();
    module.setLongTaskThreshold(500);
    module.setLongTaskThreshold(1000);
    expect(observedOptions).toHaveLength(1);
  });

  it('reports only long tasks over a new threshold', () => {
    const module = loadModule();
    module.setLongTaskThreshold(500);
    module.setLongTaskThreshold(1000);
    emitLongTasks(812, 1200);
    expect(mockAppMetrics.reportLongTask).toHaveBeenCalledTimes(1);
    expect(mockAppMetrics.reportLongTask).toHaveBeenCalledWith(1200);
  });

  it('disconnects the observer when the threshold is cleared and reinstalls it when set', () => {
    const module = loadModule();
    module.setLongTaskThreshold(500);
    const firstObserverCallback = observerCallback;
    module.setLongTaskThreshold(undefined);
    emitLongTasks(10_000);
    expect(mockAppMetrics.reportLongTask).not.toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalledTimes(1);

    module.setLongTaskThreshold(1000);
    expect(observerCallback).not.toBe(firstObserverCallback);
    expect(observedOptions).toHaveLength(2);
    firstObserverCallback!({ getEntries: () => [{ duration: 10_000 }] });
    expect(mockAppMetrics.reportLongTask).not.toHaveBeenCalled();
    emitLongTasks(1200);
    expect(mockAppMetrics.reportLongTask).toHaveBeenCalledWith(1200);
  });

  it.each([0, 1, 50, -1, NaN, Infinity, '500ms', {}])(
    'warns and turns off long task reports for %p',
    (value) => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const module = loadModule();
      module.setLongTaskThreshold(500);
      module.setLongTaskThreshold(value as number);
      emitLongTasks(10_000);
      expect(mockAppMetrics.reportLongTask).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('`longTaskThreshold`'));
      warn.mockRestore();
    }
  );

  it('does nothing when the runtime has no PerformanceObserver', () => {
    delete (globalThis as any).PerformanceObserver;
    expect(() => loadModule().setLongTaskThreshold(500)).not.toThrow();
  });

  it('does nothing when the runtime does not support long task entries', () => {
    MockPerformanceObserver.supportedEntryTypes = ['mark', 'measure'];
    loadModule().setLongTaskThreshold(500);
    expect(observedOptions).toHaveLength(0);
  });
});
