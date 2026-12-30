exports.__esModule = true;
exports.pluginName = 'test';
/** @param {object} config */
exports.default = function withPlugin(config) {
  return { ...config, pluginRan: true };
};
