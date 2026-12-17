'use strict';

Object.assign(global, {
  __DEV__: true,
  // Workaround undefined ShadowRoot in react-native-web
  ShadowRoot: function () {},
});
