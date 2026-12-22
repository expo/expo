---
'expo-modules-cli': patch
---

Emit pure TypeScript types to `src/package.generated.ts` by default from `expo-modules typegen`: stop emitting a default `requireOptionalNative` export and render `Enumerable` enums as literal union types instead of runtime TS `enum`s. If migrating an existing `src/native.types.ts`, rename it to `src/package.generated.ts` before regenerating (to preserve top-level doc comments) or set `typegen.output` / `--out`, call `requireNative<NativePackage>(...)` (iOS-only) or `requireOptionalNative<NativePackage>(...)` in your package's own TypeScript code, and replace enum member references with literal values (per-case enum doc comments are no longer preserved on literal unions).
