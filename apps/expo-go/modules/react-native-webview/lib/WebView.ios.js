var _interopRequireDefault = require('@babel/runtime/helpers/interopRequireDefault');
Object.defineProperty(exports, '__esModule', { value: true });
exports.default = void 0;
var _asyncToGenerator2 = _interopRequireDefault(require('@babel/runtime/helpers/asyncToGenerator'));
var _react = _interopRequireWildcard(require('react'));
var _reactNative = require('react-native');
var _invariant = _interopRequireDefault(require('invariant'));
var _RNCWebViewNativeComponent = _interopRequireWildcard(require('./RNCWebViewNativeComponent'));
var _NativeRNCWebViewModule = _interopRequireDefault(require('./NativeRNCWebViewModule'));
var _WebViewShared = require('./WebViewShared');
var _WebView = _interopRequireDefault(require('./WebView.styles'));
var _jsxRuntime = require('react/jsx-runtime');
var _jsxFileName =
  '/home/runner/work/react-native-webview/react-native-webview/packages/react-native-webview/src/WebView.ios.tsx';
function _interopRequireWildcard(e, t) {
  if ('function' == typeof WeakMap)
    var r = new WeakMap(),
      n = new WeakMap();
  return (_interopRequireWildcard = function (e, t) {
    if (!t && e && e.__esModule) return e;
    var o,
      i,
      f = { __proto__: null, default: e };
    if (null === e || ('object' != typeof e && 'function' != typeof e)) return f;
    if ((o = t ? n : r)) {
      if (o.has(e)) return o.get(e);
      o.set(e, f);
    }
    for (var _t in e)
      'default' !== _t &&
        {}.hasOwnProperty.call(e, _t) &&
        ((i = (o = Object.defineProperty) && Object.getOwnPropertyDescriptor(e, _t)) &&
        (i.get || i.set)
          ? o(f, _t, i)
          : (f[_t] = e[_t]));
    return f;
  })(e, t);
}
var resolveAssetSource = (source) => _reactNative.Image.resolveAssetSource(source);
var processDecelerationRate = (decelerationRate) => {
  var newDecelerationRate = decelerationRate;
  if (newDecelerationRate === 'normal') {
    newDecelerationRate = 0.998;
  } else if (newDecelerationRate === 'fast') {
    newDecelerationRate = 0.99;
  }
  return newDecelerationRate;
};
var useWarnIfChanges = (value, name) => {
  var ref = (0, _react.useRef)(value);
  (0, _react.useEffect)(() => {
    if (ref.current !== value) {
      console.warn(`Changes to property ${name} do nothing after the initial render.`);
      ref.current = value;
    }
  }, [value, name]);
};
var WebViewComponent = (0, _react.forwardRef)(
  (
    {
      fraudulentWebsiteWarningEnabled = true,
      javaScriptEnabled = true,
      cacheEnabled = true,
      originWhitelist = _WebViewShared.defaultOriginWhitelist,
      useSharedProcessPool = true,
      textInteractionEnabled = true,
      injectedJavaScript,
      injectedJavaScriptBeforeContentLoaded,
      injectedJavaScriptForMainFrameOnly = true,
      injectedJavaScriptBeforeContentLoadedForMainFrameOnly = true,
      injectedJavaScriptObject,
      startInLoadingState,
      onNavigationStateChange,
      onLoadStart,
      onError,
      onLoad,
      onLoadEnd,
      onLoadProgress,
      onContentProcessDidTerminate: onContentProcessDidTerminateProp,
      onFileDownload,
      onHttpError: onHttpErrorProp,
      onMessage: onMessageProp,
      onOpenWindow: onOpenWindowProp,
      renderLoading,
      renderError,
      style,
      containerStyle,
      source,
      nativeConfig,
      allowsInlineMediaPlayback,
      allowsPictureInPictureMediaPlayback = true,
      allowsAirPlayForMediaPlayback,
      mediaPlaybackRequiresUserAction,
      dataDetectorTypes,
      incognito,
      decelerationRate: decelerationRateProp,
      onShouldStartLoadWithRequest: onShouldStartLoadWithRequestProp,
      removeIosKeyboardObserver,
      ...otherProps
    },
    ref
  ) => {
    var webViewRef = (0, _react.useRef)(null);
    var onShouldStartLoadWithRequestCallback = (0, _react.useCallback)(
      (shouldStart, _url, lockIdentifier = 0) => {
        _NativeRNCWebViewModule.default.shouldStartLoadWithLockIdentifier(
          shouldStart,
          lockIdentifier
        );
      },
      []
    );
    var _useWebViewLogic = (0, _WebViewShared.useWebViewLogic)({
        onNavigationStateChange,
        onLoad,
        onError,
        onHttpErrorProp,
        onLoadEnd,
        onLoadProgress,
        onLoadStart,
        onMessageProp,
        onOpenWindowProp,
        startInLoadingState,
        originWhitelist,
        onShouldStartLoadWithRequestProp,
        onShouldStartLoadWithRequestCallback,
        onContentProcessDidTerminateProp,
      }),
      onLoadingStart = _useWebViewLogic.onLoadingStart,
      onShouldStartLoadWithRequest = _useWebViewLogic.onShouldStartLoadWithRequest,
      onMessage = _useWebViewLogic.onMessage,
      viewState = _useWebViewLogic.viewState,
      setViewState = _useWebViewLogic.setViewState,
      lastErrorEvent = _useWebViewLogic.lastErrorEvent,
      onHttpError = _useWebViewLogic.onHttpError,
      onLoadingError = _useWebViewLogic.onLoadingError,
      onLoadingFinish = _useWebViewLogic.onLoadingFinish,
      onLoadingProgress = _useWebViewLogic.onLoadingProgress,
      onOpenWindow = _useWebViewLogic.onOpenWindow,
      onContentProcessDidTerminate = _useWebViewLogic.onContentProcessDidTerminate;
    (0, _react.useImperativeHandle)(
      ref,
      () => ({
        goForward: () =>
          webViewRef.current && _RNCWebViewNativeComponent.Commands.goForward(webViewRef.current),
        goBack: () =>
          webViewRef.current && _RNCWebViewNativeComponent.Commands.goBack(webViewRef.current),
        reload: () => {
          setViewState('LOADING');
          if (webViewRef.current) {
            _RNCWebViewNativeComponent.Commands.reload(webViewRef.current);
          }
        },
        stopLoading: () =>
          webViewRef.current && _RNCWebViewNativeComponent.Commands.stopLoading(webViewRef.current),
        postMessage: (data) =>
          webViewRef.current &&
          _RNCWebViewNativeComponent.Commands.postMessage(webViewRef.current, data),
        injectJavaScript: (data) =>
          webViewRef.current &&
          _RNCWebViewNativeComponent.Commands.injectJavaScript(webViewRef.current, data),
        requestFocus: () =>
          webViewRef.current &&
          _RNCWebViewNativeComponent.Commands.requestFocus(webViewRef.current),
        clearCache: (includeDiskFiles) =>
          webViewRef.current &&
          _RNCWebViewNativeComponent.Commands.clearCache(webViewRef.current, includeDiskFiles),
      }),
      [setViewState, webViewRef]
    );
    useWarnIfChanges(allowsInlineMediaPlayback, 'allowsInlineMediaPlayback');
    useWarnIfChanges(allowsPictureInPictureMediaPlayback, 'allowsPictureInPictureMediaPlayback');
    useWarnIfChanges(allowsAirPlayForMediaPlayback, 'allowsAirPlayForMediaPlayback');
    useWarnIfChanges(incognito, 'incognito');
    useWarnIfChanges(mediaPlaybackRequiresUserAction, 'mediaPlaybackRequiresUserAction');
    useWarnIfChanges(dataDetectorTypes, 'dataDetectorTypes');
    useWarnIfChanges(removeIosKeyboardObserver, 'removeIosKeyboardObserver');
    var otherView = null;
    if (viewState === 'LOADING') {
      otherView = (renderLoading || _WebViewShared.defaultRenderLoading)();
    } else if (viewState === 'ERROR') {
      var _lastErrorEvent$code, _lastErrorEvent$descr;
      (0, _invariant.default)(lastErrorEvent != null, 'lastErrorEvent expected to be non-null');
      otherView = (renderError || _WebViewShared.defaultRenderError)(
        lastErrorEvent == null ? void 0 : lastErrorEvent.domain,
        (_lastErrorEvent$code = lastErrorEvent == null ? void 0 : lastErrorEvent.code) != null
          ? _lastErrorEvent$code
          : 0,
        (_lastErrorEvent$descr = lastErrorEvent == null ? void 0 : lastErrorEvent.description) !=
          null
          ? _lastErrorEvent$descr
          : ''
      );
    }
    var webViewStyles = [_WebView.default.container, _WebView.default.webView, style];
    var webViewContainerStyle = [_WebView.default.container, containerStyle];
    var decelerationRate = processDecelerationRate(decelerationRateProp);
    var NativeWebView =
      (nativeConfig == null ? void 0 : nativeConfig.component) ||
      _RNCWebViewNativeComponent.default;
    var sourceResolved = resolveAssetSource(source);
    var newSource =
      typeof sourceResolved === 'object'
        ? Object.entries(sourceResolved).reduce((prev, [currKey, currValue]) => {
            return {
              ...prev,
              [currKey]:
                currKey === 'headers' && currValue && typeof currValue === 'object'
                  ? Object.entries(currValue).map(([key, value]) => {
                      return { name: key, value };
                    })
                  : currValue,
            };
          }, {})
        : sourceResolved;
    var webView = (0, _jsxRuntime.jsx)(
      NativeWebView,
      {
        ...otherProps,
        fraudulentWebsiteWarningEnabled: fraudulentWebsiteWarningEnabled,
        javaScriptEnabled: javaScriptEnabled,
        cacheEnabled: cacheEnabled,
        useSharedProcessPool: useSharedProcessPool,
        textInteractionEnabled: textInteractionEnabled,
        decelerationRate: decelerationRate,
        messagingEnabled: typeof onMessageProp === 'function',
        messagingModuleName: '',
        onLoadingError: onLoadingError,
        onLoadingFinish: onLoadingFinish,
        onLoadingProgress: onLoadingProgress,
        onFileDownload: onFileDownload,
        onLoadingStart: onLoadingStart,
        onHttpError: onHttpError,
        onMessage: onMessage,
        onOpenWindow: onOpenWindowProp && onOpenWindow,
        hasOnOpenWindowEvent: onOpenWindowProp !== undefined,
        onShouldStartLoadWithRequest: onShouldStartLoadWithRequest,
        onContentProcessDidTerminate: onContentProcessDidTerminate,
        injectedJavaScript: injectedJavaScript,
        injectedJavaScriptBeforeContentLoaded: injectedJavaScriptBeforeContentLoaded,
        injectedJavaScriptForMainFrameOnly: injectedJavaScriptForMainFrameOnly,
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly:
          injectedJavaScriptBeforeContentLoadedForMainFrameOnly,
        injectedJavaScriptObject: JSON.stringify(injectedJavaScriptObject),
        dataDetectorTypes:
          !dataDetectorTypes || Array.isArray(dataDetectorTypes)
            ? dataDetectorTypes
            : [dataDetectorTypes],
        allowsAirPlayForMediaPlayback: allowsAirPlayForMediaPlayback,
        allowsInlineMediaPlayback: allowsInlineMediaPlayback,
        allowsPictureInPictureMediaPlayback: allowsPictureInPictureMediaPlayback,
        incognito: incognito,
        mediaPlaybackRequiresUserAction: mediaPlaybackRequiresUserAction,
        removeIosKeyboardObserver: removeIosKeyboardObserver,
        newSource: newSource,
        style: webViewStyles,
        hasOnFileDownload: !!onFileDownload,
        ref: webViewRef,
        ...(nativeConfig == null ? void 0 : nativeConfig.props),
      },
      'webViewKey'
    );
    return (0, _jsxRuntime.jsxs)(_reactNative.View, {
      style: webViewContainerStyle,
      children: [webView, otherView],
    });
  }
);
var isFileUploadSupported = (function () {
  var _ref = (0, _asyncToGenerator2.default)(function* () {
    return true;
  });
  return function isFileUploadSupported() {
    return _ref.apply(this, arguments);
  };
})();
var WebView = Object.assign(WebViewComponent, { isFileUploadSupported });
var _default = (exports.default = WebView);
