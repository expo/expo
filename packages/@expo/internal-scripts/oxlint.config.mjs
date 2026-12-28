import { defineConfig } from 'oxlint';

import base from './oxlint.config.base.js';

export default defineConfig({
  extends: [base],
  ignorePatterns: base.ignorePatterns,
  rules: {
    'expo/no-restricted-require': 'warn',
  },
});
