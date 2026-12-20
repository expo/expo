import { requireNativeModule, requireOptionalNative } from 'expo';

// The package's `src/__mocks__/expo.ts` replaces `expo` in its tests. These tests check the mocks that
// jest-expo gives the apps, so they use the real `expo`.
jest.unmock('expo');

describe('Jest mocks of the native package', () => {
  it('returns the same module from the package object and from requireNativeModule', () => {
    const ExpoUI = requireNativeModule('ExpoUI');
    expect(requireOptionalNative<any>('@expo/ui')?.ExpoUI).toBe(ExpoUI);
    expect(jest.isMockFunction(ExpoUI.completeRefresh)).toBe(true);
  });

  it('has the views of the package', () => {
    const nativePackage = requireOptionalNative<any>('@expo/ui');
    expect(nativePackage?.ListView).toBeDefined();
    expect(nativePackage?.UnknownView).toBeUndefined();
  });
});
