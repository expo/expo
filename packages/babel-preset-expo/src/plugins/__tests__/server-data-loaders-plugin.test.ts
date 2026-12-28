/**
 * Copyright © 2025 650 Industries.
 */

import * as babel from '@babel/core';

import preset from '../..';

const CLIENT_CALLER = {
  name: 'metro',
  isDev: false,
  isServer: false,
  platform: 'web',
  projectRoot: '/',
  supportsStaticESM: true,
};

const SERVER_CALLER = {
  name: 'metro',
  isDev: false,
  isServer: true,
  platform: 'web',
  projectRoot: '/',
  supportsStaticESM: true,
};

const LOADER_BUNDLE_CALLER = {
  name: 'metro',
  isDev: false,
  isServer: true,
  isReactServer: false,
  isLoaderBundle: true,
  platform: 'web',
  projectRoot: '/',
  supportsStaticESM: true,
};

function getCaller(props: Record<string, string | boolean>): babel.TransformCaller {
  return props as unknown as babel.TransformCaller;
}

const DEF_OPTIONS = {
  // Ensure this is absolute to prevent the filename from being converted to absolute and breaking CI tests.
  filename: '/app/index',

  babelrc: false,
  presets: [preset],

  sourceMaps: true,
  configFile: false,
  compact: false,
  comments: true,
  retainLines: false,
};

const originalEnv = process.env;

beforeEach(() => {
  process.env = { ...originalEnv, FORCE_COLOR: '0' };
});

afterAll(() => {
  process.env = { ...originalEnv };
});

type BundleTypes = 'client' | 'server' | 'loader';

type TransformTestOptions = Partial<typeof DEF_OPTIONS> & {
  bundleType: BundleTypes;
};

function transformTest(code: string, { bundleType, ...defaultOverrideOpts }: TransformTestOptions) {
  const knownCallers = {
    client: CLIENT_CALLER,
    server: SERVER_CALLER,
    loader: LOADER_BUNDLE_CALLER,
  };
  const options = {
    ...DEF_OPTIONS,
    ...defaultOverrideOpts,
    caller: getCaller(knownCallers[bundleType]),
  };

  const results = babel.transform(code, options);
  if (!results) throw new Error('Failed to transform code');

  return {
    code: results.code,
    metadata: results.metadata as unknown as {
      performConstantFolding?: boolean;
      loaderReference?: string;
    },
  };
}

describe('client and server', () => {
  describe.each<BundleTypes>(['client', 'server'])(
    'removes loader exports for %s bundles',
    (bundleType: BundleTypes) => {
      it('removes `export async function loader() {}`', () => {
        const res = transformTest(
          `
      import { useLoaderData } from 'expo-router';

      export async function loader() {
        return { data: 'test' };
      }

      export default function Index() {
        const data = useLoaderData();
        return <div>{data.data}</div>;
      }
    `,
          { bundleType }
        );

        expect(res.metadata.performConstantFolding).toBe(true);
        expect(res.metadata.loaderReference).toBe('/app/index');
        expect(res.code).toMatchInlineSnapshot(`
          "import { useLoaderData } from 'expo-router';
          import { jsx as _jsx } from "react/jsx-runtime";
          export default function Index() {
            const data = useLoaderData();
            return /*#__PURE__*/_jsx("div", {
              children: data.data
            });
          }"
      `);
      });

      it('removes `export function loader() {}`', () => {
        const res = transformTest(
          `
      import { useLoaderData } from 'expo-router';

      export function loader() {
        return { data: 'test' };
      }

      export default function Index() {
        const data = useLoaderData();
        return <div>{data.data}</div>;
      }
    `,
          { bundleType }
        );

        expect(res.metadata.performConstantFolding).toBe(true);
        expect(res.metadata.loaderReference).toBe('/app/index');
        expect(res.code).toMatchInlineSnapshot(`
              "import { useLoaderData } from 'expo-router';
              import { jsx as _jsx } from "react/jsx-runtime";
              export default function Index() {
                const data = useLoaderData();
                return /*#__PURE__*/_jsx("div", {
                  children: data.data
                });
              }"
          `);
      });

      it('removes `export const loader = async () => {}`', () => {
        const res = transformTest(
          `
      import { useLoaderData } from 'expo-router';

      export const loader = async () => {
        return { data: 'test' };
      };

      export default function Index() {
        const data = useLoaderData();
        return <div>{data.data}</div>;
      }
    `,
          { bundleType }
        );

        expect(res.metadata.performConstantFolding).toBe(true);
        expect(res.metadata.loaderReference).toBe('/app/index');
        expect(res.code).toMatchInlineSnapshot(`
              "import { useLoaderData } from 'expo-router';
              import { jsx as _jsx } from "react/jsx-runtime";
              export default function Index() {
                const data = useLoaderData();
                return /*#__PURE__*/_jsx("div", {
                  children: data.data
                });
              }"
          `);
      });

      it('removes `export const loader = () => {}`', () => {
        const res = transformTest(
          `
      import { useLoaderData } from 'expo-router';

      export const loader = () => {
        return { data: 'test' };
      };

      export default function Index() {
        const data = useLoaderData();
        return <div>{data.data}</div>;
      }
    `,
          { bundleType }
        );

        expect(res.metadata.performConstantFolding).toBe(true);
        expect(res.metadata.loaderReference).toBe('/app/index');
        expect(res.code).toMatchInlineSnapshot(`
              "import { useLoaderData } from 'expo-router';
              import { jsx as _jsx } from "react/jsx-runtime";
              export default function Index() {
                const data = useLoaderData();
                return /*#__PURE__*/_jsx("div", {
                  children: data.data
                });
              }"
          `);
      });

      it('removes `export const loader = async function() {}`', () => {
        const res = transformTest(
          `
      import { useLoaderData } from 'expo-router';

      export const loader = async function() {
        return { data: 'test' };
      };

      export default function Index() {
        const data = useLoaderData();
        return <div>{data.data}</div>;
      }
    `,
          { bundleType }
        );

        expect(res.metadata.performConstantFolding).toBe(true);
        expect(res.metadata.loaderReference).toBe('/app/index');
        expect(res.code).toMatchInlineSnapshot(`
              "import { useLoaderData } from 'expo-router';
              import { jsx as _jsx } from "react/jsx-runtime";
              export default function Index() {
                const data = useLoaderData();
                return /*#__PURE__*/_jsx("div", {
                  children: data.data
                });
              }"
          `);
      });

      it('removes `export const loader = function() {}`', () => {
        const res = transformTest(
          `
      import { useLoaderData } from 'expo-router';

      export const loader = function() {
        return { data: 'test' };
      };

      export default function Index() {
        const data = useLoaderData();
        return <div>{data.data}</div>;
      }
    `,
          { bundleType }
        );

        expect(res.metadata.performConstantFolding).toBe(true);
        expect(res.metadata.loaderReference).toBe('/app/index');
        expect(res.code).toMatchInlineSnapshot(`
              "import { useLoaderData } from 'expo-router';
              import { jsx as _jsx } from "react/jsx-runtime";
              export default function Index() {
                const data = useLoaderData();
                return /*#__PURE__*/_jsx("div", {
                  children: data.data
                });
              }"
          `);
      });
    }
  );
});

describe('client', () => {
  describe('preserves non-loader exports', () => {
    it('preserves other named exports', () => {
      const res = transformTest(
        `
      import { useLoaderData } from 'expo-router';

      export async function loader() {
        return { data: 'test' };
      }

      export const unstable_settings = { anchor: 'index' };

      export default function Index() {
        const data = useLoaderData();
        return <div>{data.data}</div>;
      }
    `,
        { bundleType: 'client' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).toMatchInlineSnapshot(`
        "import { useLoaderData } from 'expo-router';
        import { jsx as _jsx } from "react/jsx-runtime";
        export const unstable_settings = {
          anchor: 'index'
        };
        export default function Index() {
          const data = useLoaderData();
          return /*#__PURE__*/_jsx("div", {
            children: data.data
          });
        }"
      `);
    });

    it('preserves multiple exports in same declaration', () => {
      const res = transformTest(
        `
      import { useLoaderData } from 'expo-router';

      export const loader = async () => {
        return { data: 'test' };
      }, unstable_settings = {
        anchor: 'index'
      }, generateStaticParams = () => ([
        { id: '1' }, { id: '2' }
      ]);

      export default function Index() {
        const data = useLoaderData();
        return <div>{data.data}</div>;
      }
    `,
        { bundleType: 'client' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).toMatchInlineSnapshot(`
        "import { useLoaderData } from 'expo-router';
        import { jsx as _jsx } from "react/jsx-runtime";
        export const unstable_settings = {
            anchor: 'index'
          },
          generateStaticParams = () => [{
            id: '1'
          }, {
            id: '2'
          }];
        export default function Index() {
          const data = useLoaderData();
          return /*#__PURE__*/_jsx("div", {
            children: data.data
          });
        }"
      `);
    });
  });

  describe('edge cases', () => {
    it('handles files with no loader export', () => {
      const res = transformTest(
        `
      export default function Index() {
        return <div>Index</div>;
      }
    `,
        { bundleType: 'client' }
      );

      expect(res.metadata.performConstantFolding).toBeUndefined();
      expect(res.metadata.loaderReference).toBeUndefined();
      expect(res.code).toMatchInlineSnapshot(`
        "import { jsx as _jsx } from "react/jsx-runtime";
        export default function Index() {
          return /*#__PURE__*/_jsx("div", {
            children: "Index"
          });
        }"
      `);
    });

    it('handles files with only loader export', () => {
      const res = transformTest(
        `
      export async function loader() {
        return { data: 'test' };
      }
    `,
        { bundleType: 'client' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).toMatchInlineSnapshot(`""`);
    });

    it('skips files outside app directory', () => {
      const res = transformTest(
        `
      export function loader() {
        return { data: 'test' };
      }

      function noop() {
        return;
      }

      export function MyComponent() {
        noop();
        const data = loader();
        return <div>{data.data}</div>;
      }
    `,
        {
          bundleType: 'client',
          filename: '/components/MyComponent',
        }
      );

      expect(res.metadata.performConstantFolding).toBeUndefined();
      expect(res.code).toMatchInlineSnapshot(`
        "import { jsx as _jsx } from "react/jsx-runtime";
        export function loader() {
          return {
            data: 'test'
          };
        }
        function noop() {
          return;
        }
        export function MyComponent() {
          noop();
          const data = loader();
          return /*#__PURE__*/_jsx("div", {
            children: data.data
          });
        }"
      `);
    });
  });
});

describe('server', () => {
  describe('preserves exports', () => {
    it('preserves non-loader exports', () => {
      const res = transformTest(
        `
      export async function loader() {
        return { data: 'test' };
      }

      export const unstable_settings = { anchor: 'index' };

      export default function Index() {
        return <div>Index</div>;
      }
    `,
        { bundleType: 'server' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).toMatchInlineSnapshot(`
        "import { jsx as _jsx } from "react/jsx-runtime";
        export const unstable_settings = {
          anchor: 'index'
        };
        export default function Index() {
          return /*#__PURE__*/_jsx("div", {
            children: "Index"
          });
        }"
      `);
    });
  });
});

describe('loader', () => {
  describe('removes non-loader exports', () => {
    it('removes default export in loader bundles', () => {
      const res = transformTest(
        `
      import { useLoaderData } from 'expo-router';

      export async function loader() {
        return { data: 'test' };
      }

      export default function Index() {
        const data = useLoaderData();
        return <div>{data.data}</div>;
      }
    `,
        { bundleType: 'loader' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).toMatchInlineSnapshot(`
        "import { useLoaderData } from 'expo-router';
        export async function loader() {
          return {
            data: 'test'
          };
        }"
      `);
    });

    it('removes other named exports in loader bundles', () => {
      const res = transformTest(
        `
      export async function loader() {
        return { data: 'test' };
      }

      export const unstable_settings = { anchor: 'index' };

      export function generateStaticParams() {
        return [{ id: '1' }];
      }

      export default function Index() {
        return <div>Index</div>;
      }
    `,
        { bundleType: 'loader' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).toMatchInlineSnapshot(`
        "export async function loader() {
          return {
            data: 'test'
          };
        }"
      `);
    });
  });

  describe('preserves loader exports', () => {
    it('preserves loader function declaration', () => {
      const res = transformTest(
        `
      export function loader() {
        return { data: 'test' };
      }

      export default function Index() {
        return <div>Index</div>;
      }
    `,
        { bundleType: 'loader' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).toMatchInlineSnapshot(`
        "export function loader() {
          return {
            data: 'test'
          };
        }"
      `);
    });

    it('preserves loader const arrow function', () => {
      const res = transformTest(
        `
      export const loader = async () => {
        return { data: 'test' };
      };

      export default function Index() {
        return <div>Index</div>;
      }
    `,
        { bundleType: 'loader' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).toMatchInlineSnapshot(`
        "export const loader = async () => {
          return {
            data: 'test'
          };
        };"
      `);
    });

    it('preserves loader const function expression', () => {
      const res = transformTest(
        `
      export const loader = function() {
        return { data: 'test' };
      };

      export default function Index() {
        return <div>Index</div>;
      }
    `,
        { bundleType: 'loader' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).toMatchInlineSnapshot(`
        "export const loader = function () {
          return {
            data: 'test'
          };
        };"
      `);
    });

    it('extracts loader from multi-declaration export', () => {
      const res = transformTest(
        `
      export const loader = async () => {
        return { data: 'test' };
      }, unstable_settings = {
        anchor: 'index'
      }, generateStaticParams = () => ([
        { id: '1' }
      ]);

      export default function Index() {
        return <div>Index</div>;
      }
    `,
        { bundleType: 'loader' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).toMatchInlineSnapshot(`
        "export const loader = async () => {
          return {
            data: 'test'
          };
        };"
      `);
    });

    it('preserves loader and its dependencies', () => {
      const res = transformTest(
        `
      import { fetchData } from './api';

      const CACHE_TTL = 3600;

      async function getData(id) {
        return fetchData(id, { ttl: CACHE_TTL });
      }

      export async function loader({ params }) {
        const data = await getData(params.id);
        return { data };
      }

      export default function Index() {
        return <div>Index</div>;
      }
    `,
        { bundleType: 'loader' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).toMatchInlineSnapshot(`
        "import { fetchData } from './api';
        const CACHE_TTL = 3600;
        async function getData(id) {
          return fetchData(id, {
            ttl: CACHE_TTL
          });
        }
        export async function loader({
          params
        }) {
          const data = await getData(params.id);
          return {
            data
          };
        }"
      `);
    });

    it('keeps an exported function that the loader calls, without its export', () => {
      const res = transformTest(
        `
      export function fetchPosts() {
        return db.query();
      }

      export async function loader() {
        return { posts: await fetchPosts() };
      }
    `,
        { bundleType: 'loader' }
      );

      expect(res.code).toMatch(/^function fetchPosts\(\)/m);
      expect(res.code).not.toMatch(/export function fetchPosts/);
      expect(res.code).toContain('export async function loader()');
    });
  });

  describe('edge cases', () => {
    it('handles files with no loader export', () => {
      const res = transformTest(
        `
      export default function Index() {
        return <div>Index</div>;
      }
    `,
        { bundleType: 'loader' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBeUndefined();
      expect(res.code).toMatchInlineSnapshot(`""`);
    });

    it('skips files outside app directory', () => {
      const res = transformTest(
        `
      export function loader() {
        return { data: 'test' };
      }

      export default function MyComponent() {
        return <div>Component</div>;
      }
    `,
        {
          bundleType: 'loader',
          filename: '/components/MyComponent',
        }
      );

      expect(res.metadata.performConstantFolding).toBeUndefined();
      expect(res.metadata.loaderReference).toBeUndefined();
      expect(res.code).toMatchInlineSnapshot(`
        "import { jsx as _jsx } from "react/jsx-runtime";
        export function loader() {
          return {
            data: 'test'
          };
        }
        export default function MyComponent() {
          return /*#__PURE__*/_jsx("div", {
            children: "Component"
          });
        }"
      `);
    });
  });
});

describe('specifier exports', () => {
  describe.each<BundleTypes>(['client', 'server'])('%s bundles', (bundleType: BundleTypes) => {
    it('removes `export { loader }` and its local declaration', () => {
      const res = transformTest(
        `
      function loader() {
        return { data: 'test' };
      }

      export { loader };

      export default function Index() {
        return <div>Index</div>;
      }
    `,
        { bundleType }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).not.toMatch(/\bloader\b/);
      expect(res.code).toContain('export default function Index()');
    });

    it('removes `export { getData as loader }` when only a type refers to `getData`', () => {
      const res = transformTest(
        `
      import { useLoaderData } from 'expo-router';
      import { readSecret } from './server-only';

      const getData = async () => ({ secret: readSecret() });

      export { getData as loader };

      export default function Index() {
        const data = useLoaderData<typeof getData>();
        return <div>{data.secret}</div>;
      }
    `,
        { bundleType, filename: '/app/index.tsx' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index.tsx');
      expect(res.code).not.toMatch(/\bgetData\b|\bloader\b|readSecret\(/);
    });

    it('removes a destructuring declaration that only `export { getData as loader }` uses', () => {
      const res = transformTest(
        `
      import { readSecret } from './server-only';
      const { getData } = readSecret();
      export { getData as loader };
      export default function Page() {
        return null;
      }
    `,
        { bundleType }
      );

      expect(res.code).not.toMatch(/\bgetData\b|readSecret\(/);
      expect(res.code).toContain('export default function Page()');
    });

    it('removes only `loader` from `export { loader, other }`', () => {
      const res = transformTest(
        `
      function loader() {
        return { data: 'test' };
      }
      const other = 1;

      export { loader, other };
    `,
        { bundleType }
      );

      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).not.toMatch(/\bloader\b/);
      expect(res.code).toContain('export { other }');
    });

    it('keeps the local declaration when other code uses it', () => {
      const res = transformTest(
        `
      function getData() {
        return { data: 'test' };
      }

      export { getData as loader };

      export default function Index() {
        return <div>{getData().data}</div>;
      }
    `,
        { bundleType }
      );

      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).not.toMatch(/\bloader\b/);
      expect(res.code).toContain('function getData()');
    });

    it('removes `export { loader } from` re-exports', () => {
      const res = transformTest(
        `
      export { loader } from './loader';
      export { other } from './other';
    `,
        { bundleType }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).not.toMatch(/\bloader\b/);
      expect(res.code).toContain(`export { other } from './other';`);
    });
  });

  describe('loader bundles', () => {
    it('keeps only `loader` from `export { loader, other }`', () => {
      const res = transformTest(
        `
      function loader() {
        return { data: 'test' };
      }
      function other() {}

      export { loader, other };
    `,
        { bundleType: 'loader' }
      );

      expect(res.metadata.performConstantFolding).toBe(true);
      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).toContain('export { loader }');
      expect(res.code).not.toMatch(/\bother\b/);
    });

    it('keeps `export { getData as loader } from` re-exports', () => {
      const res = transformTest(
        `
      export { getData as loader, other } from './data';
    `,
        { bundleType: 'loader' }
      );

      expect(res.metadata.loaderReference).toBe('/app/index');
      expect(res.code).toContain(`export { getData as loader } from './data';`);
    });

    it('removes a local that two removed specifiers name', () => {
      const res = transformTest(
        `
      const helper = 1;
      function loader() {}
      export { helper as x, helper as y, loader };
    `,
        { bundleType: 'loader' }
      );

      expect(res.code).toContain('export { loader }');
      expect(res.code).not.toMatch(/\bhelper\b/);
    });

    it.each([
      ['function', 'export function getData() { return 1; }'],
      ['const', 'export const getData = () => 1;'],
    ])('keeps an exported %s that `export { getData as loader }` names', (_kind, declaration) => {
      const res = transformTest(
        `
      ${declaration}
      export { getData as loader };
    `,
        { bundleType: 'loader' }
      );

      expect(res.code).toMatch(/^(function getData\(\)|const getData =)/m);
      expect(res.code).not.toMatch(/export (function|const) getData/);
      expect(res.code).toContain('export { getData as loader }');
    });

    it('keeps a specifier local that an exported variable named by `export { getData as loader }` uses', () => {
      const res = transformTest(
        `
      const fetchPosts = async () => db.query();
      export const getData = async () => ({ posts: await fetchPosts() });
      export { fetchPosts, getData as loader };
    `,
        { bundleType: 'loader' }
      );

      expect(res.code).toContain('const fetchPosts = async () => db.query();');
      expect(res.code).toMatch(/^const getData = /m);
      expect(res.code).toContain('export { getData as loader }');
      expect(res.code).not.toMatch(/export \{[^}]*\bfetchPosts\b/);
    });

    it('keeps an exported variable that `export { getData as loader }` calls, without its export', () => {
      const res = transformTest(
        `
      export const fetchPosts = async () => db.query();
      export const getData = async () => ({ posts: await fetchPosts() });
      export { getData as loader };
    `,
        { bundleType: 'loader' }
      );

      expect(res.code).toMatch(/^const fetchPosts = async \(\) => db\.query\(\);/m);
      expect(res.code).toMatch(/^const getData = /m);
      expect(res.code).toContain('export { getData as loader }');
    });

    it('keeps the source order of the declarators in a split `export const`', () => {
      const res = transformTest(
        `
      export const loader = () => meta, meta = { id: loader.length };
    `,
        { bundleType: 'loader' }
      );

      expect(res.code).toMatch(/^export const loader = \(\) => meta;\nconst meta = /m);
    });
  });
});
