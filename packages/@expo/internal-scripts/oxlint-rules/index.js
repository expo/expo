import noRestrictedRequire from './no-restricted-require.js';

/** @typedef {Parameters<import('oxlint/plugins-dev').RuleTester['run']>[1]} Rule */

/** @type {Record<string, Rule>} */
const rules = {
  'no-restricted-require': noRestrictedRequire,
};

export default { meta: { name: 'expo' }, rules };
