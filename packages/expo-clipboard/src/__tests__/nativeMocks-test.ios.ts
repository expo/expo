import { requireNativeModule, requireOptionalNative } from 'expo';

import * as Clipboard from '../Clipboard';

describe('Jest mocks of the native package', () => {
  it('returns the same module from the package object and from requireNativeModule', () => {
    const ExpoClipboard = requireNativeModule('ExpoClipboard');
    expect(requireOptionalNative<any>('expo-clipboard')?.ExpoClipboard).toBe(ExpoClipboard);
    expect(jest.isMockFunction(ExpoClipboard.getStringAsync)).toBe(true);
  });

  it('has the views of the package', () => {
    const nativePackage = requireOptionalNative<any>('expo-clipboard');
    expect(nativePackage?.ClipboardPasteButton).toBeDefined();
    expect(nativePackage?.UnknownView).toBeUndefined();
  });

  it('sends the events of the module to the listeners', () => {
    const listener = jest.fn();
    const subscription = Clipboard.addClipboardListener(listener);
    requireNativeModule('ExpoClipboard').emit('onClipboardChanged', { contentTypes: [] });
    expect(listener).toHaveBeenCalledWith({ contentTypes: [] });
    subscription.remove();
  });
});
