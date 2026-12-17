/**
 * Copyright © 2024 650 Industries.
 */

import * as babel from '@babel/core';

import preset, { type BabelPresetExpoOptions } from '../..';

const ENABLED_CALLER = {
  name: 'metro',
  isDev: false,
  isServer: false,
  projectRoot: '/',
};

function getCaller(props: Record<string, string | boolean>): babel.TransformCaller {
  return props as unknown as babel.TransformCaller;
}

function createBabelOptions({
  filename,
  presetOptions,
}: {
  filename?: string;
  presetOptions?: BabelPresetExpoOptions;
}): babel.TransformOptions {
  return {
    // Ensure this is absolute to prevent the filename from being converted to absolute and breaking CI tests.
    filename: filename || '/unknown',

    babelrc: false,
    presets: [[preset, { disableImportExportTransform: true, ...presetOptions }]],
    sourceMaps: true,
    configFile: false,
    compact: false,
    comments: true,
    retainLines: false,
    caller: getCaller({ ...ENABLED_CALLER, platform: 'ios' }),
  };
}

const originalEnv = process.env;

beforeEach(() => {
  process.env = { ...originalEnv, FORCE_COLOR: '0' };
});

afterAll(() => {
  process.env = { ...originalEnv };
});

function transformClient({
  sourceCode,
  platform = 'ios',
  isDev = false,
  filename,
  projectRoot = ENABLED_CALLER.projectRoot,
  presetOptions,
}: {
  sourceCode: string;
  platform?: string;
  isDev?: boolean;
  filename?: string;
  projectRoot?: string;
  presetOptions?: BabelPresetExpoOptions;
}) {
  const options = {
    ...createBabelOptions({ filename, presetOptions }),
    caller: getCaller({ ...ENABLED_CALLER, isReactServer: false, platform, isDev, projectRoot }),
  };

  const results = babel.transform(sourceCode, options);
  if (!results) throw new Error('Failed to transform code');

  return {
    code: results.code,
    metadata: results.metadata as unknown as { expoDomComponentReference?: string },
  };
}

const sourceCode = `
"use dom"

export default function App() {
  return <div />
}`;

// Should be identical in development.
['ios', 'android'].forEach((platform) => {
  it(`adds dom components proxy for ${platform} in dev`, () => {
    const res = transformClient({ sourceCode, platform, isDev: true });
    expect(res.metadata.expoDomComponentReference).toBe('./unknown');
    expect(res.code).toMatch('react');
    expect(res.code).toMatch('expo/dom/internal');
    expect(res.code).toMatch(/unknown\?/);

    expect(res.code).toMatchInlineSnapshot(`
      "import React from 'react';
      import { WebView } from 'expo/dom/internal';
      var filePath = "unknown?file=" + "./unknown";
      var _Expo_DOMProxyComponent = React.forwardRef((props, ref) => {
        return React.createElement(WebView, Object.assign({
          ref
        }, props, {
          filePath
        }));
      });
      if (__DEV__) _Expo_DOMProxyComponent.displayName = "DOM(App)";
      export default _Expo_DOMProxyComponent;"
    `);
  });
});

it.each([true, false])('produces project-root-independent output in dev=%s', (isDev) => {
  const first = transformClient({
    sourceCode,
    isDev,
    projectRoot: '/worktrees/first',
    filename: '/worktrees/first/components/my #dom.tsx',
  });
  const second = transformClient({
    sourceCode,
    isDev,
    projectRoot: '/worktrees/second',
    filename: '/worktrees/second/components/my #dom.tsx',
  });
  expect(first.code).toBe(second.code);
  expect(first.metadata.expoDomComponentReference).toBe('./components/my #dom.tsx');
  expect(second.metadata.expoDomComponentReference).toBe('./components/my #dom.tsx');
  if (isDev) {
    expect(first.code).toContain(
      'var filePath = "my%20%23dom.tsx?file=" + "./components/my%20%23dom.tsx";'
    );
  }
});

it(`does nothing on web`, () => {
  const res = transformClient({ sourceCode, platform: 'web', isDev: false });
  expect(res.metadata.expoDomComponentReference).toBeUndefined();
  expect(res.code).not.toMatch('expo/dom/internal');
});

it(`adds dom components proxy for ios in production`, () => {
  const res = transformClient({ sourceCode, platform: 'ios', isDev: false });
  expect(res.metadata.expoDomComponentReference).toBe('./unknown');
  expect(res.code).toMatch('react');
  expect(res.code).toMatch('expo/dom/internal');
  expect(res.code).toMatch(/[a-zA-Z0-9]+\.html/);

  expect(res.code).toMatchInlineSnapshot(`
    "import React from 'react';
    import { WebView } from 'expo/dom/internal';
    var filePath = "b966e0976a8947c8f5222fcccdc0f49a.html";
    var _Expo_DOMProxyComponent = React.forwardRef((props, ref) => {
      return React.createElement(WebView, Object.assign({
        ref
      }, props, {
        filePath
      }));
    });
    if (false) _Expo_DOMProxyComponent.displayName = "DOM(App)";
    export default _Expo_DOMProxyComponent;"
  `);
});
it(`adds dom components proxy for android in production`, () => {
  const res = transformClient({ sourceCode, platform: 'android', isDev: false });
  expect(res.metadata.expoDomComponentReference).toBe('./unknown');
  expect(res.code).toMatch('react');
  expect(res.code).toMatch('expo/dom/internal');
  expect(res.code).toMatch(/[a-zA-Z0-9]+\.html/);

  expect(res.code).toMatchInlineSnapshot(`
    "import React from 'react';
    import { WebView } from 'expo/dom/internal';
    var filePath = "b966e0976a8947c8f5222fcccdc0f49a.html";
    var _Expo_DOMProxyComponent = React.forwardRef((props, ref) => {
      return React.createElement(WebView, Object.assign({
        ref
      }, props, {
        filePath
      }));
    });
    if (false) _Expo_DOMProxyComponent.displayName = "DOM(App)";
    export default _Expo_DOMProxyComponent;"
  `);
});
it(`keeps React import from tsx`, () => {
  const sourceCode = `
    'use dom';
    import React from 'react';

    export default function App() {
      return <div />;
    }`;
  const res = transformClient({
    sourceCode,
    filename: 'unknown.tsx',
    presetOptions: { disableImportExportTransform: false },
  });
  expect(res.code).toMatch(/var _react = _interopRequireDefault\(require\("react"\)\)/);
  expect(res.code).toMatch(/_react\.default/);
  expect(res.code).not.toMatch(/React\.createElement/);
});
it('allows type exports', () => {
  const sourceCode = `
    'use dom';

    export type CustomType = string;

    export interface CustomInterface {
      key: string;
    };

    export default function App() {
      return <div />;
    }
`;

  const res = transformClient({ sourceCode });
  expect(res.code).toMatch('expo/dom/internal');
});

it('asserts that Layout Routes cannot be DOM components', () => {
  const sourceCode = `
    'use dom';

    export default function App() {
      return <div />;
    }
`;

  expect(() => transformClient({ sourceCode, filename: '_layout.tsx' })).toThrow(
    /Layout routes cannot be marked as DOM components/
  );
});

it('asserts that API Routes cannot be DOM components', () => {
  const sourceCode = `
    'use dom';

    export default function App() {
      return <div />;
    }
`;

  expect(() => transformClient({ sourceCode, filename: 'foo+api.js' })).toThrow(
    /API routes cannot be marked as DOM components/
  );
});

describe('errors', () => {
  it(`throws when there are non-default exports`, () => {
    const sourceCode = `
        "use dom"

        export function App() {
        return <div />
        }`;

    expect(() => transformClient({ sourceCode })).toThrowErrorMatchingInlineSnapshot(`
      "/unknown: Modules with the "use dom" directive only support a single default export.
        2 |         "use dom"
        3 |
      > 4 |         export function App() {
          |         ^
        5 |         return <div />
        6 |         }"
    `);
  });
  it(`throws when there is no default export`, () => {
    const sourceCode = `
"use dom"

function App() {
    return <div />
}`;

    expect(() => transformClient({ sourceCode })).toThrowErrorMatchingInlineSnapshot(`
      "/unknown: The "use dom" directive requires a default export to be present in the file.
      > 1 |
          | ^
        2 | "use dom"
        3 |
        4 | function App() {"
    `);
  });
});
