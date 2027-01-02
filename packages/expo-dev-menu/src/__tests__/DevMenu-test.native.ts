describe('DevMenu (native)', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('when native module is unavailable (release builds)', () => {
    function loadDevMenuWithNullNativeModule() {
      jest.doMock('../ExpoDevMenu', () => ({
        __esModule: true,
        default: null,
      }));
      return require('../DevMenu') as typeof import('../DevMenu');
    }

    it('no-ops menu actions without throwing', () => {
      const DevMenu = loadDevMenuWithNullNativeModule();

      expect(() => DevMenu.openMenu()).not.toThrow();
      expect(() => DevMenu.hideMenu()).not.toThrow();
      expect(() => DevMenu.closeMenu()).not.toThrow();
      expect(() => DevMenu.setToolsButtonVisible(true)).not.toThrow();
      expect(() => jest.runOnlyPendingTimers()).not.toThrow();
    });

    it('resolves registerDevMenuItems without throwing', async () => {
      const DevMenu = loadDevMenuWithNullNativeModule();

      await expect(
        DevMenu.registerDevMenuItems([{ name: 'Custom Action', callback: jest.fn() }])
      ).resolves.toBeUndefined();
    });

    it('skips attaching listeners and timers when native module is null', () => {
      const ReactNative = require('react-native') as typeof import('react-native');
      const addListenerSpy = jest.spyOn(ReactNative.DeviceEventEmitter, 'addListener');

      loadDevMenuWithNullNativeModule();

      expect(addListenerSpy).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  describe('when native module is available', () => {
    function loadDevMenuWithMockNativeModule() {
      const mockNativeModule = {
        openMenu: jest.fn(),
        hideMenu: jest.fn(),
        closeMenu: jest.fn(),
        setToolsButtonVisible: jest.fn(),
        addDevMenuCallbacks: jest.fn().mockResolvedValue(undefined),
        setAvailableAppKeys: jest.fn(),
      };

      jest.doMock('../ExpoDevMenu', () => ({
        __esModule: true,
        default: mockNativeModule,
      }));

      const ReactNative = require('react-native') as typeof import('react-native');
      const DevMenu = require('../DevMenu') as typeof import('../DevMenu');
      return { DevMenu, mockNativeModule, ReactNative };
    }

    it('forwards menu methods to native module', () => {
      const { DevMenu, mockNativeModule } = loadDevMenuWithMockNativeModule();

      DevMenu.openMenu();
      DevMenu.hideMenu();
      DevMenu.closeMenu();
      DevMenu.setToolsButtonVisible(false);

      expect(mockNativeModule.openMenu).toHaveBeenCalledTimes(1);
      expect(mockNativeModule.hideMenu).toHaveBeenCalledTimes(1);
      expect(mockNativeModule.closeMenu).toHaveBeenCalledTimes(1);
      expect(mockNativeModule.setToolsButtonVisible).toHaveBeenCalledWith(false);
    });

    it('registers custom dev menu items and invokes callbacks on event', async () => {
      const { DevMenu, mockNativeModule, ReactNative } = loadDevMenuWithMockNativeModule();
      const callback = jest.fn();

      await DevMenu.registerDevMenuItems([
        { name: 'First', callback, shouldCollapse: false },
        { name: 'Second', callback: jest.fn() },
      ]);

      expect(mockNativeModule.addDevMenuCallbacks).toHaveBeenCalledWith([
        { name: 'First', shouldCollapse: false },
        { name: 'Second', shouldCollapse: undefined },
      ]);

      ReactNative.DeviceEventEmitter.emit('registeredCallbackFired', 'First');
      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('syncs registered app keys excluding LogBox', () => {
      const { mockNativeModule, ReactNative } = loadDevMenuWithMockNativeModule();
      jest
        .spyOn(ReactNative.AppRegistry, 'getAppKeys')
        .mockReturnValue(['main', 'LogBox', 'Widget']);

      jest.runOnlyPendingTimers();
      expect(mockNativeModule.setAvailableAppKeys).toHaveBeenCalledWith(['main', 'Widget']);

      mockNativeModule.setAvailableAppKeys.mockClear();
      ReactNative.DeviceEventEmitter.emit('componentSwitched');
      expect(mockNativeModule.setAvailableAppKeys).toHaveBeenCalledWith(['main', 'Widget']);
    });
  });
});
