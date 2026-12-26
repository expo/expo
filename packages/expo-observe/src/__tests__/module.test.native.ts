/* eslint-disable @typescript-eslint/no-require-imports */
import type { NetworkRequestFilter } from '../app-metrics/types';
import type { NetworkRequestFilterRule } from '../types';

const mockNativeTarget = {
  clientId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
  configure: jest.fn(),
  setBundleDefaults: jest.fn(),
  dispatchEvents: jest.fn(() => Promise.resolve()),
  setConsent: jest.fn(),
};
// The real native module is a JSI host object.
// Mirror that here so the AppMetrics-fallback tests exercise the actual on-device bug — a fallback
// gated on `in`/`hasOwnProperty` would wrongly treat every prop as native and never forward.
const mockNative = new Proxy(mockNativeTarget, {
  has: () => true,
});

const mockAppMetrics = {
  logEvent: jest.fn(),
  markFirstRender: jest.fn(),
  markInteractive: jest.fn(),
  setGlobalAttributes: jest.fn(),
  reportError: jest.fn(),
  reportFeedback: jest.fn(),
  setNetworkTracesConfig: jest.fn(),
};

const mockStartSpan = jest.fn();
const mockWithSpan = jest.fn();
const mockRecordSpan = jest.fn();

const mockSetErrorHandlerEnabled = jest.fn();
const mockSetLongTaskThreshold = jest.fn();

jest.mock('expo', () => ({
  requireNativeModule: jest.fn(() => mockNative),
}));

jest.mock('../app-metrics', () => ({
  __esModule: true,
  default: mockAppMetrics,
  setErrorHandlerEnabled: mockSetErrorHandlerEnabled,
  setLongTaskThreshold: mockSetLongTaskThreshold,
  startSpan: mockStartSpan,
  withSpan: mockWithSpan,
  recordSpan: mockRecordSpan,
}));

jest.mock('../integrations/expo-router/router', () => ({
  isRouterInstalled: true,
  optionalRouter: undefined,
}));

jest.mock('../integrations/expo-router/init', () => ({
  initRouterIntegration: jest.fn(),
  isInitialized: jest.fn(() => false),
  getRouterIntegrationConfig: jest.fn(() => undefined),
  initListeners: jest.fn(() => () => {}),
}));

jest.mock('../integrations/react-navigation/reactNavigation', () => ({
  isReactNavigationInstalled: true,
  optionalReactNavigation: undefined,
}));

jest.mock('../integrations/react-navigation/init', () => ({
  initReactNavigationIntegration: jest.fn(),
  isInitialized: jest.fn(() => false),
  getReactNavigationIntegrationConfig: jest.fn(() => undefined),
}));

jest.mock('../integrations/react-native-reanimated/init', () => ({
  initReanimatedIntegration: jest.fn(),
  disableReanimatedIntegration: jest.fn(),
}));

let warnSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  jest.resetModules();
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.doMock('expo', () => ({ requireNativeModule: jest.fn(() => mockNative) }));
  jest.doMock('../app-metrics', () => ({
    __esModule: true,
    default: mockAppMetrics,
    setErrorHandlerEnabled: mockSetErrorHandlerEnabled,
    setLongTaskThreshold: mockSetLongTaskThreshold,
    startSpan: mockStartSpan,
    withSpan: mockWithSpan,
    recordSpan: mockRecordSpan,
  }));
  jest.doMock('../integrations/expo-router/router', () => ({
    isRouterInstalled: true,
    optionalRouter: undefined,
  }));
  jest.doMock('../integrations/expo-router/init', () => ({
    initRouterIntegration: jest.fn(),
    isInitialized: jest.fn(() => false),
    getRouterIntegrationConfig: jest.fn(() => undefined),
    initListeners: jest.fn(() => () => {}),
  }));
  jest.doMock('../integrations/react-navigation/reactNavigation', () => ({
    isReactNavigationInstalled: true,
    optionalReactNavigation: undefined,
  }));
  jest.doMock('../integrations/react-navigation/init', () => ({
    initReactNavigationIntegration: jest.fn(),
    isInitialized: jest.fn(() => false),
    getReactNavigationIntegrationConfig: jest.fn(() => undefined),
  }));
  jest.doMock('../integrations/react-native-reanimated/init', () => ({
    initReanimatedIntegration: jest.fn(),
    disableReanimatedIntegration: jest.fn(),
  }));
});

function loadModule() {
  return require('../module').default as typeof import('../module').default;
}

function loadInit() {
  return require('../integrations/expo-router/init') as typeof import('../integrations/expo-router/init');
}

function loadReactNavigationInit() {
  return require('../integrations/react-navigation/init') as typeof import('../integrations/react-navigation/init');
}

function loadReanimatedInit() {
  return require('../integrations/react-native-reanimated/init') as typeof import('../integrations/react-native-reanimated/init');
}

describe('module Proxy', () => {
  it.each([true, false, undefined])(
    "forwards a integrations object to native when 'expo-router' is %s",
    (router) => {
      const Observe = loadModule();
      Observe.configure({
        environment: 'test',
        integrations: { 'expo-router': router },
      });
      expect(mockNative.configure).toHaveBeenCalledWith({
        environment: 'test',
        integrations: { 'expo-router': router },
      });
      expect(warnSpy).not.toHaveBeenCalled();
    }
  );

  it('forwards object integration config to native unchanged', () => {
    const Observe = loadModule();
    const { initRouterIntegration } = loadInit();
    const { initReactNavigationIntegration } = loadReactNavigationInit();
    const routerConfig = { filteredParams: ['userId', 'token'] };
    const reactNavigationConfig = { filteredParams: ['userIdRN', 'Rtoken'] };
    Observe.configure({
      environment: 'test',
      integrations: {
        'expo-router': routerConfig,
        'react-navigation': reactNavigationConfig,
      },
    });

    expect(mockNative.configure).toHaveBeenCalledWith({
      environment: 'test',
      integrations: {
        'expo-router': routerConfig,
        'react-navigation': reactNavigationConfig,
      },
    });
    expect(initRouterIntegration).toHaveBeenCalledWith(routerConfig);
    expect(initReactNavigationIntegration).not.toHaveBeenCalled();
  });

  it("calls initRouterIntegration when router is installed and integrations['expo-router'] is true", () => {
    const Observe = loadModule();
    const { initRouterIntegration } = loadInit();
    Observe.configure({
      environment: 'test',
      integrations: { 'expo-router': true },
    });
    expect(initRouterIntegration).toHaveBeenCalledTimes(1);
    expect(initRouterIntegration).toHaveBeenCalledWith(true);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("calls initReanimatedIntegration when integrations['react-native-reanimated'] is true", () => {
    const Observe = loadModule();
    const { initReanimatedIntegration } = loadReanimatedInit();
    Observe.configure({
      environment: 'test',
      integrations: { 'react-native-reanimated': true },
    });
    expect(initReanimatedIntegration).toHaveBeenCalledTimes(1);
    expect(initReanimatedIntegration).toHaveBeenCalledWith(true);
    expect(mockNative.configure).toHaveBeenCalledWith({
      environment: 'test',
      integrations: { 'react-native-reanimated': true },
    });
  });

  it("passes integrations['react-native-reanimated'] object config to initReanimatedIntegration", () => {
    const Observe = loadModule();
    const { initReanimatedIntegration } = loadReanimatedInit();
    const reanimatedConfig = { level: 2 as const, strict: false };
    Observe.configure({
      environment: 'test',
      integrations: { 'react-native-reanimated': reanimatedConfig },
    });
    expect(initReanimatedIntegration).toHaveBeenCalledWith(reanimatedConfig);
  });

  it.each([false, undefined])(
    "disables the Reanimated integration when integrations['react-native-reanimated'] is %s",
    (value) => {
      const Observe = loadModule();
      const { initReanimatedIntegration, disableReanimatedIntegration } = loadReanimatedInit();
      Observe.configure({
        environment: 'test',
        integrations: { 'react-native-reanimated': value },
      });
      expect(initReanimatedIntegration).not.toHaveBeenCalled();
      expect(disableReanimatedIntegration).toHaveBeenCalledTimes(1);
    }
  );

  it('disables the Reanimated integration when configure has no integrations', () => {
    const Observe = loadModule();
    const { disableReanimatedIntegration } = loadReanimatedInit();
    Observe.configure({ environment: 'test' });
    expect(disableReanimatedIntegration).toHaveBeenCalledTimes(1);
  });

  it('forwards the span wrappers instead of the raw native functions', () => {
    // The wrappers fold `parent` into the options and implement withSpan's auto-end; reaching
    // the native members with the same names would silently lose that behavior.
    const Observe = loadModule();
    expect(Observe.startSpan).toBe(mockStartSpan);
    expect(Observe.withSpan).toBe(mockWithSpan);
    expect(Observe.recordSpan).toBe(mockRecordSpan);
  });

  it('forwards longTaskThreshold to the long task observer', () => {
    const Observe = loadModule();
    Observe.configure({ environment: 'test', longTaskThreshold: 1000 });
    expect(mockSetLongTaskThreshold).toHaveBeenCalledWith(1000);
  });

  it('clears the long task threshold when configure omits longTaskThreshold', () => {
    const Observe = loadModule();
    Observe.configure({ environment: 'test' });
    expect(mockSetLongTaskThreshold).toHaveBeenCalledTimes(1);
    expect(mockSetLongTaskThreshold).toHaveBeenCalledWith(undefined);
  });

  it('records no network traces when configure omits networkTraces', () => {
    // Opt-in: recording is off unless asked for, so upgrading can't silently add to an app's
    // event bill. `configure` is a full replacement, so an absent `networkTraces` resets to it.
    const Observe = loadModule();
    Observe.configure({ environment: 'test' });
    expect(mockAppMetrics.setNetworkTracesConfig).toHaveBeenCalledTimes(1);
    expect(mockAppMetrics.setNetworkTracesConfig).toHaveBeenCalledWith({ enabled: false });
  });

  it('records by default once the object form is used', () => {
    // Passing a filter means "record these", so `enabled` only has to be spelled out to turn
    // recording off while keeping a filter configured.
    const Observe = loadModule();
    Observe.configure({ environment: 'test', networkTraces: {} });
    expect(mockAppMetrics.setNetworkTracesConfig).toHaveBeenCalledWith({ enabled: true });
  });

  it('honors an explicit enabled: false alongside a filter', () => {
    const Observe = loadModule();
    Observe.configure({
      environment: 'test',
      networkTraces: { enabled: false, filter: { hosts: ['api.myapp.com'] } },
    });
    expect(mockAppMetrics.setNetworkTracesConfig).toHaveBeenCalledWith({
      enabled: false,
      filter: [{ exclude: false, filters: [{ hosts: ['api.myapp.com'] }] }],
    });
  });

  it.each([true, false])('maps networkTraces: %s to the native config', (enabled) => {
    const Observe = loadModule();
    Observe.configure({ environment: 'test', networkTraces: enabled });
    expect(mockAppMetrics.setNetworkTracesConfig).toHaveBeenCalledWith({ enabled });
  });

  it('passes the object form of the filter down as one include rule', () => {
    const Observe = loadModule();
    Observe.configure({
      environment: 'test',
      networkTraces: { filter: { hosts: ['api.myapp.com'], methods: ['GET'] } },
    });
    expect(mockAppMetrics.setNetworkTracesConfig).toHaveBeenCalledWith({
      enabled: true,
      filter: [{ exclude: false, filters: [{ hosts: ['api.myapp.com'], methods: ['GET'] }] }],
    });
  });

  it('normalizes filter rules to the native shape', () => {
    const Observe = loadModule();
    Observe.configure({
      environment: 'test',
      networkTraces: {
        filter: [
          { exclude: { hosts: ['cdn.myapp.com'], not: { failed: true } } },
          { include: [{ failed: { statusCodes: [429, [500, 599]] } }, { slowerThanMs: 2000 }] },
        ],
      },
    });
    expect(mockAppMetrics.setNetworkTracesConfig).toHaveBeenCalledWith({
      enabled: true,
      filter: [
        { exclude: true, filters: [{ hosts: ['cdn.myapp.com'], not: { failed: true } }] },
        {
          exclude: false,
          filters: [
            {
              failed: true,
              statusCodes: [
                { min: 429, max: 429 },
                { min: 500, max: 599 },
              ],
            },
            { slowerThanMs: 2000 },
          ],
        },
      ],
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['both include and exclude', { include: {}, exclude: {} }],
    ['neither include nor exclude', {}],
  ])('warns in dev and ignores a rule with %s', (_, rule) => {
    const Observe = loadModule();
    Observe.configure({
      environment: 'test',
      networkTraces: {
        filter: [
          rule as unknown as NetworkRequestFilterRule,
          { exclude: { methods: ['OPTIONS'] } },
        ],
      },
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(mockAppMetrics.setNetworkTracesConfig).toHaveBeenCalledWith({
      enabled: true,
      filter: [{ exclude: true, filters: [{ methods: ['OPTIONS'] }] }],
    });
  });

  it.each([
    ['a status code outside 100 to 599', { failed: { statusCodes: [600] } }],
    ['a reversed status code range', { failed: { statusCodes: [[599, 500]] } }],
    ['a negative slowerThanMs', { slowerThanMs: -1 }],
    ['a malformed host in a nested not', { not: { hosts: ['https://api.myapp.com'] } }],
  ])('warns in dev about %s', (_, filter) => {
    const Observe = loadModule();
    Observe.configure({
      environment: 'test',
      networkTraces: { filter: [{ include: filter as NetworkRequestFilter }] },
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it.each([
    [NaN, {}],
    [Infinity, { slowerThanMs: Number.MAX_VALUE }],
    [-Infinity, { slowerThanMs: -1 }],
  ])(
    'warns in dev about slowerThanMs %p and passes down a value with the same meaning',
    (slowerThanMs, filter) => {
      // Native code persists the config as JSON, which can't hold NaN or Infinity.
      const Observe = loadModule();
      Observe.configure({ environment: 'test', networkTraces: { filter: { slowerThanMs } } });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(mockAppMetrics.setNetworkTracesConfig).toHaveBeenCalledWith({
        enabled: true,
        filter: [{ exclude: false, filters: [filter] }],
      });
    }
  );

  it.each([
    ['https://api.myapp.com', true],
    ['api.myapp.com:8080', true],
    ['api.myapp.com', false],
  ])('warns in dev when a filter host is %s', (host, shouldWarn) => {
    // A full URL or host:port matches no request, so the filter silently records nothing.
    const Observe = loadModule();
    Observe.configure({ environment: 'test', networkTraces: { filter: { hosts: [host] } } });
    expect(warnSpy).toHaveBeenCalledTimes(shouldWarn ? 1 : 0);
    expect(mockAppMetrics.setNetworkTracesConfig).toHaveBeenCalledWith({
      enabled: true,
      filter: [{ exclude: false, filters: [{ hosts: [host] }] }],
    });
  });

  it('leaves unhandled-error reporting enabled when errorHandlingEnabled is unset', () => {
    const Observe = loadModule();
    Observe.configure({ environment: 'test' });
    expect(mockSetErrorHandlerEnabled).toHaveBeenCalledWith(true);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it.each([true, false])('applies errorHandlingEnabled: %s to the error handler', (enabled) => {
    const Observe = loadModule();
    Observe.configure({ environment: 'test', errorHandlingEnabled: enabled });
    expect(mockSetErrorHandlerEnabled).toHaveBeenCalledTimes(1);
    expect(mockSetErrorHandlerEnabled).toHaveBeenCalledWith(enabled);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('warns when errorSampleRate is lower than sampleRate', () => {
    const Observe = loadModule();
    Observe.configure({ sampleRate: 0.03, errorSampleRate: 0.01 });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      '[expo-observe] `errorSampleRate` (0.01) is lower than `sampleRate` (0.03) and has no effect. ' +
        'Errors are sent from every installation in the `sampleRate` sample. ' +
        'Set `errorSampleRate` to at least `sampleRate`.'
    );
  });

  it('warns when errorSampleRate is set without sampleRate', () => {
    // An unset `sampleRate` sends every installation, so errors are sent from all of them.
    const Observe = loadModule();
    Observe.configure({ errorSampleRate: 0.5 });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      '[expo-observe] `errorSampleRate` (0.5) is lower than `sampleRate` (1) and has no effect. ' +
        'Errors are sent from every installation in the `sampleRate` sample. ' +
        'Set `errorSampleRate` to at least `sampleRate`.'
    );
  });

  it('passes the config through to the native module unchanged', () => {
    const Observe = loadModule();
    Observe.configure({ environment: 'test', errorHandlingEnabled: false });
    // The native `Config` record has no `errorHandlingEnabled` field, so decoding drops it. This
    // asserts the JS layer doesn't strip or rewrite the object on its way out, not that native
    // reads the flag: the gate lives entirely in JS.
    expect(mockNative.configure).toHaveBeenCalledWith({
      environment: 'test',
      errorHandlingEnabled: false,
    });
  });

  it('applies the latest errorHandlingEnabled on a repeat configure call', () => {
    const Observe = loadModule();
    Observe.configure({ errorHandlingEnabled: false });
    Observe.configure({ errorHandlingEnabled: true });
    expect(mockSetErrorHandlerEnabled).toHaveBeenNthCalledWith(1, false);
    expect(mockSetErrorHandlerEnabled).toHaveBeenNthCalledWith(2, true);
  });

  it('skips initRouterIntegration by default', () => {
    const Observe = loadModule();
    const { initRouterIntegration } = loadInit();
    Observe.configure({ environment: 'test' });
    expect(initRouterIntegration).not.toHaveBeenCalled();
    expect(mockNative.configure).toHaveBeenCalledWith({
      environment: 'test',
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('skips initRouterIntegration when router is not installed, but passes the integrations object unchanged', () => {
    jest.doMock('../integrations/expo-router/router', () => ({
      isRouterInstalled: false,
      optionalRouter: undefined,
    }));
    jest.doMock('../integrations/react-navigation/reactNavigation', () => ({
      isReactNavigationInstalled: false,
      optionalReactNavigation: undefined,
    }));
    const Observe = loadModule();
    const { initRouterIntegration } = loadInit();
    Observe.configure({ integrations: { 'expo-router': true } });
    expect(initRouterIntegration).not.toHaveBeenCalled();
    expect(mockNative.configure).toHaveBeenCalledWith({
      integrations: { 'expo-router': true },
    });
  });

  it('warns when expo-router integration is enabled but expo-router is not installed', () => {
    jest.doMock('../integrations/expo-router/router', () => ({
      isRouterInstalled: false,
      optionalRouter: undefined,
    }));
    const Observe = loadModule();
    Observe.configure({ integrations: { 'expo-router': true } });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      "[expo-observe] `integrations: { 'expo-router': true }` was set, but `expo-router` is not installed. The integration will not initialize."
    );
  });

  it('warns when react-navigation integration is enabled but @react-navigation/native is not installed', () => {
    jest.doMock('../integrations/react-navigation/reactNavigation', () => ({
      isReactNavigationInstalled: false,
      optionalReactNavigation: undefined,
    }));
    const Observe = loadModule();
    Observe.configure({ integrations: { 'react-navigation': true } });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      "[expo-observe] `integrations: { 'react-navigation': true }` was set, but `@react-navigation/native` is not installed. The integration will not initialize."
    );
  });

  it('warns when both integrations resolve to init (router takes precedence)', () => {
    const Observe = loadModule();
    Observe.configure({
      integrations: { 'expo-router': true, 'react-navigation': true },
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      "[expo-observe] Both 'expo-router' and 'react-navigation' integrations are enabled. " +
        "Only 'expo-router' will initialize; 'react-navigation' will be ignored. "
    );
  });

  it('warns once per missing peer but does not also warn about both-enabled when react-navigation is not installed', () => {
    jest.doMock('../integrations/react-navigation/reactNavigation', () => ({
      isReactNavigationInstalled: false,
      optionalReactNavigation: undefined,
    }));
    const Observe = loadModule();
    Observe.configure({
      integrations: { 'expo-router': true, 'react-navigation': true },
    });
    // Only the missing-peer warning fires; the 'both enabled' warning is gated
    // on shouldInitReactNavigationIntegration, which is false here.
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      "[expo-observe] `integrations: { 'react-navigation': true }` was set, but `@react-navigation/native` is not installed. The integration will not initialize."
    );
  });

  it('warns twice when both integrations are enabled but expo-router is not installed', () => {
    jest.doMock('../integrations/expo-router/router', () => ({
      isRouterInstalled: false,
      optionalRouter: undefined,
    }));
    const Observe = loadModule();
    Observe.configure({
      integrations: { 'expo-router': true, 'react-navigation': true },
    });
    // Missing-peer fires for expo-router; 'both enabled' is gated on
    // shouldInitRouterIntegration so it does not fire. react-navigation
    // initializes alone, no additional warning.
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      "[expo-observe] `integrations: { 'expo-router': true }` was set, but `expo-router` is not installed. The integration will not initialize."
    );
  });

  it("calls initReactNavigationIntegration when integrations['react-navigation'] is true and react-navigation is installed", () => {
    const Observe = loadModule();
    const { initReactNavigationIntegration } = loadReactNavigationInit();
    Observe.configure({
      environment: 'test',
      integrations: { 'react-navigation': true },
    });
    expect(initReactNavigationIntegration).toHaveBeenCalledTimes(1);
    expect(initReactNavigationIntegration).toHaveBeenCalledWith(true);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("passes integrations['react-navigation'] object config to initReactNavigationIntegration", () => {
    const Observe = loadModule();
    const { initReactNavigationIntegration } = loadReactNavigationInit();
    const config = { filteredParams: ['userId', 'token'] };
    Observe.configure({
      environment: 'test',
      integrations: { 'react-navigation': config },
    });
    expect(initReactNavigationIntegration).toHaveBeenCalledTimes(1);
    expect(initReactNavigationIntegration).toHaveBeenCalledWith(config);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("initializes react-navigation even when expo-router is installed, as long as 'react-navigation' is the only flag set", () => {
    const Observe = loadModule();
    const { initRouterIntegration } = loadInit();
    const { initReactNavigationIntegration } = loadReactNavigationInit();
    Observe.configure({
      environment: 'test',
      integrations: { 'react-navigation': true },
    });
    expect(initRouterIntegration).not.toHaveBeenCalled();
    expect(initReactNavigationIntegration).toHaveBeenCalledTimes(1);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('does NOT call initReactNavigationIntegration when both flags are true', () => {
    const Observe = loadModule();
    const { initRouterIntegration } = loadInit();
    const { initReactNavigationIntegration } = loadReactNavigationInit();
    Observe.configure({
      environment: 'test',
      integrations: { 'expo-router': true, 'react-navigation': true },
    });
    expect(initRouterIntegration).toHaveBeenCalledTimes(1);
    expect(initReactNavigationIntegration).not.toHaveBeenCalled();
  });

  it('skips initReactNavigationIntegration when react-navigation is not installed', () => {
    jest.doMock('../integrations/react-navigation/reactNavigation', () => ({
      isReactNavigationInstalled: false,
      optionalReactNavigation: undefined,
    }));
    const Observe = loadModule();
    const { initReactNavigationIntegration } = loadReactNavigationInit();
    Observe.configure({
      environment: 'test',
      integrations: { 'react-navigation': true },
    });
    expect(initReactNavigationIntegration).not.toHaveBeenCalled();
  });

  it('skips both integrations by default', () => {
    const Observe = loadModule();
    const { initRouterIntegration } = loadInit();
    const { initReactNavigationIntegration } = loadReactNavigationInit();
    Observe.configure({ environment: 'test' });
    expect(initRouterIntegration).not.toHaveBeenCalled();
    expect(initReactNavigationIntegration).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('passes through dispatchEvents and setBundleDefaults to native', () => {
    const Observe = loadModule();
    Observe.dispatchEvents();
    Observe.setBundleDefaults({ environment: 'production', isJsDev: false });
    expect(mockNative.dispatchEvents).toHaveBeenCalledTimes(1);
    expect(mockNative.setBundleDefaults).toHaveBeenCalledWith({
      environment: 'production',
      isJsDev: false,
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('returns the native function via Reflect.get for unknown props', () => {
    const Observe = loadModule();
    expect((Observe as { dispatchEvents: unknown }).dispatchEvents).toBe(mockNative.dispatchEvents);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('forwards logEvent to AppMetrics', () => {
    const Observe = loadModule();
    Observe.logEvent('app_boot', { severity: 'info', body: 'boot' });
    expect(mockAppMetrics.logEvent).toHaveBeenCalledWith('app_boot', {
      severity: 'info',
      body: 'boot',
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('forwards markFirstRender to AppMetrics', () => {
    const Observe = loadModule();
    Observe.markFirstRender();
    expect(mockAppMetrics.markFirstRender).toHaveBeenCalledTimes(1);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('forwards markInteractive to AppMetrics', () => {
    const Observe = loadModule();
    Observe.markInteractive({ routeName: '/home' });
    expect(mockAppMetrics.markInteractive).toHaveBeenCalledWith({ routeName: '/home' });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('forwards setGlobalAttributes to AppMetrics', () => {
    const Observe = loadModule();
    Observe.setGlobalAttributes({ tier: 'pro' });
    expect(mockAppMetrics.setGlobalAttributes).toHaveBeenCalledWith({ tier: 'pro' });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('reports a caught Error as a non-fatal reportedByUser-source error', () => {
    const Observe = loadModule();
    const error = new Error('boom');
    Observe.reportError(error);
    expect(mockAppMetrics.reportError).toHaveBeenCalledWith({
      source: 'reportedByUser',
      type: 'Error',
      message: 'boom',
      stacktrace: error.stack,
      isFatal: false,
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('forwards the attributes of a reported error in the same native payload', () => {
    const Observe = loadModule();
    const error = new Error('boom');
    Observe.reportError(error, {
      attributes: { 'api.operation': 'syncCart', 'http.status': 503, retried: true },
    });
    expect(mockAppMetrics.reportError).toHaveBeenCalledWith({
      source: 'reportedByUser',
      type: 'Error',
      message: 'boom',
      stacktrace: error.stack,
      isFatal: false,
      attributes: { 'api.operation': 'syncCart', 'http.status': 503, retried: true },
    });
  });

  it('preserves nested attributes and drops values that would fail the native call', () => {
    const Observe = loadModule();
    Observe.reportError('boom', {
      // Untyped callers can pass values that the Android bridge rejects.
      attributes: {
        ok: 'a',
        big: BigInt(10),
        symbol: Symbol('invalid'),
        nested: { x: 1, big: BigInt(10) },
        list: [false, Symbol('invalid'), () => {}, { x: 2 }],
      } as any,
    });
    expect(mockAppMetrics.reportError).toHaveBeenCalledTimes(1);
    expect(mockAppMetrics.reportError.mock.calls[0][0].attributes).toEqual({
      ok: 'a',
      nested: { x: 1 },
      list: [false, { x: 2 }],
    });
  });

  it.each([
    ['a string', 'x'],
    ['an array', ['x']],
    ['null', null],
  ])('reports the error without attributes when the attributes are %s', (_, attributes) => {
    const Observe = loadModule();
    // Untyped JS can pass any value.
    Observe.reportError('boom', { attributes } as any);
    Observe.reportError('boom', { attributes: { ok: 'a' } });
    const payloads = mockAppMetrics.reportError.mock.calls.map(([payload]) => payload);
    expect(payloads).toEqual([
      { source: 'reportedByUser', message: 'boom', isFatal: false },
      { source: 'reportedByUser', message: 'boom', isFatal: false, attributes: { ok: 'a' } },
    ]);
  });

  it('normalizes a non-Error thrown value with String() and no type or stacktrace', () => {
    const Observe = loadModule();
    Observe.reportError('just a string');
    expect(mockAppMetrics.reportError).toHaveBeenCalledWith({
      source: 'reportedByUser',
      message: 'just a string',
      isFatal: false,
    });
  });

  it('stringifies a plain object with Error-like keys instead of forwarding non-string fields', () => {
    const Observe = loadModule();
    // A plain object whose `message`/`name` are non-strings must not be forwarded into the native
    // string fields (which would fail the record decode and drop the report).
    Observe.reportError({ message: 404, name: 500, stack: {} });
    expect(mockAppMetrics.reportError).toHaveBeenCalledWith({
      source: 'reportedByUser',
      message: '[object Object]',
      isFatal: false,
    });
  });

  it('falls back to String() when an Error carries a non-string message', () => {
    const Observe = loadModule();
    const error = new Error('real');
    // A caller can mutate an Error's fields to non-strings; those must not reach native as-is.
    (error as { message: unknown }).message = 404;
    Observe.reportError(error);
    const [[payload]] = mockAppMetrics.reportError.mock.calls;
    expect(typeof payload.message).toBe('string');
    expect(payload.source).toBe('reportedByUser');
    expect(payload.isFatal).toBe(false);
  });

  it('never throws when reading the thrown value throws (a getter that throws)', () => {
    const Observe = loadModule();
    const error = new Error('outer');
    Object.defineProperty(error, 'message', {
      get() {
        throw new Error('getter blew up');
      },
    });
    // reportError is called from a catch block, so it must never throw back into the caller.
    expect(() => Observe.reportError(error)).not.toThrow();
    expect(warnSpy).toHaveBeenCalled();
  });

  it('never throws when String() on the thrown value throws (a throwing toString)', () => {
    const Observe = loadModule();
    const hostile = {
      toString() {
        throw new Error('toString blew up');
      },
    };
    expect(() => Observe.reportError(hostile)).not.toThrow();
    expect(warnSpy).toHaveBeenCalled();
  });

  it('exposes the native EAS client id as clientId', () => {
    const Observe = loadModule();
    expect(Observe.clientId).toBe('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('never throws when the native reportError call throws', () => {
    const Observe = loadModule();
    mockAppMetrics.reportError.mockImplementationOnce(() => {
      throw new Error('native rejected the payload');
    });
    expect(() => Observe.reportError(new Error('boom'))).not.toThrow();
    expect(warnSpy).toHaveBeenCalled();
  });

  it('forwards valid feedback to AppMetrics with the default scale', () => {
    const Observe = loadModule();
    const feedback = { id: 'checkout', message: 'Great', rating: 10, attributes: { plan: 'pro' } };
    Observe.reportFeedback(feedback);
    expect(mockAppMetrics.reportFeedback).toHaveBeenCalledWith({
      ...feedback,
      scale: { min: 0, max: 10 },
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('forwards feedback with only a message', () => {
    const Observe = loadModule();
    Observe.reportFeedback({ id: 'checkout', message: 'Great' });
    expect(mockAppMetrics.reportFeedback).toHaveBeenCalledWith({
      id: 'checkout',
      message: 'Great',
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it.each([
    [
      { id: 'checkout', rating: 0 },
      { id: 'checkout', rating: 0, scale: { min: 0, max: 10 } },
    ],
    [
      { id: 'checkout', rating: 1, scale: { min: 1, max: 5 } },
      { id: 'checkout', rating: 1, scale: { min: 1, max: 5 } },
    ],
    [
      { id: 'checkout', rating: 5, scale: { min: 1, max: 5 } },
      { id: 'checkout', rating: 5, scale: { min: 1, max: 5 } },
    ],
  ])('forwards a rating with its scale: %o', (feedback, expected) => {
    const Observe = loadModule();
    Observe.reportFeedback(feedback);
    expect(mockAppMetrics.reportFeedback).toHaveBeenCalledWith(expected);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  const idReason = '`id` must be a non-empty string';
  const messageReason = '`message` must be a string';
  const ratingReason = '`rating` must be a whole number';
  const scaleReason = '`scale.min` and `scale.max` must be whole numbers';
  const scaleOrderReason = '`scale.min` must be less than `scale.max`';
  const scaleRangeReason = '`scale.min` and `scale.max` must be from 0 to 10';
  const scaleWithoutRatingReason = 'set `rating` when you set `scale`';
  const emptyReason = 'set `message` or `rating`';

  it.each([
    [{ id: 'checkout' }, emptyReason],
    [{ id: 42, message: 'Great' }, idReason],
    [{ id: 'checkout', message: 42 }, messageReason],
    [{ id: 'checkout', rating: 4.5 }, ratingReason],
    [{ id: 'checkout', rating: NaN }, ratingReason],
    [{ id: 'checkout', rating: Infinity }, ratingReason],
    [{ id: 'checkout', rating: '5' }, ratingReason],
    [{ id: 'checkout', rating: 2 ** 53 }, ratingReason],
    [{ id: 'checkout', message: 'Great', rating: 4.5 }, ratingReason],
    [{ id: 'checkout', rating: -1 }, '`rating` must be from 0 to 10'],
    [{ id: 'checkout', rating: 11 }, '`rating` must be from 0 to 10'],
    [{ id: 'checkout', rating: 0, scale: { min: 1, max: 5 } }, '`rating` must be from 1 to 5'],
    [{ id: 'checkout', rating: 6, scale: { min: 1, max: 5 } }, '`rating` must be from 1 to 5'],
    [{ id: 'checkout', rating: 1, scale: { min: 0, max: 1.5 } }, scaleReason],
    [{ id: 'checkout', rating: 1, scale: { min: '0', max: 1 } }, scaleReason],
    [{ id: 'checkout', rating: 1, scale: { min: 0 } }, scaleReason],
    [{ id: 'checkout', rating: 1, scale: 'stars' }, scaleReason],
    [{ id: 'checkout', rating: 0, scale: { min: -1, max: 1 } }, scaleRangeReason],
    [{ id: 'checkout', rating: 5, scale: { min: 0, max: 11 } }, scaleRangeReason],
    [{ id: 'checkout', rating: 1, scale: { min: 1, max: 1 } }, scaleOrderReason],
    [{ id: 'checkout', rating: 1, scale: { min: 5, max: 1 } }, scaleOrderReason],
    [{ id: 'checkout', message: 'Great', scale: { min: 1, max: 5 } }, scaleWithoutRatingReason],
    [{ id: '', message: 'Great' }, idReason],
    [{ id: '  ', message: 'Great' }, idReason],
    [{ id: 'checkout', message: '' }, emptyReason],
    [{ id: 'checkout', message: '  ' }, emptyReason],
  ])('drops feedback with a warning: %o', (feedback, reason) => {
    const Observe = loadModule();
    // The cases pass wrong types on purpose, the way an untyped caller can.
    Observe.reportFeedback(feedback as Parameters<typeof Observe.reportFeedback>[0]);
    expect(mockAppMetrics.reportFeedback).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      `[expo-observe] \`reportFeedback\` dropped the report: ${reason}.`
    );
  });

  it.each([null, undefined, 'Great'])(
    'drops a non-object feedback argument with a warning: %p',
    (feedback) => {
      const Observe = loadModule();
      // The cases pass wrong types on purpose, the way an untyped caller can.
      Observe.reportFeedback(feedback as unknown as Parameters<typeof Observe.reportFeedback>[0]);
      expect(mockAppMetrics.reportFeedback).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(
        '[expo-observe] `reportFeedback` dropped the report: the argument must be an object.'
      );
    }
  );

  it('omits an empty message when a rating is set', () => {
    const Observe = loadModule();
    Observe.reportFeedback({ id: 'checkout', message: '  ', rating: 5 });
    expect(mockAppMetrics.reportFeedback).toHaveBeenCalledWith({
      id: 'checkout',
      rating: 5,
      scale: { min: 0, max: 10 },
    });
    expect(mockAppMetrics.reportFeedback.mock.calls[0][0]).not.toHaveProperty('message');
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('never throws when the native reportFeedback call throws', () => {
    const Observe = loadModule();
    mockAppMetrics.reportFeedback.mockImplementationOnce(() => {
      throw new Error('native rejected the payload');
    });
    expect(() => Observe.reportFeedback({ id: 'checkout', rating: 5 })).not.toThrow();
    expect(warnSpy).toHaveBeenCalled();
  });
});

describe('setConsent', () => {
  type PendingCall = { consent: string; resolve: () => void; reject: (error: Error) => void };
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  function deferNativeCalls() {
    const calls: PendingCall[] = [];
    mockNativeTarget.setConsent.mockImplementation(
      (consent: string) =>
        new Promise<void>((resolve, reject) => calls.push({ consent, resolve, reject }))
    );
    return calls;
  }

  it('starts each native call after the previous one settles, in call order', async () => {
    const Observe = loadModule();
    const calls = deferNativeCalls();

    const grant = Observe.setConsent('granted');
    const revoke = Observe.setConsent('not-granted');
    await flush();
    expect(calls.map((call) => call.consent)).toEqual(['granted']);

    calls[0]!.resolve();
    await grant;
    await flush();
    expect(calls.map((call) => call.consent)).toEqual(['granted', 'not-granted']);

    calls[1]!.resolve();
    await expect(revoke).resolves.toBeUndefined();
  });

  it('runs a later call after an earlier call rejects, and rejects only the failed call', async () => {
    const Observe = loadModule();
    const calls = deferNativeCalls();

    const grant = Observe.setConsent('granted');
    const revoke = Observe.setConsent('not-granted');
    await flush();
    expect(calls.map((call) => call.consent)).toEqual(['granted']);
    calls[0]!.reject(new Error('not saved'));
    await expect(grant).rejects.toThrow('not saved');
    await flush();

    expect(calls.map((call) => call.consent)).toEqual(['granted', 'not-granted']);
    calls[1]!.resolve();
    await expect(revoke).resolves.toBeUndefined();
  });
});
