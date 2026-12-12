/**
 * Copyright © 2026 650 Industries.
 *
 * Two plugins decide which exports of an Expo Router route a bundle keeps:
 * - `server-data-loaders-plugin.ts` in `babel-preset-expo` (Babel).
 * - `expo-router-server-exports.ts` in this package (Noxcturnal).
 *
 * `loader-export-parity.test.ts` runs this table against each plugin, with no other transform. A
 * fixture with one expected output proves that the plugins agree. A fixture with a `difference`
 * records where they do not.
 */
import * as babel from '@babel/core';

export const PROJECT_ROOT = '/app';
export const ROUTE_FILENAME = '/app/app/route.tsx';

export type BundleType = 'client' | 'server' | 'loader';

export type LoaderExportPlugin = 'babel' | 'noxcturnal';

export interface ExpectedOutput {
  code: string;
  /** Whether the plugin reports the route in `loaderReference`. Defaults to `true`. */
  hasLoader?: boolean;
  /** Defaults to `true`. */
  performConstantFolding?: boolean;
}

export interface PluginDifference {
  /** How the outputs differ, and why. */
  difference: string;
  babel: ExpectedOutput;
  noxcturnal: ExpectedOutput;
}

export interface LoaderExportFixture {
  name: string;
  bundleTypes: readonly BundleType[];
  source: string;
  expected: ExpectedOutput | PluginDifference;
}

export interface TransformedRoute {
  code: string;
  metadata: { loaderReference?: unknown; performConstantFolding?: unknown };
}

const CLIENT_AND_SERVER = ['client', 'server'] as const;
const LOADER = ['loader'] as const;

export const loaderExportFixtures: readonly LoaderExportFixture[] = [
  // Export specifiers

  {
    name: 'removes `export { loader }` and its local declaration',
    bundleTypes: CLIENT_AND_SERVER,
    source: `
      function loader() { return { data: 'test' }; }
      export { loader };
      export default function Route() { return null; }
    `,
    expected: {
      code: `export default function Route() { return null; }`,
    },
  },
  {
    name: 'removes `export { getData as loader }` when only a type refers to `getData`',
    bundleTypes: CLIENT_AND_SERVER,
    source: `
      import { useLoaderData } from 'expo-router';
      import { readSecret } from './server-only';
      const getData = async () => ({ secret: readSecret() });
      export { getData as loader };
      export default function Route() {
        const data = useLoaderData<typeof getData>();
        return data.secret;
      }
    `,
    expected: {
      code: `
        import { useLoaderData } from 'expo-router';
        import { readSecret } from './server-only';
        export default function Route() {
          const data = useLoaderData<typeof getData>();
          return data.secret;
        }
      `,
    },
  },
  {
    name: 'removes the local of `export { getData as loader }` that has a call initializer',
    bundleTypes: CLIENT_AND_SERVER,
    source: `
      import { readSecret } from './server-only';
      const withLogging = (fn) => fn;
      const getData = withLogging(async () => readSecret());
      export { getData as loader };
      export default function Route() { return null; }
    `,
    expected: {
      code: `
        import { readSecret } from './server-only';
        const withLogging = (fn) => fn;
        export default function Route() { return null; }
      `,
    },
  },
  {
    name: 'removes only `loader` from `export { loader, other }`',
    bundleTypes: CLIENT_AND_SERVER,
    source: `
      function loader() { return null; }
      const other = 1;
      export { loader, other };
    `,
    expected: {
      code: `
        const other = 1;
        export { other };
      `,
    },
  },
  {
    name: 'keeps the local of `export { getData as loader }` when other code uses it',
    bundleTypes: CLIENT_AND_SERVER,
    source: `
      function getData() { return 'data'; }
      export { getData as loader };
      export default function Route() { return getData(); }
    `,
    expected: {
      code: `
        function getData() { return 'data'; }
        export default function Route() { return getData(); }
      `,
    },
  },
  {
    name: 'keeps a destructuring local of `export { getData as loader }` that declares other used names',
    bundleTypes: CLIENT_AND_SERVER,
    source: `
      import { make } from './server-only';
      const { getData, other } = make();
      export { getData as loader };
      export default function Route() { return other; }
    `,
    expected: {
      code: `
        import { make } from './server-only';
        const { getData, other } = make();
        export default function Route() { return other; }
      `,
    },
  },
  {
    name: 'removes `export { loader } from` re-exports',
    bundleTypes: CLIENT_AND_SERVER,
    source: `
      export { loader } from './loader';
      export { other } from './other';
    `,
    expected: {
      code: `export { other } from './other';`,
    },
  },
  {
    name: 'keeps only `loader` from `export { loader, other }`',
    bundleTypes: LOADER,
    source: `
      function loader() { return null; }
      function other() {}
      export { loader, other };
      export { getData as loader2, helper } from './data';
    `,
    expected: {
      code: `
        function loader() { return null; }
        export { loader };
      `,
    },
  },
  {
    name: 'keeps `export { getData as loader } from` re-exports',
    bundleTypes: LOADER,
    source: `export { getData as loader, other } from './data';`,
    expected: {
      code: `export { getData as loader } from './data';`,
    },
  },
  {
    name: 'removes a local that two removed specifiers name',
    bundleTypes: LOADER,
    source: `
      const helper = 1;
      function loader() {}
      export { helper as x, helper as y, loader };
    `,
    expected: {
      code: `
        function loader() {}
        export { loader };
      `,
    },
  },
  {
    name: 'removes several unused specifier locals from one declaration',
    bundleTypes: LOADER,
    source: `
      const a = 1, b = 2, keep = 3;
      function loader() { return keep; }
      export { a, b, loader };
    `,
    expected: {
      code: `
        const keep = 3;
        function loader() { return keep; }
        export { loader };
      `,
    },
  },
  {
    name: 'removes unused specifier locals of one declaration across export statements',
    bundleTypes: LOADER,
    source: `
      const a = 1, b = 2, keep = 3;
      function loader() { return keep; }
      export { a };
      export { b };
      export { loader };
    `,
    expected: {
      code: `
        const keep = 3;
        function loader() { return keep; }
        export { loader };
      `,
    },
  },
  {
    name: 'handles a specifier local that only an earlier default export uses',
    bundleTypes: LOADER,
    source: `
      export default function Route() { return helper; }
      const helper = 1;
      function loader() {}
      export { helper, loader };
    `,
    expected: {
      difference:
        'The Babel plugin ignores references in code that it removed earlier in the file, so it removes `helper`. The Noxcturnal plugin ignores only references in the removed specifiers, so it keeps `helper`.',
      babel: {
        code: `
          function loader() {}
          export { loader };
        `,
      },
      noxcturnal: {
        code: `
          const helper = 1;
          function loader() {}
          export { loader };
        `,
      },
    },
  },

  // Exported declarations that `export { name as loader }` names, in a loader bundle

  {
    name: 'keeps an exported function that `export { getData as loader }` names',
    bundleTypes: LOADER,
    source: `
      export function getData() { return 1; }
      export { getData as loader };
    `,
    expected: {
      code: `
        function getData() { return 1; }
        export { getData as loader };
      `,
    },
  },
  {
    name: 'keeps an exported variable that `export { getData as loader }` names',
    bundleTypes: LOADER,
    source: `
      export const getData = () => 1;
      export { getData as loader };
    `,
    expected: {
      code: `
        const getData = () => 1;
        export { getData as loader };
      `,
    },
  },
  {
    name: 'handles an exported destructuring declaration that `export { getData as loader }` names',
    bundleTypes: LOADER,
    source: `
      export const { getData } = { getData: () => 1 };
      export { getData as loader };
    `,
    expected: {
      difference:
        'The Babel plugin does not change an exported destructuring declaration. The Noxcturnal plugin removes its export.',
      babel: {
        code: `
          export const { getData } = { getData: () => 1 };
          export { getData as loader };
        `,
        performConstantFolding: false,
      },
      noxcturnal: {
        code: `
          const { getData } = { getData: () => 1 };
          export { getData as loader };
        `,
      },
    },
  },
  {
    name: 'removes an exported declaration that only `export type { getData as loader }` names',
    bundleTypes: LOADER,
    source: `
      export const getData = 1;
      export type { getData as loader };
    `,
    expected: {
      code: `export type { getData as loader };`,
      hasLoader: false,
    },
  },
];

/**
 * Defines one test for each fixture and bundle type. `transformRoute()` must run only the plugin
 * under test on a route at `ROUTE_FILENAME` in a project at `PROJECT_ROOT`.
 */
export function describeLoaderExportFixtures(
  plugin: LoaderExportPlugin,
  transformRoute: (source: string, bundleType: BundleType) => TransformedRoute
): void {
  describe('shared loader export fixtures', () => {
    const cases = loaderExportFixtures.flatMap((fixture) =>
      fixture.bundleTypes.map((bundleType) => ({ fixture, bundleType, name: fixture.name }))
    );

    it.each(cases)('$name in a $bundleType bundle', ({ fixture, bundleType }) => {
      const result = transformRoute(fixture.source, bundleType);

      expect({
        code: normalizeCode(result.code),
        loaderReference: result.metadata.loaderReference,
        performConstantFolding: result.metadata.performConstantFolding ?? false,
      }).toEqual(normalizeExpectedOutput(expectedOutputFor(fixture, plugin)));
    });

    it('records only differences that change the output', () => {
      const differences = loaderExportFixtures.flatMap(({ name, expected }) =>
        'difference' in expected ? [{ name, expected }] : []
      );

      for (const { name, expected } of differences) {
        expect({ name, output: normalizeExpectedOutput(expected.babel) }).not.toEqual({
          name,
          output: normalizeExpectedOutput(expected.noxcturnal),
        });
      }
    });
  });
}

function expectedOutputFor(
  fixture: LoaderExportFixture,
  plugin: LoaderExportPlugin
): ExpectedOutput {
  return 'difference' in fixture.expected ? fixture.expected[plugin] : fixture.expected;
}

function normalizeExpectedOutput(expected: ExpectedOutput) {
  return {
    code: normalizeCode(expected.code),
    loaderReference: (expected.hasLoader ?? true) ? ROUTE_FILENAME : undefined,
    performConstantFolding: expected.performConstantFolding ?? true,
  };
}

/** Prints `code` again, so that formatting, comments, and quote style do not affect a comparison. */
function normalizeCode(code: string): string {
  const result = babel.transformSync(code, {
    babelrc: false,
    configFile: false,
    comments: false,
    sourceType: 'module',
    // A plugin that runs alone can leave an export of a name that it removed. The parser
    // reports that as a recoverable error.
    parserOpts: { plugins: ['typescript', 'jsx'], errorRecovery: true },
    plugins: [
      (): babel.PluginObj => ({
        visitor: {
          StringLiteral(path) {
            path.node.extra = undefined;
          },
        },
      }),
    ],
  });
  if (result?.code == null) {
    throw new Error('Could not print the code for a comparison.');
  }
  return result.code;
}
