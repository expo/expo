import base from '@expo/internal-scripts/oxlint.config.base';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [base],
  ignorePatterns: base.ignorePatterns,
  overrides: [
    {
      // Vendored React Navigation code; keep the diff against upstream minimal.
      files: ['src/react-navigation/**'],
      rules: {
        'react/preserve-manual-memoization': 'off',
      },
    },
    {
      files: ['src/loaders/LoaderClient.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          { patterns: ['./LoaderSuspenseStore', './LoaderSuspenseStore.*'] },
        ],
      },
    },
  ],
  rules: {
    'import/no-cycle': 'error',
    'no-restricted-properties': [
      'error',
      {
        object: 'Platform',
        property: 'OS',
        message: 'Use process.env.EXPO_OS so Expo can inline the platform at build time.',
      },
    ],
    // expo-router passes `children` via props in a number of places (notably tests); accepted here.
    'react/no-children-prop': 'off',
  },
});
