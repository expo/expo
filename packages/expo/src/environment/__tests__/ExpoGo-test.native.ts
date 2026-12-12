describe('ExpoGo', () => {
  it('returns false and null without calling requireNativeModule when ExpoGo is absent', () => {
    const requireOptionalNativeModule = jest.fn(() => null);
    const requireNativeModule = jest.fn(() => {
      throw new Error("Cannot find native module 'ExpoGo'");
    });

    jest.isolateModules(() => {
      jest.doMock('expo-modules-core', () => ({
        requireOptionalNativeModule,
        requireNativeModule,
      }));

      const { isRunningInExpoGo, getExpoGoProjectConfig } = require('../ExpoGo');

      expect(isRunningInExpoGo()).toBe(false);
      expect(getExpoGoProjectConfig()).toBeNull();
      expect(requireOptionalNativeModule).toHaveBeenCalledWith('ExpoGo');
      expect(requireNativeModule).not.toHaveBeenCalled();
    });
  });

  it('returns true and projectConfig when ExpoGo is present', () => {
    const projectConfig = { mainModuleName: 'main' };
    const requireOptionalNativeModule = jest.fn(() => ({
      expoVersion: '1.0.0',
      projectConfig,
    }));
    const requireNativeModule = jest.fn(() => {
      throw new Error('Unexpected requireNativeModule call');
    });

    jest.isolateModules(() => {
      jest.doMock('expo-modules-core', () => ({
        requireOptionalNativeModule,
        requireNativeModule,
      }));

      const { isRunningInExpoGo, getExpoGoProjectConfig } = require('../ExpoGo');

      expect(isRunningInExpoGo()).toBe(true);
      expect(getExpoGoProjectConfig()).toEqual(projectConfig);
      expect(requireOptionalNativeModule).toHaveBeenCalledWith('ExpoGo');
      expect(requireNativeModule).not.toHaveBeenCalled();
    });
  });
});
