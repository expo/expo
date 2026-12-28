# Custom Oxlint rules

If a code pattern has repeatedly led you or other agents down the wrong path, consider a linting guardrail. Can you reliably distinguish the mistake from similar, valid code? If so, write the diagnostic you wish you'd seen on your first attempt. Explain why the approach fails and suggest a concrete alternative.

We generally keep custom rules in `@expo/internal-scripts/oxlint-rules/`, even when only one package uses them. Check [index.js](./index.js) for a rule you can reuse.

## Where to enable a rule

Start with the package where you encountered the problem. Use top-level `rules` for package-wide checks. For narrower checks, follow the [shared preset's override groups](../oxlint.config.base.js) for JavaScript, TypeScript, JSX/TSX, and tests. A TSX test can match three groups, so check whether the rule makes sense in tests and mocks too.

The preset loads the plugin. If the package's `oxlint.config.mjs` is still generated, replace its contents, including the `@generated` marker, with the example below. Otherwise, add the rule to the existing configuration.

```js
import base from '@expo/internal-scripts/oxlint.config.base';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [base],
  ignorePatterns: base.ignorePatterns,
  rules: {
    'expo/<rule-name>': 'warn',
  },
});
```

Use `warn` when a finding needs review and `error` when the pattern is always wrong in that scope. Consider enabling the rule in the shared preset only when the same advice applies across the repository.

## Writing a rule

Check whether TypeScript or a built-in rule already catches the mistake. If you need to run the code to tell whether it's wrong, a regression test is usually a better fit.

Start with two [CLI fixtures](../src/__tests__/oxlint-rules.test.js). Show the mistake and the closest valid alternative. Use the [existing rule](./no-restricted-require.js) as a template for `<rule-name>.js` and put two brief comments before the imports.

```js
// Intention: <What recurring mistake does this prevent, and why does it matter?>
// Decision: <What does the rule flag or allow, and why?>
```

Register the module in [index.js](./index.js). Keep individual rules out of the docs. The header explains the decision and the fixtures show how it applies.

Review the findings in the package that uses the rule. If it flags valid code, add that example to the fixtures and narrow the rule or its scope.
