var _interopRequireDefault = require('@babel/runtime/helpers/interopRequireDefault');
Object.defineProperty(exports, '__esModule', { value: true });
exports.useWebViewLogic =
  exports.defaultRenderLoading =
  exports.defaultRenderError =
  exports.defaultOriginWhitelist =
  exports.createOnShouldStartLoadWithRequest =
    void 0;
var _slicedToArray2 = _interopRequireDefault(require('@babel/runtime/helpers/slicedToArray'));
var _asyncToGenerator2 = _interopRequireDefault(require('@babel/runtime/helpers/asyncToGenerator'));
var _escapeStringRegexp = _interopRequireDefault(require('escape-string-regexp'));
var _react = _interopRequireWildcard(require('react'));
var _reactNative = require('react-native');
var _WebView = _interopRequireDefault(require('./WebView.styles'));
var _jsxRuntime = require('react/jsx-runtime');
var _jsxFileName =
  '/home/runner/work/react-native-webview/react-native-webview/packages/react-native-webview/src/WebViewShared.tsx';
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
var defaultOriginWhitelist = (exports.defaultOriginWhitelist = ['http://*', 'https://*']);
var extractOrigin = (url) => {
  var result = /^[A-Za-z][A-Za-z0-9+\-.]+:(\/\/)?[^/]*/.exec(url);
  return result === null ? '' : result[0];
};
var originWhitelistToRegex = (originWhitelist) =>
  `^${(0, _escapeStringRegexp.default)(originWhitelist).replace(/\\\*/g, '.*')}`;
var passesWhitelist = (compiledWhitelist, url) => {
  var origin = extractOrigin(url);
  return compiledWhitelist.some((x) => new RegExp(x).test(origin));
};
var compileWhitelist = (originWhitelist) =>
  ['about:blank', ...(originWhitelist || [])].map(originWhitelistToRegex);
var createOnShouldStartLoadWithRequest = (
  loadRequest,
  originWhitelist,
  onShouldStartLoadWithRequest
) => {
  return ({ nativeEvent }) => {
    var shouldStart = true;
    var url = nativeEvent.url,
      lockIdentifier = nativeEvent.lockIdentifier;
    if (!passesWhitelist(compileWhitelist(originWhitelist), url)) {
      _reactNative.Linking.canOpenURL(url)
        .then(
          (function () {
            var _ref = (0, _asyncToGenerator2.default)(function* (supported) {
              if (supported) {
                return _reactNative.Linking.openURL(url);
              }
              console.warn(`Can't open url: ${url}`);
              return undefined;
            });
            return function (_x) {
              return _ref.apply(this, arguments);
            };
          })()
        )
        .catch((e) => {
          console.warn('Error opening URL: ', e);
        });
      shouldStart = false;
    } else if (onShouldStartLoadWithRequest) {
      shouldStart = onShouldStartLoadWithRequest(nativeEvent);
    }
    loadRequest(shouldStart, url, lockIdentifier);
  };
};
exports.createOnShouldStartLoadWithRequest = createOnShouldStartLoadWithRequest;
var defaultRenderLoading = () =>
  (0, _jsxRuntime.jsx)(_reactNative.View, {
    style: _WebView.default.loadingOrErrorView,
    children: (0, _jsxRuntime.jsx)(_reactNative.ActivityIndicator, {}),
  });
exports.defaultRenderLoading = defaultRenderLoading;
var defaultRenderError = (errorDomain, errorCode, errorDesc) =>
  (0, _jsxRuntime.jsxs)(_reactNative.View, {
    style: _WebView.default.loadingOrErrorView,
    children: [
      (0, _jsxRuntime.jsx)(_reactNative.Text, {
        style: _WebView.default.errorTextTitle,
        children: 'Error loading page',
      }),
      (0, _jsxRuntime.jsx)(_reactNative.Text, {
        style: _WebView.default.errorText,
        children: `Domain: ${errorDomain}`,
      }),
      (0, _jsxRuntime.jsx)(_reactNative.Text, {
        style: _WebView.default.errorText,
        children: `Error Code: ${errorCode}`,
      }),
      (0, _jsxRuntime.jsx)(_reactNative.Text, {
        style: _WebView.default.errorText,
        children: `Description: ${errorDesc}`,
      }),
    ],
  });
exports.defaultRenderError = defaultRenderError;
var useWebViewLogic = ({
  startInLoadingState,
  onNavigationStateChange,
  onLoadStart,
  onLoad,
  onLoadProgress,
  onLoadEnd,
  onError,
  onLoadSubResourceError,
  onHttpErrorProp,
  onMessageProp,
  onOpenWindowProp,
  onRenderProcessGoneProp,
  onContentProcessDidTerminateProp,
  originWhitelist,
  onShouldStartLoadWithRequestProp,
  onShouldStartLoadWithRequestCallback,
}) => {
  var _useState = (0, _react.useState)(startInLoadingState ? 'LOADING' : 'IDLE'),
    _useState2 = (0, _slicedToArray2.default)(_useState, 2),
    viewState = _useState2[0],
    setViewState = _useState2[1];
  var _useState3 = (0, _react.useState)(null),
    _useState4 = (0, _slicedToArray2.default)(_useState3, 2),
    lastErrorEvent = _useState4[0],
    setLastErrorEvent = _useState4[1];
  var startUrl = (0, _react.useRef)(null);
  var updateNavigationState = (0, _react.useCallback)(
    (event) => {
      onNavigationStateChange == null || onNavigationStateChange(event.nativeEvent);
    },
    [onNavigationStateChange]
  );
  var onLoadingStart = (0, _react.useCallback)(
    (event) => {
      startUrl.current = event.nativeEvent.url;
      onLoadStart == null || onLoadStart(event);
      updateNavigationState(event);
    },
    [onLoadStart, updateNavigationState]
  );
  var onLoadingError = (0, _react.useCallback)(
    (event) => {
      event.persist();
      if (onError) {
        onError(event);
      } else {
        console.warn('Encountered an error loading page', event.nativeEvent);
      }
      onLoadEnd == null || onLoadEnd(event);
      if (event.isDefaultPrevented()) {
        return;
      }
      setViewState('ERROR');
      setLastErrorEvent(event.nativeEvent);
    },
    [onError, onLoadEnd]
  );
  var onLoadingSubResourceError = (0, _react.useCallback)(
    (event) => {
      onLoadSubResourceError == null || onLoadSubResourceError(event);
    },
    [onLoadSubResourceError]
  );
  var onHttpError = (0, _react.useCallback)(
    (event) => {
      onHttpErrorProp == null || onHttpErrorProp(event);
    },
    [onHttpErrorProp]
  );
  var onRenderProcessGone = (0, _react.useCallback)(
    (event) => {
      onRenderProcessGoneProp == null || onRenderProcessGoneProp(event);
    },
    [onRenderProcessGoneProp]
  );
  var onContentProcessDidTerminate = (0, _react.useCallback)(
    (event) => {
      onContentProcessDidTerminateProp == null || onContentProcessDidTerminateProp(event);
    },
    [onContentProcessDidTerminateProp]
  );
  var onLoadingFinish = (0, _react.useCallback)(
    (event) => {
      onLoad == null || onLoad(event);
      onLoadEnd == null || onLoadEnd(event);
      var url = event.nativeEvent.url;
      if (_reactNative.Platform.OS !== 'android' || url === startUrl.current) {
        setViewState('IDLE');
      }
      updateNavigationState(event);
    },
    [onLoad, onLoadEnd, updateNavigationState]
  );
  var onMessage = (0, _react.useCallback)(
    (event) => {
      onMessageProp == null || onMessageProp(event);
    },
    [onMessageProp]
  );
  var onLoadingProgress = (0, _react.useCallback)(
    (event) => {
      var progress = event.nativeEvent.progress;
      if (_reactNative.Platform.OS === 'android' && progress === 1) {
        setViewState((prevViewState) => (prevViewState === 'LOADING' ? 'IDLE' : prevViewState));
      }
      onLoadProgress == null || onLoadProgress(event);
    },
    [onLoadProgress]
  );
  var onShouldStartLoadWithRequest = (0, _react.useMemo)(
    () =>
      createOnShouldStartLoadWithRequest(
        onShouldStartLoadWithRequestCallback,
        originWhitelist,
        onShouldStartLoadWithRequestProp
      ),
    [originWhitelist, onShouldStartLoadWithRequestProp, onShouldStartLoadWithRequestCallback]
  );
  var onOpenWindow = (0, _react.useCallback)(
    (event) => {
      onOpenWindowProp == null || onOpenWindowProp(event);
    },
    [onOpenWindowProp]
  );
  return {
    onShouldStartLoadWithRequest,
    onLoadingStart,
    onLoadingProgress,
    onLoadingError,
    onLoadingSubResourceError,
    onLoadingFinish,
    onHttpError,
    onRenderProcessGone,
    onContentProcessDidTerminate,
    onMessage,
    onOpenWindow,
    viewState,
    setViewState,
    lastErrorEvent,
  };
};
exports.useWebViewLogic = useWebViewLogic;
