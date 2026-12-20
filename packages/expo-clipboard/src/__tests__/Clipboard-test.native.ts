import * as Clipboard from '../Clipboard';

describe('Clipboard', () => {
  it('getStringAsync', () => {
    expect(Clipboard.getStringAsync).toBeDefined();
  });
  it('setStringAsync', () => {
    expect(Clipboard.setStringAsync).toBeDefined();
  });
  it('addClipboardListener', () => {
    expect(Clipboard.addClipboardListener).toBeDefined();
  });
  it('removeClipboardListener', () => {
    expect(Clipboard.removeClipboardListener).toBeDefined();
  });

  it('loads when the app has no native package object for expo-clipboard', () => {
    const nativePackage = globalThis.expo.packages['expo-clipboard'];
    delete globalThis.expo.packages['expo-clipboard'];
    try {
      jest.isolateModules(() => {
        expect(require('../Clipboard').getStringAsync).toBeDefined();
      });
    } finally {
      globalThis.expo.packages['expo-clipboard'] = nativePackage;
    }
  });
});
