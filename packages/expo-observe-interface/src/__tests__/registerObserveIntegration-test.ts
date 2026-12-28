import { requireOptionalNative, requireOptionalNativeModule } from 'expo-modules-core';

import { registerObserveIntegration } from '..';

jest.mock('expo-modules-core', () => ({
  requireOptionalNative: jest.fn(),
  requireOptionalNativeModule: jest.fn(),
}));

type Apply = (
  configJson: string | null,
  client: ReturnType<typeof createNativeClient> | null
) => void;

function mockNativeHost(apiVersion = 1, minimumApiVersion?: number) {
  const applies = new Map<string, Apply>();
  const host = {
    apiVersion,
    minimumApiVersion,
    register: jest.fn((name: string, apply: Apply) => {
      applies.set(name, apply);
    }),
  };
  jest.mocked(requireOptionalNative).mockReturnValue({ ObserveIntegrations: host });
  return { host, applies };
}

function createNativeClient() {
  return {
    reportError: jest.fn(() => true),
    reportWarning: jest.fn(() => true),
    logEvent: jest.fn(() => true),
  };
}

let warn: jest.SpyInstance;

beforeEach(() => {
  jest.mocked(requireOptionalNative).mockReset();
  jest.mocked(requireOptionalNativeModule).mockReset().mockReturnValue(null);
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  warn.mockRestore();
});

it('does nothing when expo-observe is not installed', () => {
  jest.mocked(requireOptionalNative).mockReturnValue(null);
  const setup = jest.fn();

  expect(() => registerObserveIntegration({ name: 'my-library', setup })).not.toThrow();
  expect(requireOptionalNative).toHaveBeenCalledWith('expo-observe');
  expect(setup).not.toHaveBeenCalled();
});

it('finds the integrations module by its name when expo.packages has no expo-observe, as on Android', () => {
  jest.mocked(requireOptionalNative).mockReturnValue(null);
  const applies = new Map<string, Apply>();
  const host = {
    apiVersion: 1,
    register: jest.fn((name: string, apply: Apply) => {
      applies.set(name, apply);
    }),
  };
  jest.mocked(requireOptionalNativeModule).mockReturnValue(host);
  const setup = jest.fn();

  registerObserveIntegration({ name: 'my-library', setup });
  applies.get('my-library')!('{"a":1}', createNativeClient());

  expect(requireOptionalNativeModule).toHaveBeenCalledWith('ObserveIntegrations');
  expect(setup).toHaveBeenCalledWith(expect.objectContaining({ config: { a: 1 } }));
});

it('does nothing when expo-observe has no integrations module', () => {
  jest.mocked(requireOptionalNative).mockReturnValue({});

  expect(() => registerObserveIntegration({ name: 'my-library', setup: jest.fn() })).not.toThrow();
});

describe('with an expo-observe that has no integrations module', () => {
  function mockOutdatedObserve(integrations: Record<string, unknown> | null) {
    const configureListeners: ((event: { integrations?: Record<string, unknown> }) => void)[] = [];
    const observe = {
      getIntegrations: jest.fn(() => integrations),
      addListener: jest.fn((_: string, listener: (typeof configureListeners)[number]) => {
        configureListeners.push(listener);
        return { remove: jest.fn() };
      }),
    };
    jest.mocked(requireOptionalNative).mockReturnValue(null);
    jest
      .mocked(requireOptionalNativeModule)
      .mockImplementation((name: string) => (name === 'ExpoObserve' ? observe : null));
    return {
      configure: (next: Record<string, unknown>) =>
        configureListeners.forEach((listener) => listener({ integrations: next })),
    };
  }

  it('warns when the integration is already enabled', () => {
    mockOutdatedObserve({ 'my-library': true });

    registerObserveIntegration({ name: 'my-library', setup: jest.fn() });

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("the 'my-library' integration does not start");
  });

  it('warns once when a later configure enables the integration', () => {
    const { configure } = mockOutdatedObserve({});

    registerObserveIntegration({ name: 'my-library', setup: jest.fn() });
    expect(warn).not.toHaveBeenCalled();

    configure({ 'my-library': { reportWarnings: true } });
    configure({ 'my-library': true });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('does not warn when the integration is not enabled', () => {
    const { configure } = mockOutdatedObserve(null);

    registerObserveIntegration({ name: 'my-library', setup: jest.fn() });
    configure({ 'other-library': true, 'my-library': false });

    expect(warn).not.toHaveBeenCalled();
  });
});

it('does not register with an expo-observe that supports only a newer API version', () => {
  const { host } = mockNativeHost(2);

  registerObserveIntegration({ name: 'my-library', setup: jest.fn() });

  expect(host.register).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('integration API versions 2 to 2'));
});

it('does not register with an expo-observe that supports only an older API version', () => {
  const { host } = mockNativeHost(0);

  registerObserveIntegration({ name: 'my-library', setup: jest.fn() });

  expect(host.register).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('integration API versions 0 to 0'));
});

it('registers with an expo-observe whose supported API versions include this one', () => {
  const { host } = mockNativeHost(2, 1);

  registerObserveIntegration({ name: 'my-library', setup: jest.fn() });

  expect(host.register).toHaveBeenCalledWith('my-library', expect.any(Function));
  expect(warn).not.toHaveBeenCalled();
});

it('sets up the integration with the parsed config and a client', () => {
  const { host, applies } = mockNativeHost();
  const setup = jest.fn();
  const nativeClient = createNativeClient();

  registerObserveIntegration<{ level: number }>({ name: 'my-library', setup });
  expect(host.register).toHaveBeenCalledWith('my-library', expect.any(Function));
  applies.get('my-library')!('{"level":1}', nativeClient);

  expect(setup).toHaveBeenCalledTimes(1);
  const { config, observe } = setup.mock.calls[0][0];
  expect(config).toEqual({ level: 1 });

  const error = { type: 'my-library.error', message: 'boom', code: 'Code' };
  expect(observe.reportError(error)).toBe(true);
  expect(nativeClient.reportError).toHaveBeenCalledWith(error);
  const warning = { name: 'my-library.warning', message: 'slow' };
  expect(observe.reportWarning(warning)).toBe(true);
  expect(nativeClient.reportWarning).toHaveBeenCalledWith(warning);
  const event = { name: 'my-library.event', body: 'body', severity: 'debug' as const };
  expect(observe.logEvent(event)).toBe(true);
  expect(nativeClient.logEvent).toHaveBeenCalledWith(event);
});

it('tears down before each new setup and when the integration is turned off', () => {
  const { applies } = mockNativeHost();
  const calls: string[] = [];
  registerObserveIntegration<{ level: number }>({
    name: 'my-library',
    setup({ config }) {
      calls.push(`setup ${config.level}`);
      return () => calls.push(`teardown ${config.level}`);
    },
  });
  const apply = applies.get('my-library')!;

  apply('{"level":1}', createNativeClient());
  apply('{"level":2}', createNativeClient());
  apply(null, null);
  apply(null, null);

  expect(calls).toEqual(['setup 1', 'teardown 1', 'setup 2', 'teardown 2']);
});

it('catches the errors that setup and the teardown throw', () => {
  const { applies } = mockNativeHost();
  let shouldSetupThrow = true;
  registerObserveIntegration({
    name: 'my-library',
    setup() {
      if (shouldSetupThrow) {
        throw new Error('setup failed');
      }
      return () => {
        throw new Error('teardown failed');
      };
    },
  });
  const apply = applies.get('my-library')!;

  expect(() => apply('{}', createNativeClient())).not.toThrow();
  shouldSetupThrow = false;
  expect(() => apply('{"changed":true}', createNativeClient())).not.toThrow();
  expect(() => apply(null, null)).not.toThrow();

  expect(warn).toHaveBeenCalledTimes(2);
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining("`setup` of the 'my-library' integration"),
    expect.objectContaining({ message: 'setup failed' })
  );
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining("`teardown` of the 'my-library' integration"),
    expect.objectContaining({ message: 'teardown failed' })
  );
});

it('returns false when the native client rejects a report', () => {
  const { applies } = mockNativeHost();
  const setup = jest.fn();
  const nativeClient = createNativeClient();
  nativeClient.reportError.mockImplementation(() => {
    throw new TypeError('wrong attribute type');
  });
  registerObserveIntegration({ name: 'my-library', setup });
  applies.get('my-library')!('{}', nativeClient);
  const { observe } = setup.mock.calls[0][0];

  expect(observe.reportError({ type: 'my-library.error', message: 'boom' })).toBe(false);
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining("'my-library' integration could not call `reportError`"),
    expect.any(TypeError)
  );
});

it('stops the client of a setup that throws', () => {
  const { applies } = mockNativeHost();
  let keptClient: { reportError: (report: { type: string; message: string }) => boolean } | null =
    null;
  registerObserveIntegration({
    name: 'my-library',
    setup({ observe }) {
      keptClient = observe;
      throw new Error('setup failed');
    },
  });
  const nativeClient = createNativeClient();
  applies.get('my-library')!('{}', nativeClient);

  expect(keptClient!.reportError({ type: 'my-library.error', message: 'late' })).toBe(false);
  expect(nativeClient.reportError).not.toHaveBeenCalled();
});

it('stops the previous client when the config changes or the integration stops', () => {
  const { applies } = mockNativeHost();
  const setup = jest.fn();
  registerObserveIntegration({ name: 'my-library', setup });
  const apply = applies.get('my-library')!;
  const firstNative = createNativeClient();
  apply('{}', firstNative);
  const first = setup.mock.calls[0][0].observe;
  const secondNative = createNativeClient();
  apply('{"changed":true}', secondNative);
  const second = setup.mock.calls[1][0].observe;

  expect(first.logEvent({ name: 'my-library.event' })).toBe(false);
  expect(firstNative.logEvent).not.toHaveBeenCalled();
  expect(second.logEvent({ name: 'my-library.event' })).toBe(true);

  apply(null, null);

  expect(second.logEvent({ name: 'my-library.event' })).toBe(false);
  expect(secondNative.logEvent).toHaveBeenCalledTimes(1);
});
