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
  '/home/runner/work/react-native-webview/react-native-webview/packages/react-native-webview/src/WebView.macos.tsx';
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
      javaScriptEnabled = true,
      cacheEnabled = true,
      originWhitelist = _WebViewShared.defaultOriginWhitelist,
      useSharedProcessPool = true,
      injectedJavaScript,
      injectedJavaScriptBeforeContentLoaded,
      injectedJavaScriptObject,
      startInLoadingState,
      onNavigationStateChange,
      onLoadStart,
      onError,
      onLoad,
      onLoadEnd,
      onLoadProgress,
      onHttpError: onHttpErrorProp,
      onMessage: onMessageProp,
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
      incognito,
      onShouldStartLoadWithRequest: onShouldStartLoadWithRequestProp,
      ...otherProps
    },
    ref
  ) => {
    var webViewRef = (0, _react.useRef)(null);
    var onShouldStartLoadWithRequestCallback = (0, _react.useCallback)(
      (shouldStart, _url, lockIdentifier = 0) => {
        _NativeRNCWebViewModule.default.shouldStartLoadWithLockIdentifier(
          !!shouldStart,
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
        startInLoadingState,
        originWhitelist,
        onShouldStartLoadWithRequestProp,
        onShouldStartLoadWithRequestCallback,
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
      }),
      [setViewState, webViewRef]
    );
    useWarnIfChanges(allowsInlineMediaPlayback, 'allowsInlineMediaPlayback');
    useWarnIfChanges(allowsPictureInPictureMediaPlayback, 'allowsPictureInPictureMediaPlayback');
    useWarnIfChanges(allowsAirPlayForMediaPlayback, 'allowsAirPlayForMediaPlayback');
    useWarnIfChanges(incognito, 'incognito');
    useWarnIfChanges(mediaPlaybackRequiresUserAction, 'mediaPlaybackRequiresUserAction');
    var otherView = null;
    if (viewState === 'LOADING') {
      otherView = (renderLoading || _WebViewShared.defaultRenderLoading)();
    } else if (viewState === 'ERROR') {
      var _lastErrorEvent$descr;
      (0, _invariant.default)(lastErrorEvent != null, 'lastErrorEvent expected to be non-null');
      otherView = (renderError || _WebViewShared.defaultRenderError)(
        lastErrorEvent == null ? void 0 : lastErrorEvent.domain,
        (lastErrorEvent == null ? void 0 : lastErrorEvent.code) || 0,
        (_lastErrorEvent$descr = lastErrorEvent == null ? void 0 : lastErrorEvent.description) !=
          null
          ? _lastErrorEvent$descr
          : ''
      );
    }
    var webViewStyles = [_WebView.default.container, _WebView.default.webView, style];
    var webViewContainerStyle = [_WebView.default.container, containerStyle];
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
        decelerationRate: undefined,
        javaScriptEnabled: javaScriptEnabled,
        cacheEnabled: cacheEnabled,
        useSharedProcessPool: useSharedProcessPool,
        messagingEnabled: typeof onMessageProp === 'function',
        newSource: newSource,
        onLoadingError: onLoadingError,
        onLoadingFinish: onLoadingFinish,
        onLoadingProgress: onLoadingProgress,
        onLoadingStart: onLoadingStart,
        onHttpError: onHttpError,
        onMessage: onMessage,
        onShouldStartLoadWithRequest: onShouldStartLoadWithRequest,
        onContentProcessDidTerminate: onContentProcessDidTerminate,
        injectedJavaScript: injectedJavaScript,
        injectedJavaScriptBeforeContentLoaded: injectedJavaScriptBeforeContentLoaded,
        injectedJavaScriptObject: JSON.stringify(injectedJavaScriptObject),
        allowsAirPlayForMediaPlayback: allowsAirPlayForMediaPlayback,
        allowsInlineMediaPlayback: allowsInlineMediaPlayback,
        allowsPictureInPictureMediaPlayback: allowsPictureInPictureMediaPlayback,
        incognito: incognito,
        mediaPlaybackRequiresUserAction: mediaPlaybackRequiresUserAction,
        ref: webViewRef,
        style: webViewStyles,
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
