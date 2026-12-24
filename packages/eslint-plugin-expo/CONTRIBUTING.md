## Creating a new rule

1. Implement the rule in `src/rules/new-rule.ts` and register it in [src/rules/index.ts](./src/rules/index.ts).
2. Add `src/__tests__/new-rule.test.ts`. Run `pnpm test` in this package and check that Jest lists the new suite. Jest skips `new-rule.ts` without failing the run.
3. Document the rule in `docs/rules/new-rule.md`. Add it to the [configuration example](./README.md#usage) and [rules table](./README.md#rules).
