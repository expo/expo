const { foo } = require('./export-json_app.config');

/** @param {{ config: { foo?: typeof foo } }} context */
module.exports = function ({ config }) {
  config.foo = foo;
  return config;
};
