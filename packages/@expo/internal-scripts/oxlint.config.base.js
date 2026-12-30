import { defineConfig } from 'oxlint';

import restrictedImports from './oxlint-rules/restricted-imports.json' with { type: 'json' };

/** @param {(string | { group?: string[], regex?: string, message?: string })[]} [patterns] */
export function restrictImports(patterns = []) {
  return { patterns: [...restrictedImports, ...patterns] };
}

// Severity guides how agents respond to findings
// - `error`: Fix an obvious mistake before committing
// - `warn`: Review the finding in context before changing code
// Both allow rule-specific inline suppressions or local package overrides
export default defineConfig({
  plugins: ['oxc', 'react', 'typescript'],
  jsPlugins: ['@expo/internal-scripts/oxlint-rules'],
  categories: { correctness: 'off' },

  // NOTE: oxlint does not inherit `ignorePatterns` through `extends` (see https://github.com/oxc-project/oxc/issues/10223),
  // so configs that extend this base must re-apply them via `ignorePatterns: base.ignorePatterns`.
  ignorePatterns: [
    '**/node_modules/**',
    '**/build/**',
    '**/dist/**',
    '**/vendor/**',
    '**/__generated__/**',
    '**/*.generated.*',
    '**/.expo/**',
    '**/.next/**',
  ],

  rules: {
    'no-caller': 'error',
    'no-cond-assign': 'error',
    'no-debugger': 'error',
    'no-invalid-regexp': 'error',
    'no-sparse-arrays': 'error',
    'no-unexpected-multiline': 'error',
    'no-ex-assign': 'warn',
    'no-extend-native': 'warn',
    'no-object-constructor': 'warn',
    'no-restricted-imports': ['warn', restrictImports()],
    'unicode-bom': ['warn', 'never'],
    yoda: ['warn', 'never', { exceptRange: true }],

    'oxc/bad-match-all-arg': 'error',
    'oxc/bad-replace-all-arg': 'error',
    'oxc/missing-throw': 'error',

    // Function components, hooks and React Compiler
    'react/rules-of-hooks': 'error',
    'react/set-state-in-render': 'error',
    'react/void-use-memo': 'error',
    'react/forward-ref-uses-ref': 'warn',
    'react/incompatible-library': 'warn',
    'react/no-this-in-sfc': 'warn',
    'react/preserve-manual-memoization': 'warn',
    'react/purity': 'warn',
    'react/use-memo': 'warn',

    // Class components
    'react/no-direct-mutation-state': 'error',
    'react/no-string-refs': 'error',
    'react/no-is-mounted': 'warn',
    'react/no-redundant-should-component-update': 'warn',
    'react/no-unsafe': 'warn',
    'react/no-will-update-set-state': 'warn',
    'react/require-render-return': 'warn',

    // React DOM
    'react/no-find-dom-node': 'error',
    'react/no-render-return-value': 'error',
    'react/no-danger-with-children': 'warn',
  },

  overrides: [
    // JS-only rules
    {
      files: ['**/*.js', '**/*.jsx', '**/*.cjs', '**/*.mjs'],
      rules: {
        'no-unused-expressions': ['warn', { allowShortCircuit: true, enforceForJSX: true }],
      },
    },

    // TS-only rules
    {
      files: ['**/*.ts', '**/*.tsx', '**/*.cts', '**/*.mts'],
      rules: {
        'typescript/no-this-alias': 'warn',
        'typescript/prefer-as-const': 'warn',
      },
    },

    // JSX/TSX-only rules
    {
      files: ['**/*.jsx', '**/*.tsx'],
      rules: {
        'react/jsx-key': 'error',
        'react/error-boundaries': 'warn',
        'react/jsx-boolean-value': ['warn', 'never'],
        'react/jsx-curly-brace-presence': [
          'warn',
          { props: 'never', children: 'never', propElementValues: 'always' },
        ],
        'react/jsx-fragments': ['warn', 'syntax'],
        'react/jsx-props-no-spread-multi': 'warn',
        'react/no-unknown-property': 'warn',
        'react/self-closing-comp': 'warn',
        'react/static-components': 'warn',
      },
    },

    // Test-only rules
    {
      files: [
        '**/{__tests__,__rsc_tests__,__mocks__,mocks,e2e,tests}/**',
        '**/*.{test,spec}.*',
        '**/*-{test,spec}.*',
      ],
      rules: {
        // Missing keys in throwaway render arrays inside tests don't affect what the test verifies.
        'react/jsx-key': 'off',
      },
    },
  ],
});
