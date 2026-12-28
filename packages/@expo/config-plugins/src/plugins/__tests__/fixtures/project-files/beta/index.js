/** @param {{ extras: { beta?: boolean } }} config */
module.exports = (config) => {
  config.extras.beta = true;
  return config;
};
