Object.defineProperty(exports, '__esModule', { value: true });
exports.default = exports.__INTERNAL_VIEW_CONFIG = exports.Commands = void 0;
var _reactNative = require('react-native');
var NativeComponentRegistry = require('react-native/Libraries/NativeComponent/NativeComponentRegistry');
var _require = require('react-native/Libraries/NativeComponent/ViewConfigIgnore'),
  ConditionallyIgnoredEventHandlers = _require.ConditionallyIgnoredEventHandlers;
var _require2 = require('react-native/Libraries/ReactNative/RendererProxy'),
  dispatchCommand = _require2.dispatchCommand;
var nativeComponentName = 'RNCWebView';
var __INTERNAL_VIEW_CONFIG = (exports.__INTERNAL_VIEW_CONFIG = {
  uiViewClassName: 'RNCWebView',
  directEventTypes: {
    topContentSizeChange: { registrationName: 'onContentSizeChange' },
    topRenderProcessGone: { registrationName: 'onRenderProcessGone' },
    topContentProcessDidTerminate: { registrationName: 'onContentProcessDidTerminate' },
    topCustomMenuSelection: { registrationName: 'onCustomMenuSelection' },
    topFileDownload: { registrationName: 'onFileDownload' },
    topLoadingError: { registrationName: 'onLoadingError' },
    topLoadingSubResourceError: { registrationName: 'onLoadingSubResourceError' },
    topLoadingFinish: { registrationName: 'onLoadingFinish' },
    topLoadingProgress: { registrationName: 'onLoadingProgress' },
    topLoadingStart: { registrationName: 'onLoadingStart' },
    topHttpError: { registrationName: 'onHttpError' },
    topMessage: { registrationName: 'onMessage' },
    topOpenWindow: { registrationName: 'onOpenWindow' },
    topScroll: { registrationName: 'onScroll' },
    topShouldStartLoadWithRequest: { registrationName: 'onShouldStartLoadWithRequest' },
  },
  validAttributes: {
    allowFileAccess: true,
    allowsProtectedMedia: true,
    allowsFullscreenVideo: true,
    androidLayerType: true,
    cacheMode: true,
    domStorageEnabled: true,
    downloadingMessage: true,
    forceDarkOn: true,
    geolocationEnabled: true,
    lackPermissionToDownloadMessage: true,
    messagingModuleName: true,
    minimumFontSize: true,
    mixedContentMode: true,
    nestedScrollEnabled: true,
    overScrollMode: true,
    saveFormDataDisabled: true,
    scalesPageToFit: true,
    setBuiltInZoomControls: true,
    setDisplayZoomControls: true,
    setSupportMultipleWindows: true,
    textZoom: true,
    thirdPartyCookiesEnabled: true,
    hasOnScroll: true,
    allowingReadAccessToURL: true,
    allowsBackForwardNavigationGestures: true,
    allowsInlineMediaPlayback: true,
    allowsPictureInPictureMediaPlayback: true,
    allowsAirPlayForMediaPlayback: true,
    allowsLinkPreview: true,
    automaticallyAdjustContentInsets: true,
    automaticallyAdjustsScrollIndicatorInsets: true,
    autoManageStatusBarEnabled: true,
    bounces: true,
    contentInset: true,
    contentInsetAdjustmentBehavior: true,
    contentMode: true,
    dataDetectorTypes: true,
    decelerationRate: true,
    directionalLockEnabled: true,
    enableApplePay: true,
    hideKeyboardAccessoryView: true,
    keyboardDisplayRequiresUserAction: true,
    limitsNavigationsToAppBoundDomains: true,
    mediaCapturePermissionGrantType: true,
    pagingEnabled: true,
    pullToRefreshEnabled: true,
    refreshControlLightMode: true,
    removeIosKeyboardObserver: true,
    scrollEnabled: true,
    sharedCookiesEnabled: true,
    textInteractionEnabled: true,
    useSharedProcessPool: true,
    menuItems: true,
    suppressMenuItems: true,
    hasOnFileDownload: true,
    fraudulentWebsiteWarningEnabled: true,
    allowFileAccessFromFileURLs: true,
    allowUniversalAccessFromFileURLs: true,
    applicationNameForUserAgent: true,
    basicAuthCredential: true,
    cacheEnabled: true,
    incognito: true,
    profile: true,
    injectedJavaScript: true,
    injectedJavaScriptBeforeContentLoaded: true,
    injectedJavaScriptForMainFrameOnly: true,
    injectedJavaScriptBeforeContentLoadedForMainFrameOnly: true,
    javaScriptCanOpenWindowsAutomatically: true,
    javaScriptEnabled: true,
    webviewDebuggingEnabled: true,
    mediaPlaybackRequiresUserAction: true,
    messagingEnabled: true,
    hasOnOpenWindowEvent: true,
    showsHorizontalScrollIndicator: true,
    showsVerticalScrollIndicator: true,
    indicatorStyle: true,
    newSource: true,
    userAgent: true,
    injectedJavaScriptObject: true,
    paymentRequestEnabled: true,
    ...ConditionallyIgnoredEventHandlers({
      onContentSizeChange: true,
      onRenderProcessGone: true,
      onContentProcessDidTerminate: true,
      onCustomMenuSelection: true,
      onFileDownload: true,
      onLoadingError: true,
      onLoadingSubResourceError: true,
      onLoadingFinish: true,
      onLoadingProgress: true,
      onLoadingStart: true,
      onHttpError: true,
      onMessage: true,
      onOpenWindow: true,
      onScroll: true,
      onShouldStartLoadWithRequest: true,
    }),
  },
});
var _default = (exports.default = NativeComponentRegistry.get(
  nativeComponentName,
  () => __INTERNAL_VIEW_CONFIG
));
var Commands = (exports.Commands = {
  goBack(ref) {
    dispatchCommand(ref, 'goBack', []);
  },
  goForward(ref) {
    dispatchCommand(ref, 'goForward', []);
  },
  reload(ref) {
    dispatchCommand(ref, 'reload', []);
  },
  stopLoading(ref) {
    dispatchCommand(ref, 'stopLoading', []);
  },
  injectJavaScript(ref, javascript) {
    dispatchCommand(ref, 'injectJavaScript', [javascript]);
  },
  requestFocus(ref) {
    dispatchCommand(ref, 'requestFocus', []);
  },
  postMessage(ref, data) {
    dispatchCommand(ref, 'postMessage', [data]);
  },
  loadUrl(ref, url) {
    dispatchCommand(ref, 'loadUrl', [url]);
  },
  clearFormData(ref) {
    dispatchCommand(ref, 'clearFormData', []);
  },
  clearCache(ref, includeDiskFiles) {
    dispatchCommand(ref, 'clearCache', [includeDiskFiles]);
  },
  clearHistory(ref) {
    dispatchCommand(ref, 'clearHistory', []);
  },
});
