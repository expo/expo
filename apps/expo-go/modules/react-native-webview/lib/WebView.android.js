var _interopRequireDefault = require('@babel/runtime/helpers/interopRequireDefault');
Object.defineProperty(exports, '__esModule', { value: true });
exports.default = void 0;
var _asyncToGenerator2 = _interopRequireDefault(require('@babel/runtime/helpers/asyncToGenerator'));
var _objectWithoutProperties2 = _interopRequireDefault(
  require('@babel/runtime/helpers/objectWithoutProperties')
);
var _react = _interopRequireWildcard(require('react'));
var _reactNative = require('react-native');
var _EventEmitter = _interopRequireDefault(
  require('react-native/Libraries/vendor/emitter/EventEmitter')
);
var _invariant = _interopRequireDefault(require('invariant'));
var _RNCWebViewNativeComponent = _interopRequireWildcard(require('./RNCWebViewNativeComponent'));
var _NativeRNCWebViewModule = _interopRequireDefault(require('./NativeRNCWebViewModule'));
var _WebViewShared = require('./WebViewShared');
var _WebView = _interopRequireDefault(require('./WebView.styles'));
var _jsxRuntime = require('react/jsx-runtime');
var _jsxFileName =
  '/home/runner/work/react-native-webview/react-native-webview/packages/react-native-webview/src/WebView.android.tsx';
var _excluded = ['messagingModuleName'],
  _excluded2 = ['messagingModuleName'];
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
var directEventEmitter = new _EventEmitter.default();
(0, _reactNative.registerCallableModule)('RNCWebViewMessagingModule', {
  onShouldStartLoadWithRequest: (event) => {
    directEventEmitter.emit('onShouldStartLoadWithRequest', event);
  },
  onMessage: (event) => {
    directEventEmitter.emit('onMessage', event);
  },
});
var WebViewComponent = (0, _react.forwardRef)(
  (
    {
      overScrollMode = 'always',
      javaScriptEnabled = true,
      thirdPartyCookiesEnabled = true,
      scalesPageToFit = true,
      allowsFullscreenVideo = false,
      allowFileAccess = false,
      saveFormDataDisabled = false,
      cacheEnabled = true,
      androidLayerType = 'none',
      originWhitelist = _WebViewShared.defaultOriginWhitelist,
      setSupportMultipleWindows = true,
      setBuiltInZoomControls = true,
      setDisplayZoomControls = false,
      nestedScrollEnabled = false,
      startInLoadingState,
      onNavigationStateChange,
      onLoadStart,
      onError,
      onLoad,
      onLoadEnd,
      onLoadSubResourceError,
      onLoadProgress,
      onHttpError: onHttpErrorProp,
      onRenderProcessGone: onRenderProcessGoneProp,
      onMessage: onMessageProp,
      onOpenWindow: onOpenWindowProp,
      renderLoading,
      renderError,
      style,
      containerStyle,
      source,
      nativeConfig,
      onShouldStartLoadWithRequest: onShouldStartLoadWithRequestProp,
      injectedJavaScriptObject,
      ...otherProps
    },
    ref
  ) => {
    var id = (0, _react.useId)();
    var messagingModuleName = `WebViewMessageHandler${id}`;
    var webViewRef = (0, _react.useRef)(null);
    var onShouldStartLoadWithRequestCallback = (0, _react.useCallback)(
      (shouldStart, url, lockIdentifier) => {
        if (lockIdentifier) {
          _NativeRNCWebViewModule.default.shouldStartLoadWithLockIdentifier(
            shouldStart,
            lockIdentifier
          );
        } else if (shouldStart && webViewRef.current) {
          _RNCWebViewNativeComponent.Commands.loadUrl(webViewRef.current, url);
        }
      },
      []
    );
    var _useWebViewLogic = (0, _WebViewShared.useWebViewLogic)({
        onNavigationStateChange,
        onLoad,
        onError,
        onHttpErrorProp,
        onLoadSubResourceError,
        onLoadEnd,
        onLoadProgress,
        onLoadStart,
        onRenderProcessGoneProp,
        onMessageProp,
        onOpenWindowProp,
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
      onLoadingSubResourceError = _useWebViewLogic.onLoadingSubResourceError,
      onLoadingFinish = _useWebViewLogic.onLoadingFinish,
      onLoadingProgress = _useWebViewLogic.onLoadingProgress,
      onOpenWindow = _useWebViewLogic.onOpenWindow,
      onRenderProcessGone = _useWebViewLogic.onRenderProcessGone;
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
        clearFormData: () =>
          webViewRef.current &&
          _RNCWebViewNativeComponent.Commands.clearFormData(webViewRef.current),
        clearCache: (includeDiskFiles) =>
          webViewRef.current &&
          _RNCWebViewNativeComponent.Commands.clearCache(webViewRef.current, includeDiskFiles),
        clearHistory: () =>
          webViewRef.current &&
          _RNCWebViewNativeComponent.Commands.clearHistory(webViewRef.current),
      }),
      [setViewState, webViewRef]
    );
    (0, _react.useEffect)(() => {
      var onShouldStartLoadWithRequestSubscription = directEventEmitter.addListener(
        'onShouldStartLoadWithRequest',
        (event) => {
          if (event.messagingModuleName === messagingModuleName) {
            var _ = event.messagingModuleName,
              rest = (0, _objectWithoutProperties2.default)(event, _excluded);
            onShouldStartLoadWithRequest(rest);
          }
        }
      );
      var onMessageSubscription = directEventEmitter.addListener('onMessage', (event) => {
        if (event.messagingModuleName === messagingModuleName) {
          var _ = event.messagingModuleName,
            rest = (0, _objectWithoutProperties2.default)(event, _excluded2);
          onMessage(rest);
        }
      });
      return () => {
        onShouldStartLoadWithRequestSubscription.remove();
        onMessageSubscription.remove();
      };
    }, [messagingModuleName, onMessage, onShouldStartLoadWithRequest]);
    var otherView;
    if (viewState === 'LOADING') {
      otherView = (renderLoading || _WebViewShared.defaultRenderLoading)();
    } else if (viewState === 'ERROR') {
      (0, _invariant.default)(lastErrorEvent != null, 'lastErrorEvent expected to be non-null');
      if (lastErrorEvent) {
        otherView = (renderError || _WebViewShared.defaultRenderError)(
          lastErrorEvent.domain,
          lastErrorEvent.code,
          lastErrorEvent.description
        );
      }
    }
    var webViewStyles = [_WebView.default.container, _WebView.default.webView, style];
    var webViewContainerStyle = [_WebView.default.container, containerStyle];
    if (typeof source !== 'number' && source && 'method' in source) {
      if (source.method === 'POST' && source.headers) {
        console.warn('WebView: `source.headers` is not supported when using POST.');
      } else if (source.method === 'GET' && source.body) {
        console.warn('WebView: `source.body` is not supported when using GET.');
      }
    }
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
        messagingEnabled: typeof onMessageProp === 'function',
        messagingModuleName: messagingModuleName,
        hasOnScroll: !!otherProps.onScroll,
        onLoadingError: onLoadingError,
        onLoadingSubResourceError: onLoadingSubResourceError,
        onLoadingFinish: onLoadingFinish,
        onLoadingProgress: onLoadingProgress,
        onLoadingStart: onLoadingStart,
        onHttpError: onHttpError,
        onRenderProcessGone: onRenderProcessGone,
        onMessage: onMessage,
        onOpenWindow: onOpenWindow,
        hasOnOpenWindowEvent: onOpenWindowProp !== undefined,
        onShouldStartLoadWithRequest: onShouldStartLoadWithRequest,
        ref: webViewRef,
        newSource: newSource,
        style: webViewStyles,
        overScrollMode: overScrollMode,
        javaScriptEnabled: javaScriptEnabled,
        thirdPartyCookiesEnabled: thirdPartyCookiesEnabled,
        scalesPageToFit: scalesPageToFit,
        allowsFullscreenVideo: allowsFullscreenVideo,
        allowFileAccess: allowFileAccess,
        saveFormDataDisabled: saveFormDataDisabled,
        cacheEnabled: cacheEnabled,
        androidLayerType: androidLayerType,
        setSupportMultipleWindows: setSupportMultipleWindows,
        setBuiltInZoomControls: setBuiltInZoomControls,
        setDisplayZoomControls: setDisplayZoomControls,
        nestedScrollEnabled: nestedScrollEnabled,
        injectedJavaScriptObject: JSON.stringify(injectedJavaScriptObject),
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
console.warn(
  "Deep imports from the 'react-native' package are deprecated ('react-native/Libraries/vendor/emitter/EventEmitter'). Source: /home/runner/work/react-native-webview/react-native-webview/packages/react-native-webview/src/WebView.android.tsx 19:0"
);
