Object.defineProperty(exports, '__esModule', { value: true });
exports.default = exports.WindowsCommands = exports.Commands = void 0;
var _reactNative = require('react-native');
var _NativeComponentRegistry = require('react-native/Libraries/NativeComponent/NativeComponentRegistry');
var Commands = (exports.Commands = (0, _reactNative.codegenNativeCommands)({
  supportedCommands: [
    'goBack',
    'goForward',
    'reload',
    'stopLoading',
    'injectJavaScript',
    'requestFocus',
    'postMessage',
    'loadUrl',
    'clearCache',
  ],
}));
var WindowsCommands = (exports.WindowsCommands = Commands);
var RCTWebView2 = (0, _NativeComponentRegistry.get)('RCTWebView2', () => ({
  uiViewClassName: 'RCTWebView2',
  bubblingEventTypes: {},
  directEventTypes: {
    topOpenWindow: { registrationName: 'onOpenWindow' },
    topSourceChanged: { registrationName: 'onSourceChanged' },
    topLoadingError: { registrationName: 'onLoadingError' },
    topLoadingFinish: { registrationName: 'onLoadingFinish' },
    topLoadingProgress: { registrationName: 'onLoadingProgress' },
    topLoadingStart: { registrationName: 'onLoadingStart' },
    topHttpError: { registrationName: 'onHttpError' },
    topMessage: { registrationName: 'onMessage' },
    topScroll: { registrationName: 'onScroll' },
    topShouldStartLoadWithRequest: { registrationName: 'onShouldStartLoadWithRequest' },
  },
  validAttributes: {
    testID: true,
    linkHandlingEnabled: true,
    cacheEnabled: true,
    incognito: true,
    injectedJavaScript: true,
    injectedJavaScriptBeforeContentLoaded: true,
    injectedJavaScriptForMainFrameOnly: true,
    injectedJavaScriptBeforeContentLoadedForMainFrameOnly: true,
    javaScriptCanOpenWindowsAutomatically: true,
    javaScriptEnabled: true,
    mediaPlaybackRequiresUserAction: true,
    webviewDebuggingEnabled: true,
    messagingEnabled: true,
    showsHorizontalScrollIndicator: true,
    showsVerticalScrollIndicator: true,
    newSource: true,
    sourceHeaders: true,
    basicAuthCredential: true,
    userAgent: true,
    applicationNameForUserAgent: true,
  },
}));
var _default = (exports.default = RCTWebView2);
console.warn(
  "Deep imports from the 'react-native' package are deprecated ('react-native/Libraries/NativeComponent/NativeComponentRegistry'). Source: /home/runner/work/react-native-webview/react-native-webview/packages/react-native-webview/src/RCTWebView2NativeComponent.windows.ts 12:0"
);
