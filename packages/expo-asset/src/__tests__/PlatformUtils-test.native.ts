describe('PlatformUtils', () => {
  const originalExpo = globalThis.expo;

  afterEach(() => {
    jest.resetModules();
    globalThis.expo = originalExpo;
  });

  it('does not call requireNativeModule to detect Expo Go', () => {
    const requireNativeModule = jest.fn(() => {
      throw new Error("Cannot find native module 'ExpoGo'");
    });
    const requireOptionalNativeModule = jest.fn(() => null);

    jest.doMock('expo-modules-core', () => ({
      ...jest.requireActual('expo-modules-core'),
      requireNativeModule,
      requireOptionalNativeModule,
    }));

    globalThis.expo = { ...(originalExpo ?? {}), modules: {} } as typeof globalThis.expo;

    const { IS_ENV_WITH_LOCAL_ASSETS } = require('../PlatformUtils');

    expect(requireNativeModule).not.toHaveBeenCalled();
    expect(requireOptionalNativeModule).toHaveBeenCalledWith('ExpoUpdates');
    expect(requireOptionalNativeModule).not.toHaveBeenCalledWith('ExpoGo');
    expect(IS_ENV_WITH_LOCAL_ASSETS).toBe(false);
  });

  it('sets IS_ENV_WITH_LOCAL_ASSETS to true when globalThis.expo.modules.ExpoGo is present', () => {
    jest.doMock('expo-modules-core', () => ({
      ...jest.requireActual('expo-modules-core'),
      requireOptionalNativeModule: jest.fn(() => null),
    }));

    globalThis.expo = {
      ...(originalExpo ?? {}),
      modules: { ExpoGo: {} },
    } as typeof globalThis.expo;

    const { IS_ENV_WITH_LOCAL_ASSETS } = require('../PlatformUtils');

    expect(IS_ENV_WITH_LOCAL_ASSETS).toBe(true);
  });
});
