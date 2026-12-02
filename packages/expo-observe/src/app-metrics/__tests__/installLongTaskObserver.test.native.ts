/* eslint-disable @typescript-eslint/no-require-imports */
export {};

const mockAppMetrics = {
  reportLongTask: jest.fn(),
};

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

describe('installLongTaskObserver', () => {
  it('observes long task entries', () => {
    loadModule().installLongTaskObserver();
    expect(observedOptions).toEqual([{ type: 'longtask' }]);
  });

  it('reports a long task over 500 ms with its duration', () => {
    loadModule().installLongTaskObserver();
    emitLongTasks(812.4);
    expect(mockAppMetrics.reportLongTask).toHaveBeenCalledTimes(1);
    expect(mockAppMetrics.reportLongTask).toHaveBeenCalledWith(812.4);
  });

  it('does not report a long task of 500 ms or less', () => {
    loadModule().installLongTaskObserver();
    emitLongTasks(120, 500);
    expect(mockAppMetrics.reportLongTask).not.toHaveBeenCalled();
  });

  it('installs only once', () => {
    const module = loadModule();
    module.installLongTaskObserver();
    module.installLongTaskObserver();
    expect(observedOptions).toHaveLength(1);
  });

  it('does nothing when the runtime has no PerformanceObserver', () => {
    delete (globalThis as any).PerformanceObserver;
    expect(() => loadModule().installLongTaskObserver()).not.toThrow();
  });

  it('does nothing when the runtime does not support long task entries', () => {
    MockPerformanceObserver.supportedEntryTypes = ['mark', 'measure'];
    loadModule().installLongTaskObserver();
    expect(observedOptions).toHaveLength(0);
  });
});

describe('setLongTaskThreshold', () => {
  it('reports only long tasks over the new threshold', () => {
    const module = loadModule();
    module.installLongTaskObserver();
    module.setLongTaskThreshold(1000);
    emitLongTasks(812, 1200);
    expect(mockAppMetrics.reportLongTask).toHaveBeenCalledTimes(1);
    expect(mockAppMetrics.reportLongTask).toHaveBeenCalledWith(1200);
  });

  it.each([0, false as const])('turns off long task reports for %p', (value) => {
    const module = loadModule();
    module.installLongTaskObserver();
    module.setLongTaskThreshold(value);
    emitLongTasks(10_000);
    expect(mockAppMetrics.reportLongTask).not.toHaveBeenCalled();
  });

  it.each([1, 50, -1, NaN])('warns and turns off long task reports for %p', (value) => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const module = loadModule();
    module.installLongTaskObserver();
    module.setLongTaskThreshold(value);
    emitLongTasks(10_000);
    expect(mockAppMetrics.reportLongTask).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('`longTaskThreshold`'));
    warn.mockRestore();
  });

  it('goes back to 500 ms when the threshold is cleared', () => {
    const module = loadModule();
    module.installLongTaskObserver();
    module.setLongTaskThreshold(1000);
    module.setLongTaskThreshold(undefined);
    emitLongTasks(500, 501);
    expect(mockAppMetrics.reportLongTask).toHaveBeenCalledTimes(1);
    expect(mockAppMetrics.reportLongTask).toHaveBeenCalledWith(501);
  });
});
