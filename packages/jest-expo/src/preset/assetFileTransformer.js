const createCacheKeyFunction = require('@jest/create-cache-key-function').default;

module.exports = {
  process: () => ({ code: `module.exports = 1;` }),
  getCacheKey: createCacheKeyFunction([__filename]),
};
