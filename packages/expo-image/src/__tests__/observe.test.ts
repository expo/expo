import { requireOptionalNativeModule } from 'expo';
import { registerObserveIntegration } from 'expo-observe-interface';
import type { ObserveClient, ObserveIntegration } from 'expo-observe-interface';
import { Dimensions, PixelRatio } from 'react-native';

import type { ImageModuleEvents, ImageNativeModule } from '../Image.types';
import type { ExpoImageIntegrationConfig, IntegrationState, LoadedImage } from '../observe';
import { handleImageLoaded, reportIfOversized, setup } from '../observe';

jest.mock('expo', () => ({
  requireOptionalNativeModule: jest.fn(),
}));

jest.mock('expo-observe-interface', () => ({
  registerObserveIntegration: jest.fn(),
}));

const requireNativeModule = requireOptionalNativeModule as unknown as jest.Mock;
const register = registerObserveIntegration as unknown as jest.Mock;
let getScreen: jest.SpyInstance;
let getPixelRatio: jest.SpyInstance;

function screenSize(width: number, height: number) {
  return { width, height } as unknown as ReturnType<typeof Dimensions.get>;
}

type MockOf<T> = { [K in keyof T]: jest.Mock };

const IMAGE_LOADED = 'imageLoaded' satisfies keyof ImageModuleEvents;

type FakeClient = MockOf<ObserveClient>;

type FakeImageModule = MockOf<Pick<ImageNativeModule, 'addListener'>> & {
  remove: jest.Mock;
  emit: (name: string, payload: unknown) => void;
};

function makeClient(): FakeClient {
  return {
    reportError: jest.fn(() => true),
    reportWarning: jest.fn(() => true),
    logEvent: jest.fn(() => true),
  };
}

function makeImageModule(): FakeImageModule {
  const listeners: Record<string, ((payload: unknown) => void)[]> = {};
  const remove = jest.fn();
  return {
    remove,
    addListener: jest.fn((name: string, cb: (payload: unknown) => void) => {
      (listeners[name] ??= []).push(cb);
      return {
        remove: () => {
          remove();
          listeners[name] = (listeners[name] ?? []).filter((listener) => listener !== cb);
        },
      };
    }),
    emit(name, payload) {
      (listeners[name] ?? []).forEach((cb) => cb(payload));
    },
  };
}

beforeEach(() => {
  getScreen = jest.spyOn(Dimensions, 'get').mockReturnValue(screenSize(100, 100));
  getPixelRatio = jest.spyOn(PixelRatio, 'get').mockReturnValue(1);
  requireNativeModule.mockReset();
  requireNativeModule.mockReturnValue(null);
  register.mockReset();
});

afterEach(() => jest.restoreAllMocks());

function state(
  over: Partial<{
    threshold: number;
    includeUrlParams: boolean;
    reported: Set<string>;
    observe: FakeClient;
  }> = {}
): IntegrationState {
  return {
    threshold: 2,
    includeUrlParams: false,
    reported: new Set<string>(),
    observe: makeClient(),
    ...over,
  };
}

function image(
  width: number,
  height = width,
  url = 'https://example.com/a.png',
  pixelRatio = 1
): LoadedImage {
  return { url, width, height, screenWidth: 100, screenHeight: 100, pixelRatio };
}

describe('reportIfOversized', () => {
  it('logs a warning once when the image area exceeds the screen budget times the ratio', () => {
    const observe = makeClient();

    // budget 10000 × ratio 3 = 30000; 200×200 = 40000 > 30000
    reportIfOversized(
      state({ threshold: 3, observe }),
      image(200, 200, 'https://example.com/a.png', 1)
    );

    expect(observe.logEvent).toHaveBeenCalledTimes(1);
    const [event] = observe.logEvent.mock.calls[0];
    expect(event.name).toBe('expo-image.oversized');
    expect(event.displayName).toBe('Oversized image loaded');
    expect(event.severity).toBe('warn');
    expect(event.attributes).toMatchObject({
      url: 'https://example.com/a.png',
      imageWidth: 200,
      imageHeight: 200,
      screenWidth: 100,
      screenHeight: 100,
      pixelRatio: 1,
    });
  });

  it('does not log when the image area is within the budget', () => {
    const observe = makeClient();

    // budget 10000 × ratio 3 = 30000; 150×150 = 22500 < 30000
    reportIfOversized(state({ threshold: 3, observe }), image(150));

    expect(observe.logEvent).not.toHaveBeenCalled();
  });

  it('squares the device pixel ratio in the budget', () => {
    const observe = makeClient();
    const s = state({ threshold: 2, observe });

    // screen 100×100 @3x → budget 100*100*3*3 = 90000; ratio 2 → 180000
    reportIfOversized(s, image(400, 400, 'https://example.com/a.png', 3)); // 160000 < 180000
    expect(observe.logEvent).not.toHaveBeenCalled();

    reportIfOversized(s, image(450, 450, 'https://example.com/b.png', 3)); // 202500 > 180000
    expect(observe.logEvent).toHaveBeenCalledTimes(1);
  });

  it('reports each source url at most once', () => {
    const observe = makeClient();
    const s = state({ threshold: 2, observe });

    reportIfOversized(s, image(1000));
    reportIfOversized(s, image(1000));

    expect(observe.logEvent).toHaveBeenCalledTimes(1);
  });

  it('reports distinct oversized urls independently', () => {
    const observe = makeClient();
    const s = state({ threshold: 2, observe });

    reportIfOversized(s, image(1000, 1000, 'https://example.com/a.png'));
    reportIfOversized(s, image(1000, 1000, 'https://example.com/b.png'));

    expect(observe.logEvent).toHaveBeenCalledTimes(2);
  });

  it('does not log when the area exactly equals the budget times the ratio', () => {
    const observe = makeClient();

    // budget 10000 × ratio 2 = 20000; 200×100 = 20000 — strictly greater is required
    reportIfOversized(state({ threshold: 2, observe }), image(200, 100));

    expect(observe.logEvent).not.toHaveBeenCalled();
  });

  it('does not log or throw when the image has no measurable size', () => {
    const observe = makeClient();

    expect(() => reportIfOversized(state({ observe }), image(0))).not.toThrow();
    expect(observe.logEvent).not.toHaveBeenCalled();
  });

  it('strips the query and fragment from the reported url by default', () => {
    const observe = makeClient();

    reportIfOversized(
      state({ observe }),
      image(1000, 1000, 'https://example.com/a.png?token=secret#frag')
    );

    expect(observe.logEvent).toHaveBeenCalledTimes(1);
    expect(observe.logEvent.mock.calls[0][0].attributes.url).toBe('https://example.com/a.png');
  });

  it('dedups on the stripped url so signed variants of one image report once', () => {
    const observe = makeClient();
    const s = state({ observe });

    reportIfOversized(s, image(1000, 1000, 'https://example.com/a.png?token=1'));
    reportIfOversized(s, image(1000, 1000, 'https://example.com/a.png?token=2'));

    expect(observe.logEvent).toHaveBeenCalledTimes(1);
  });

  it('reports the full url when includeUrlParams is enabled', () => {
    const observe = makeClient();
    const s = state({ observe, includeUrlParams: true });

    reportIfOversized(s, image(1000, 1000, 'https://example.com/a.png?w=4000'));

    expect(observe.logEvent.mock.calls[0][0].attributes.url).toBe(
      'https://example.com/a.png?w=4000'
    );
  });

  it('dedups on the full url when includeUrlParams is enabled', () => {
    const observe = makeClient();
    const s = state({ observe, includeUrlParams: true });

    reportIfOversized(s, image(1000, 1000, 'https://example.com/a.png?id=1'));
    reportIfOversized(s, image(1000, 1000, 'https://example.com/a.png?id=2'));

    expect(observe.logEvent).toHaveBeenCalledTimes(2);
  });

  it('reports file: urls', () => {
    const observe = makeClient();

    reportIfOversized(state({ observe }), image(1000, 1000, 'file:///var/app/assets/hero.png'));

    expect(observe.logEvent.mock.calls[0][0].attributes.url).toBe(
      'file:///var/app/assets/hero.png'
    );
  });

  it('reports bundled android.resource: urls', () => {
    const observe = makeClient();

    reportIfOversized(
      state({ observe }),
      image(1000, 1000, 'android.resource://com.example.app/2131165280')
    );

    expect(observe.logEvent.mock.calls[0][0].attributes.url).toBe(
      'android.resource://com.example.app/2131165280'
    );
  });

  it('never reports urls outside the http, https, file, and android.resource schemes', () => {
    const observe = makeClient();
    const s = state({ observe });

    reportIfOversized(s, image(1000, 1000, 'ph://ED7AC36B-A150-4C38-BB8C-B6D696F4F2ED/L0/001'));
    reportIfOversized(s, image(1000, 1000, 'content://media/external/images/media/12'));

    expect(observe.logEvent).not.toHaveBeenCalled();
  });

  it('flags a query-stripped url with urlSanitized', () => {
    const observe = makeClient();

    reportIfOversized(state({ observe }), image(1000, 1000, 'https://example.com/a.png?token=1'));

    expect(observe.logEvent.mock.calls[0][0].attributes.urlSanitized).toBe(true);
  });

  it('flags a credential-stripped url with urlSanitized even when includeUrlParams is enabled', () => {
    const observe = makeClient();
    const s = state({ observe, includeUrlParams: true });

    reportIfOversized(s, image(1000, 1000, 'https://user:pass@example.com/a.png?w=4000'));

    expect(observe.logEvent.mock.calls[0][0].attributes.urlSanitized).toBe(true);
  });

  it('reports urlSanitized as false when the url is unchanged', () => {
    const observe = makeClient();

    reportIfOversized(state({ observe }), image(1000, 1000, 'https://example.com/a.png'));

    expect(observe.logEvent.mock.calls[0][0].attributes.urlSanitized).toBe(false);
  });

  it('never reports data: urls', () => {
    const observe = makeClient();

    reportIfOversized(state({ observe }), image(1000, 1000, 'data:image/png;base64,aGVsbG8='));

    expect(observe.logEvent).not.toHaveBeenCalled();
  });

  it('never reports data: urls even when includeUrlParams is enabled', () => {
    const observe = makeClient();
    const s = state({ observe, includeUrlParams: true });

    reportIfOversized(s, image(1000, 1000, 'data:image/png;base64,aGVsbG8='));

    expect(observe.logEvent).not.toHaveBeenCalled();
  });

  it('strips basic-auth credentials from the reported url', () => {
    const observe = makeClient();

    reportIfOversized(
      state({ observe }),
      image(1000, 1000, 'https://user:pass@example.com/a.png?token=1')
    );

    expect(observe.logEvent.mock.calls[0][0].attributes.url).toBe('https://example.com/a.png');
  });

  it('strips credentials that contain an unencoded @', () => {
    const observe = makeClient();

    reportIfOversized(
      state({ observe }),
      image(1000, 1000, 'https://user:pa@ss@example.com/a.png')
    );

    expect(observe.logEvent.mock.calls[0][0].attributes.url).toBe('https://example.com/a.png');
  });

  it('strips credentials even when includeUrlParams is enabled', () => {
    const observe = makeClient();
    const s = state({ observe, includeUrlParams: true });

    reportIfOversized(s, image(1000, 1000, 'https://user:pass@example.com/a.png?w=4000'));

    expect(observe.logEvent.mock.calls[0][0].attributes.url).toBe(
      'https://example.com/a.png?w=4000'
    );
  });

  it('keeps an @ that is part of the path or query', () => {
    const observe = makeClient();
    const s = state({ observe, includeUrlParams: true });

    reportIfOversized(s, image(1000, 1000, 'https://example.com/img@2x.png'));
    reportIfOversized(s, image(1000, 1000, 'https://example.com?email=a@b.com'));

    expect(observe.logEvent.mock.calls[0][0].attributes.url).toBe('https://example.com/img@2x.png');
    expect(observe.logEvent.mock.calls[1][0].attributes.url).toBe(
      'https://example.com/?email=a@b.com'
    );
  });

  it('reports urls in normalized form without flagging them as sanitized', () => {
    const observe = makeClient();

    reportIfOversized(state({ observe }), image(1000, 1000, 'HTTPS://EXAMPLE.com/a.png'));

    const attributes = observe.logEvent.mock.calls[0][0].attributes;
    expect(attributes.url).toBe('https://example.com/a.png');
    expect(attributes.urlSanitized).toBe(false);
  });

  it('never reports an unparseable url', () => {
    const observe = makeClient();

    // The scheme-less name React Native gives a bundled asset on Android in release builds.
    reportIfOversized(state({ observe }), image(1000, 1000, 'src_assets_hero'));

    expect(observe.logEvent).not.toHaveBeenCalled();
  });
});

describe('handleImageLoaded', () => {
  it('pairs the loaded image with the current screen size and forwards it to report', () => {
    getScreen.mockReturnValue(screenSize(120, 240));
    getPixelRatio.mockReturnValue(3);
    const report = jest.fn();
    const s = state();

    handleImageLoaded(s, { url: 'https://example.com/a.png', width: 300, height: 300 }, report);

    expect(report).toHaveBeenCalledWith(s, {
      url: 'https://example.com/a.png',
      width: 300,
      height: 300,
      screenWidth: 120,
      screenHeight: 240,
      pixelRatio: 3,
    });
  });
});

function setupWith(
  config: ExpoImageIntegrationConfig,
  {
    imageModule = makeImageModule(),
    observe = makeClient(),
    handle,
  }: {
    imageModule?: FakeImageModule;
    observe?: FakeClient;
    handle?: typeof handleImageLoaded;
  } = {}
) {
  const teardown = setup(imageModule, { config, observe }, handle);
  return { imageModule, observe, teardown };
}

describe('setup', () => {
  it('subscribes to imageLoaded and reads the oversize threshold from the config', () => {
    const handle = jest.fn();
    const { imageModule } = setupWith({ oversizeThreshold: 3 }, { handle });

    expect(imageModule.addListener).toHaveBeenCalledWith(IMAGE_LOADED, expect.any(Function));
    imageModule.emit(IMAGE_LOADED, { url: 'https://example.com/a.png', width: 1, height: 1 });
    expect(handle.mock.calls[0][0].threshold).toBe(3);
  });

  it('uses the default oversize threshold of 1.5 and keeps url params disabled', () => {
    const handle = jest.fn();
    const { imageModule } = setupWith({}, { handle });

    imageModule.emit(IMAGE_LOADED, { url: 'https://example.com/a.png', width: 1, height: 1 });

    expect(handle.mock.calls[0][0]).toMatchObject({ threshold: 1.5, includeUrlParams: false });
  });

  it('reads includeUrlParams from the config', () => {
    const handle = jest.fn();
    const { imageModule } = setupWith({ includeUrlParams: true }, { handle });

    imageModule.emit(IMAGE_LOADED, { url: 'https://example.com/a.png', width: 1, height: 1 });

    expect(handle.mock.calls[0][0].includeUrlParams).toBe(true);
  });

  it('unsubscribes in the teardown', () => {
    const { imageModule, teardown } = setupWith({});

    teardown();

    expect(imageModule.remove).toHaveBeenCalledTimes(1);
  });

  it('starts each setup with an empty dedup set', () => {
    const imageModule = makeImageModule();
    const observe = makeClient();
    const big = { url: 'https://example.com/big.png', width: 300, height: 300 };

    const first = setupWith({}, { imageModule, observe });
    imageModule.emit(IMAGE_LOADED, big);
    first.teardown();
    setupWith({}, { imageModule, observe });
    imageModule.emit(IMAGE_LOADED, big);

    expect(observe.logEvent).toHaveBeenCalledTimes(2);
  });

  it('routes a native imageLoaded event through the default handler to logEvent', () => {
    // screen 100×100pt @1x → budget 10000; default ratio 1.5 → 15000
    const { imageModule, observe } = setupWith({});

    imageModule.emit(IMAGE_LOADED, {
      url: 'https://example.com/big.png',
      width: 300,
      height: 300,
    });

    expect(observe.logEvent).toHaveBeenCalledTimes(1);
    expect(observe.logEvent.mock.calls[0][0].attributes).toMatchObject({
      url: 'https://example.com/big.png',
      imageWidth: 300,
      imageHeight: 300,
      screenWidth: 100,
      screenHeight: 100,
      pixelRatio: 1,
    });
  });
});

describe('initObserveIntegrationIfNeeded', () => {
  // The module keeps a registered flag, so each test loads a fresh copy.
  function loadInit(): () => void {
    let init: () => void = () => {};
    jest.isolateModules(() => {
      init = require('../observe').initObserveIntegrationIfNeeded;
    });
    return init;
  }

  it('registers the expo-image integration once across repeated calls', () => {
    requireNativeModule.mockReturnValue(makeImageModule());
    const init = loadInit();

    init();
    init();

    expect(register).toHaveBeenCalledTimes(1);
    expect(register.mock.calls[0][0].name).toBe('expo-image');
  });

  it('sets up against the ExpoImage native module', () => {
    const imageModule = makeImageModule();
    requireNativeModule.mockReturnValue(imageModule);
    loadInit()();

    const integration: ObserveIntegration<ExpoImageIntegrationConfig> = register.mock.calls[0][0];
    const teardown = integration.setup({ config: {}, observe: makeClient() });

    expect(requireNativeModule).toHaveBeenCalledWith('ExpoImage');
    expect(imageModule.addListener).toHaveBeenCalledWith(IMAGE_LOADED, expect.any(Function));
    expect(teardown).toEqual(expect.any(Function));
  });

  it('does not register when the ExpoImage native module is missing', () => {
    loadInit()();

    expect(register).not.toHaveBeenCalled();
  });
});
