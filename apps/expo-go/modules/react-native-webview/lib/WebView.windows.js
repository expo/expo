var _interopRequireDefault = require('@babel/runtime/helpers/interopRequireDefault');
Object.defineProperty(exports, '__esModule', { value: true });
exports.default = void 0;
var _asyncToGenerator2 = _interopRequireDefault(require('@babel/runtime/helpers/asyncToGenerator'));
var _react = _interopRequireWildcard(require('react'));
var _reactNative = require('react-native');
var _invariant = _interopRequireDefault(require('invariant'));
var _RCTWebView2NativeComponent = _interopRequireWildcard(
  require('./RCTWebView2NativeComponent.windows')
);
var _NativeRNCWebViewModule = _interopRequireDefault(require('./NativeRNCWebViewModule'));
var _WebViewShared = require('./WebViewShared');
var _WebView = _interopRequireDefault(require('./WebView.styles'));
var _jsxRuntime = require('react/jsx-runtime');
var _jsxFileName =
  '/home/runner/work/react-native-webview/react-native-webview/packages/react-native-webview/src/WebView.windows.tsx';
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
var resolveAssetSource = _reactNative.Image.resolveAssetSource;
var WebViewComponent = (0, _react.forwardRef)(
  (
    {
      cacheEnabled = true,
      originWhitelist = _WebViewShared.defaultOriginWhitelist,
      startInLoadingState,
      onNavigationStateChange,
      onLoadStart,
      onError,
      onLoad,
      onLoadEnd,
      onLoadProgress,
      onOpenWindow: onOpenWindowProp,
      onSourceChanged,
      onHttpError: onHttpErrorProp,
      onMessage: onMessageProp,
      renderLoading,
      renderError,
      style,
      containerStyle,
      source,
      nativeConfig,
      onShouldStartLoadWithRequest: onShouldStartLoadWithRequestProp,
      useWebView2: _useWebView2,
      onScroll: _onScroll,
      ...otherProps
    },
    ref
  ) => {
    var webViewRef = (0, _react.useRef)(null);
    var onShouldStartLoadWithRequestCallback = (0, _react.useCallback)(
      (shouldStart, url, lockIdentifier) => {
        if (lockIdentifier) {
          _NativeRNCWebViewModule.default.shouldStartLoadWithLockIdentifier(
            shouldStart,
            lockIdentifier
          );
        } else if (shouldStart && webViewRef.current) {
          _RCTWebView2NativeComponent.Commands.loadUrl(webViewRef.current, url);
        }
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
        onOpenWindowProp,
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
      onOpenWindow = _useWebViewLogic.onOpenWindow;
    (0, _react.useImperativeHandle)(
      ref,
      () => ({
        goForward: () =>
          webViewRef.current && _RCTWebView2NativeComponent.Commands.goForward(webViewRef.current),
        goBack: () =>
          webViewRef.current && _RCTWebView2NativeComponent.Commands.goBack(webViewRef.current),
        reload: () => {
          setViewState('LOADING');
          if (webViewRef.current) {
            _RCTWebView2NativeComponent.Commands.reload(webViewRef.current);
          }
        },
        stopLoading: () =>
          webViewRef.current &&
          _RCTWebView2NativeComponent.Commands.stopLoading(webViewRef.current),
        postMessage: (data) =>
          webViewRef.current &&
          _RCTWebView2NativeComponent.Commands.postMessage(webViewRef.current, data),
        injectJavaScript: (data) =>
          webViewRef.current &&
          _RCTWebView2NativeComponent.Commands.injectJavaScript(webViewRef.current, data),
        requestFocus: () =>
          webViewRef.current &&
          _RCTWebView2NativeComponent.Commands.requestFocus(webViewRef.current),
        clearCache: (includeDiskFiles = true) =>
          webViewRef.current &&
          _RCTWebView2NativeComponent.Commands.clearCache(webViewRef.current, includeDiskFiles),
        loadUrl: (url) =>
          webViewRef.current &&
          _RCTWebView2NativeComponent.Commands.loadUrl(webViewRef.current, url),
      }),
      [setViewState, webViewRef]
    );
    var otherView = null;
    if (viewState === 'LOADING') {
      otherView = (renderLoading || _WebViewShared.defaultRenderLoading)();
    } else if (viewState === 'ERROR') {
      (0, _invariant.default)(lastErrorEvent != null, 'lastErrorEvent expected to be non-null');
      otherView = (renderError || _WebViewShared.defaultRenderError)(
        lastErrorEvent.domain,
        lastErrorEvent.code,
        lastErrorEvent.description
      );
    } else if (viewState !== 'IDLE') {
      console.error(`RNCWebView invalid state encountered: ${viewState}`);
    }
    var webViewStyles = [_WebView.default.container, _WebView.default.webView, style];
    var webViewContainerStyle = [_WebView.default.container, containerStyle];
    var sourceResolved = resolveAssetSource(source);
    var resolvedSource = typeof sourceResolved === 'object' ? sourceResolved : undefined;
    var newSource = resolvedSource
      ? {
          uri: resolvedSource.uri,
          method: resolvedSource.method,
          body: resolvedSource.body,
          html: resolvedSource.html,
          baseUrl: resolvedSource.baseUrl,
        }
      : {};
    var sourceHeaders =
      resolvedSource != null && resolvedSource.headers
        ? JSON.stringify(resolvedSource.headers)
        : undefined;
    var webView = (0, _jsxRuntime.jsx)(
      _RCTWebView2NativeComponent.default,
      {
        ...otherProps,
        messagingEnabled: typeof onMessageProp === 'function',
        linkHandlingEnabled: typeof onOpenWindowProp === 'function',
        onLoadingError: onLoadingError,
        onLoadingFinish: onLoadingFinish,
        onLoadingProgress: onLoadingProgress,
        onLoadingStart: onLoadingStart,
        onHttpError: onHttpError,
        onMessage: onMessage,
        onShouldStartLoadWithRequest: onShouldStartLoadWithRequest,
        onOpenWindow: onOpenWindow,
        onSourceChanged: onSourceChanged,
        ref: webViewRef,
        newSource: newSource,
        sourceHeaders: sourceHeaders,
        style: webViewStyles,
        cacheEnabled: cacheEnabled,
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
    return false;
  });
  return function isFileUploadSupported() {
    return _ref.apply(this, arguments);
  };
})();
var WebView = Object.assign(WebViewComponent, { isFileUploadSupported });
var _default = (exports.default = WebView);
