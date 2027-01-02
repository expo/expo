import invariant from 'invariant';

import type { NativeURLListener, URLListener } from './Linking.types';

export default {
  addEventListener(type: 'url', listener: URLListener): { remove(): void } {
    // Do nothing in Node.js environments
    if (typeof window === 'undefined') {
      return { remove() {} };
    }

    invariant(type === 'url', `Linking.addEventListener(): ${type} is not a valid event`);
    let lastURL = window.location.href;
    const nativeListener: NativeURLListener = (nativeEvent) => {
      const url = window.location.href;
      if (url === lastURL) {
        return;
      }
      lastURL = url;
      listener({ url, nativeEvent });
    };
    window.addEventListener('message', nativeListener, false);
    return {
      remove: () => {
        window.removeEventListener('message', nativeListener, false);
      },
    };
  },

  async canOpenURL(): Promise<boolean> {
    // In reality this should be able to return false for links like `chrome://` on chrome.
    return true;
  },

  async getInitialURL(): Promise<string> {
    if (typeof window === 'undefined') return '';
    return window.location.href;
  },

  async openURL(url: string): Promise<void> {
    if (typeof window !== 'undefined') {
      // @ts-ignore
      window.location = new URL(url, window.location).toString();
    }
  },
};
