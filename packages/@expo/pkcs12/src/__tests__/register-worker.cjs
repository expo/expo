const { readFileSync } = require('fs');
const { createRequire } = require('module');

const internalRequire = createRequire(require.resolve('@expo/internal-scripts/package.json'));
const { transformSync } = internalRequire('@swc/core');
const preset = require('@expo/internal-scripts/jest-preset-cli');
const transform = Object.values(preset.transform)[0];
if (!transform) throw new Error('Expected a Jest transform with SWC options.');
const [, options] = transform;

// Node workers need the same TypeScript transform as Jest
/**
 * @param {NodeJS.Module} module
 * @param {string} filename
 */
require.extensions['.ts'] = (module, filename) => {
  const { code } = transformSync(readFileSync(filename, 'utf8'), { ...options, filename });
  if (!('_compile' in module) || typeof module._compile !== 'function') {
    throw new Error('The worker requires a CommonJS module with _compile support.');
  }
  module._compile(code, filename);
};
