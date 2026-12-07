/**
 * Copyright © 2024 650 Industries.
 */

import * as babel from '@babel/core';

import preset from '../..';

const ENABLED_CALLER = {
  name: 'metro',
  isDev: false,
  isServer: false,
  isReactServer: true,
  platform: 'ios',
  projectRoot: '/',
  supportsStaticESM: true,
};

function getCaller(props: Record<string, string | boolean>): babel.TransformCaller {
  return props as unknown as babel.TransformCaller;
}

const DEF_OPTIONS = {
  // Ensure this is absolute to prevent the filename from being converted to absolute and breaking CI tests.
  filename: '/unknown',

  babelrc: false,
  presets: [preset],

  sourceMaps: true,
  configFile: false,
  compact: false,
  comments: true,
  retainLines: false,
  caller: getCaller({ ...ENABLED_CALLER }),
};

const originalEnv = process.env;

beforeEach(() => {
  process.env = { ...originalEnv, FORCE_COLOR: '0' };
});

afterAll(() => {
  process.env = { ...originalEnv };
});

function transformTest(sourceCode: string, customOptions: { filename?: string } = {}) {
  const options = {
    ...DEF_OPTIONS,
    caller: getCaller(ENABLED_CALLER),
    ...customOptions,
  };

  const results = babel.transform(sourceCode, options);
  if (!results) throw new Error('Failed to transform code');
  const meta = results.metadata as unknown as {
    hasCjsExports?: boolean;
    reactServerExportNames?: string[];
  };

  // Parse again to ensure the output is valid code
  babel.parse(results.code!, options);

  return {
    code: results.code,
    hasCjsExports: meta.hasCjsExports,
    metadata: meta,
  };
}

// Like React's registerServerReference: a registered `$$id` can be redefined, a bound one cannot.
const SERVER_REFERENCE = Symbol.for('react.server.reference');
function createServerReferenceRegistry() {
  const registered: [unknown, string][] = [];
  function bind(this: any, ...args: unknown[]) {
    const bound = Function.prototype.bind.apply(this, args as [unknown, ...unknown[]]);
    return Object.defineProperties(bound, {
      $$typeof: { value: SERVER_REFERENCE },
      $$id: { value: this.$$id },
      $$bound: { value: [...(this.$$bound ?? []), ...args.slice(1)] },
      bind: { value: bind, configurable: true },
    });
  }
  const registerServerReference = (reference: Function, id: string, name: string) => {
    registered.push([reference, name]);
    return Object.defineProperties(reference, {
      $$typeof: { value: SERVER_REFERENCE },
      $$id: { value: `${id}#${name}`, configurable: true },
      $$bound: { value: null, configurable: true },
      bind: { value: bind, configurable: true },
    });
  };
  return { registered, registerServerReference };
}

function runServerModule(
  sourceCode: string,
  modules: Record<string, unknown> = {},
  { moduleDirective = true }: { moduleDirective?: boolean } = {}
) {
  const { code } = babel.transform(`${moduleDirective ? '"use server"; ' : ''}${sourceCode}`, {
    ...DEF_OPTIONS,
    caller: getCaller({ ...ENABLED_CALLER, supportsStaticESM: false }),
  })!;
  const registry = createServerReferenceRegistry();
  const registerServerReference = registry.registerServerReference;
  const moduleExports: Record<string, unknown> = {};
  new Function('require', 'exports', code!)(
    (id: string) =>
      id === 'react-server-dom-webpack/server'
        ? { registerServerReference }
        : (modules[id] ?? require(id)),
    moduleExports
  );
  const registered = Object.fromEntries(registry.registered.map(([value, name]) => [name, value]));
  return { moduleExports, registered, registrations: registry.registered };
}

describe('scope', () => {
  it('does not leak state between two different files', () => {
    const sourceCode = `"use server"; export const foo = async () => {}`;

    const aRes = babel.transform(sourceCode, {
      ...DEF_OPTIONS,
      filename: '/a',
      caller: getCaller(ENABLED_CALLER),
    })!.code;

    const bRes = babel.transform(sourceCode, {
      ...DEF_OPTIONS,
      filename: '/b',
      caller: getCaller(ENABLED_CALLER),
    })!.code;

    expect(aRes).toContain('"./a"');
    expect(aRes).not.toContain('"./b"');
    expect(bRes).toContain('"./b"');
    expect(bRes).not.toContain('"./a"');
  });
});

describe('syntax', () => {
  it('supports server actions with named functions', () => {
    expect(
      transformTest(`
  async function foo() {
      "use server"
      return 'bar';
  }`).code
    ).toMatchInlineSnapshot(`
      "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION"]}*/
      import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server"; // hoisted action: foo
      export var _$$INLINE_ACTION = _registerServerReference(async function foo() {
        return 'bar';
      }, "./unknown", "_$$INLINE_ACTION");
      var foo = _$$INLINE_ACTION;"
    `);
  });

  it('supports server actions with arrow functions', () => {
    expect(
      transformTest(`
  const foo = async (bar) => {
      "use server"
      return 'bar';
  }`).code
    ).toMatchInlineSnapshot(`
      "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION"]}*/
      import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
      // hoisted action: <anonymous>
      export var _$$INLINE_ACTION = _registerServerReference(async bar => {
        return 'bar';
      }, "./unknown", "_$$INLINE_ACTION");
      const foo = _$$INLINE_ACTION;"
    `);
  });

  it('supports top-level server action exports', () => {
    expect(
      transformTest(`

const external = () => {}

const SOME_CONSTANT = "beep";

export const test1 = async (x) => {
  "use server";
  return external([x, SOME_CONSTANT]);
};

export async function test2(x) {
  "use server";
  return external([x, SOME_CONSTANT]);
}

async function test2a(x) {
  "use server";
  return external([x, SOME_CONSTANT]);
}

export { test2a };

`).code
    ).toMatchInlineSnapshot(`
      "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION","_$$INLINE_ACTION2","_$$INLINE_ACTION3"]}*/
      import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
      // hoisted action: test2a
      export var _$$INLINE_ACTION3 = _registerServerReference(async function test2a(x) {
        return external([x, SOME_CONSTANT]);
      }, "./unknown", "_$$INLINE_ACTION3");
      var test2a = _$$INLINE_ACTION3;
      // hoisted action: test2
      export var _$$INLINE_ACTION2 = _registerServerReference(async function test2(x) {
        return external([x, SOME_CONSTANT]);
      }, "./unknown", "_$$INLINE_ACTION2");
      var test2 = _$$INLINE_ACTION2;
      const external = () => {};
      const SOME_CONSTANT = "beep";
      // hoisted action: <anonymous>
      export var _$$INLINE_ACTION = _registerServerReference(async x => {
        return external([x, SOME_CONSTANT]);
      }, "./unknown", "_$$INLINE_ACTION");
      export const test1 = _$$INLINE_ACTION;
      export { test2 };
      export { test2a };"
    `);
  });

  it('supports HOC server actions', () => {
    expect(
      transformTest(`
const external = () => {};

const SOME_CONSTANT = "beep";

const withAuth =
  (fn) =>
  async (...args) => {
    "use server";
    return fn(...args);
  };

export const test3 = withAuth(async (x) => {
  "use server";
  return external([x, SOME_CONSTANT]);
});
`).code
    ).toMatchInlineSnapshot(`
      "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION","_$$INLINE_ACTION2"]}*/
      import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
      var _wrapBoundArgs = thunk => {
        let cache;
        return {
          get value() {
            return cache || (cache = thunk());
          }
        };
      };
      // hoisted action: <anonymous>
      export var _$$INLINE_ACTION2 = _registerServerReference(async x => {
        return external([x, SOME_CONSTANT]);
      }, "./unknown", "_$$INLINE_ACTION2");
      // hoisted action: <anonymous>
      export var _$$INLINE_ACTION = _registerServerReference(async (_$$CLOSURE, ...args) => {
        var [fn] = _$$CLOSURE.value;
        return fn(...args);
      }, "./unknown", "_$$INLINE_ACTION");
      const external = () => {};
      const SOME_CONSTANT = "beep";
      const withAuth = fn => _$$INLINE_ACTION.bind(null, _wrapBoundArgs(() => [fn]));
      export const test3 = withAuth(_$$INLINE_ACTION2);"
    `);
  });

  it('supports module-level "use server" directive', () => {
    expect(
      transformTest(`
"use server"

export async function foo() {

}
    `).code
    ).toMatchInlineSnapshot(`
      "/*rsc/actions: {"id":"./unknown","names":["foo"]}*/
      import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
      export async function foo() {}
      if (typeof foo === "function" && foo.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(foo, "./unknown", "foo");"
    `);
  });

  it('supports actions that are defined after the return statement', () => {
    expect(
      transformTest(`
  const external = () => {}
  
  export const Test = ({ foo }) => {
    const foo2 = foo;
    return (
      <form action={doStuff}>
        <input name="test" type="text" />
        <button type="submit">Submit</button>
      </form>
    );
    async function doStuff(data) {
      "use server";
      const test = data.get("test");
      await external({ test, foo: foo2 });
      return { success: true };
    }
  };`).code
    ).toMatchInlineSnapshot(`
      "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION"]}*/
      import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
      var _wrapBoundArgs = thunk => {
        let cache;
        return {
          get value() {
            return cache || (cache = thunk());
          }
        };
      };
      import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
      const external = () => {};
      // hoisted action: doStuff
      export var _$$INLINE_ACTION = _registerServerReference(async function doStuff(_$$CLOSURE, data) {
        var [foo2] = _$$CLOSURE.value;
        const test = data.get("test");
        await external({
          test,
          foo: foo2
        });
        return {
          success: true
        };
      }, "./unknown", "_$$INLINE_ACTION");
      export const Test = ({
        foo
      }) => {
        var doStuff = _$$INLINE_ACTION.bind(null, _wrapBoundArgs(() => [foo2]));
        const foo2 = foo;
        return /*#__PURE__*/_jsxs("form", {
          action: doStuff,
          children: [/*#__PURE__*/_jsx("input", {
            name: "test",
            type: "text"
          }), /*#__PURE__*/_jsx("button", {
            type: "submit",
            children: "Submit"
          })]
        });
      };"
    `);
  });

  it('supports actions that are defined after the return statement in an extraneous closure', () => {
    expect(
      transformTest(`
const external = () => {}

export const Test2 = ({ foo }) => {
  const foo2 = foo;
  {
    return (
      <form action={doStuff}>
        <input name="test" type="text" />
        <button type="submit">Submit</button>
      </form>
    );

    async function doStuff(data) {
      "use server";
      const test = data.get("test");
      await doSomethingOnTheServer({ test, foo: foo2 });
      return { success: true };
    }
  }
};`).code
    ).toMatchInlineSnapshot(`
      "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION"]}*/
      import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
      var _wrapBoundArgs = thunk => {
        let cache;
        return {
          get value() {
            return cache || (cache = thunk());
          }
        };
      };
      import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
      const external = () => {};
      // hoisted action: doStuff
      export var _$$INLINE_ACTION = _registerServerReference(async function doStuff(_$$CLOSURE, data) {
        var [foo2] = _$$CLOSURE.value;
        const test = data.get("test");
        await doSomethingOnTheServer({
          test,
          foo: foo2
        });
        return {
          success: true
        };
      }, "./unknown", "_$$INLINE_ACTION");
      export const Test2 = ({
        foo
      }) => {
        const foo2 = foo;
        {
          var doStuff = _$$INLINE_ACTION.bind(null, _wrapBoundArgs(() => [foo2]));
          return /*#__PURE__*/_jsxs("form", {
            action: doStuff,
            children: [/*#__PURE__*/_jsx("input", {
              name: "test",
              type: "text"
            }), /*#__PURE__*/_jsx("button", {
              type: "submit",
              children: "Submit"
            })]
          });
        }
      };"
    `);
  });

  describe('default export', () => {
    it('supports top-level directive with default export of named function', () => {
      expect(
        transformTest(`
  "use server";
  
  export default async function test() {
  }`).code
      ).toMatchInlineSnapshot(`
        "/*rsc/actions: {"id":"./unknown","names":["default"]}*/
        import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
        export default async function test() {}
        if (typeof test === "function" && test.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(test, "./unknown", "default");"
      `);
    });
    it('supports top-level directive with default export of named function with JSX', () => {
      expect(
        transformTest(`
  "use server";
  
  export default async function test() {
    return <div>hello</div>
  }`).code
      ).toMatchInlineSnapshot(`
        "/*rsc/actions: {"id":"./unknown","names":["default"]}*/
        import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
        import { jsx as _jsx } from "react/jsx-runtime";
        export default async function test() {
          return /*#__PURE__*/_jsx("div", {
            children: "hello"
          });
        }
        if (typeof test === "function" && test.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(test, "./unknown", "default");"
      `);
    });

    it('supports top-level directive with default export of anonymous function', () => {
      expect(
        transformTest(`
  "use server";
  export default async function(formData) { 
  };`).code
      ).toMatchInlineSnapshot(`
        "/*rsc/actions: {"id":"./unknown","names":["default"]}*/
        import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
        export default async function _$$INLINE_ACTION(formData) {}
        ;
        if (typeof _$$INLINE_ACTION === "function" && _$$INLINE_ACTION.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(_$$INLINE_ACTION, "./unknown", "default");"
      `);
    });

    it('supports top-level directive with default export of named arrow function', () => {
      expect(
        transformTest(`
  "use server";
  export default foo = async (formData) => {
  };`).code
      ).toMatchInlineSnapshot(`
        "/*rsc/actions: {"id":"./unknown","names":["default"]}*/
        import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
        var _default = foo = async formData => {};
        export { _default as default };
        if (typeof _default === "function" && _default.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(_default, "./unknown", "default");"
      `);
    });
    it('supports top-level directive with default export of named arrow function with JSX', () => {
      const code = transformTest(`
        "use server";
        export default foo = async (formData) => {
        return <div />
        };`).code;
      // Ensure the JSX is removed
      expect(code).not.toMatch('<');
      expect(code).toMatchInlineSnapshot(`
        "/*rsc/actions: {"id":"./unknown","names":["default"]}*/
        import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
        import { jsx as _jsx } from "react/jsx-runtime";
        var _default = foo = async formData => {
          return /*#__PURE__*/_jsx("div", {});
        };
        export { _default as default };
        if (typeof _default === "function" && _default.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(_default, "./unknown", "default");"
      `);
    });

    it('supports top-level directive with default export of anonymous arrow function', () => {
      expect(
        transformTest(`
  "use server";
  export default async (formData) => { 
  };`).code
      ).toMatchInlineSnapshot(`
        "/*rsc/actions: {"id":"./unknown","names":["default"]}*/
        import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
        var _default = async formData => {};
        export { _default as default };
        if (typeof _default === "function" && _default.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(_default, "./unknown", "default");"
      `);
    });

    it('supports top-level directive with default export and non-default', () => {
      expect(
        transformTest(`
  "use server";

export const greet = async (inputName: string) => 'hello';

export default function ServerActionsInFile() {
  return <div>Hey</div>;
}
`).code
      ).toMatchInlineSnapshot(`
        "/*rsc/actions: {"id":"./unknown","names":["greet","default"]}*/
        import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
        import { jsx as _jsx } from "react/jsx-runtime";
        export const greet = async inputName => 'hello';
        export default function ServerActionsInFile() {
          return /*#__PURE__*/_jsx("div", {
            children: "Hey"
          });
        }
        if (typeof greet === "function" && greet.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(greet, "./unknown", "greet");
        if (typeof ServerActionsInFile === "function" && ServerActionsInFile.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(ServerActionsInFile, "./unknown", "default");"
      `);
    });

    it('supports top-level directive with default export of variable', () => {
      expect(
        transformTest(`
"use server";

async function test() {
}

export default test;
`).code
      ).toMatchInlineSnapshot(`
        "/*rsc/actions: {"id":"./unknown","names":["default"]}*/
        import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
        async function test() {}
        var _default = test;
        export { _default as default };
        if (typeof _default === "function" && _default.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(_default, "./unknown", "default");"
      `);
    });
    it('supports top-level directive with default export of arrow function variable', () => {
      expect(
        transformTest(`
"use server";

const test = async () => {
}

export default test;
`).code
      ).toMatchInlineSnapshot(`
        "/*rsc/actions: {"id":"./unknown","names":["default"]}*/
        import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
        const test = async () => {};
        var _default = test;
        export { _default as default };
        if (typeof _default === "function" && _default.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(_default, "./unknown", "default");"
      `);
    });
    it.each([
      ['function expression', 'const test = async function () {};'],
      ['import', `import test from './test';`],
    ])('registers a default export of a %s variable', (_name, declaration) => {
      const result = transformTest(`"use server";\n${declaration}\nexport default test;`);
      expect(result.metadata.reactServerExportNames).toEqual(['default']);
      expect(result.code).toContain('var _default = test;');
      expect(result.code).toContain('_registerServerReference(_default, "./unknown", "default")');
    });
    it('registers a default export of an undeclared global through a local alias', () => {
      const result = transformTest(`"use server"; export default fetch;`);
      expect(result.metadata.reactServerExportNames).toEqual(['default']);
      expect(result.code).toContain('var _default = fetch;');
      expect(result.code).toContain('_registerServerReference(_default, "./unknown", "default")');
    });
    it('skips default exports of types', () => {
      expect(
        transformTest(
          `
"use server";
type Test = {
  foo: string;
}
export default Test;
`,
          {
            filename: '/unknown.ts',
          }
        ).code
      ).toMatchInlineSnapshot(`"export {};"`);
    });
    it('skips exports of type aliases', () => {
      expect(
        transformTest(
          `
"use server";

export type Test = {
  foo: string;
}
`,
          {
            filename: '/unknown.ts',
          }
        ).code
      ).toMatchInlineSnapshot(`""`);
    });
  });
});

describe('assertions', () => {
  it('asserts that server actions must be async functions', () => {
    expect(() =>
      transformTest(`
  function foo() {
      "use server"
  }`)
    ).toThrowErrorMatchingInlineSnapshot(`
      "/unknown: functions marked with "use server" must be async
        1 |
      > 2 |   function foo() {
          |   ^
        3 |       "use server"
        4 |   }"
    `);
  });
  it('asserts that server actions must be async functions (default export)', () => {
    expect(() =>
      transformTest(`
  export default function foo() {
      "use server"
  }`)
    ).toThrowErrorMatchingInlineSnapshot(`
      "/unknown: functions marked with "use server" must be async
        1 |
      > 2 |   export default function foo() {
          |                  ^
        3 |       "use server"
        4 |   }"
    `);
  });
  it('asserts that arrow-based server actions must be async', () => {
    expect(() =>
      transformTest(`
  const foo = () => {
      "use server"
  }`)
    ).toThrowErrorMatchingInlineSnapshot(`
      "/unknown: functions marked with "use server" must be async
        1 |
      > 2 |   const foo = () => {
          |               ^
        3 |       "use server"
        4 |   }"
    `);
  });
  it('registers only the exports that are functions, like React', () => {
    const { moduleExports, registered } = runServerModule(`export const value = 1;`);
    expect(moduleExports.value).toBe(1);
    expect(registered).toEqual({});
  });
  it.each([
    [
      `export { action as alias }; export async function action() {} export default action;`,
      'alias',
    ],
    [`export default async function action() {} export { action as alias };`, 'default'],
    [`export default class Action {} export { Action as alias };`, 'default'],
  ])('registers %s once, under the first name that exports it, like React', (source, name) => {
    const { registered } = runServerModule(source);
    expect(Object.keys(registered)).toEqual([name]);
  });
  it.each([
    [
      'an unrelated nested inline action with the same name',
      `export async function save() { return 1; } function outer() { async function save() { "use server"; return 2; } return save; }`,
      [expect.stringContaining('$$INLINE_ACTION'), 'save'],
      1,
    ],
    [
      'a parenthesized inline action',
      `export const save = (async () => { "use server"; return 2; });`,
      [expect.stringContaining('$$INLINE_ACTION')],
      2,
    ],
    [
      'an inline action as a destructuring default',
      `export const { save = async () => { "use server"; return 2; } } = {};`,
      [expect.stringContaining('$$INLINE_ACTION')],
      2,
    ],
    [
      'a bound inline action',
      `export const save = (() => { const value = 2; return async () => { "use server"; return value; }; })();`,
      [expect.stringContaining('$$INLINE_ACTION')],
      2,
    ],
  ])('registers %s once', async (_name, source, names, result) => {
    const { moduleExports, registrations } = runServerModule(source);
    expect(registrations.map(([, name]) => name)).toEqual(names);
    await expect((moduleExports.save as () => Promise<number>)()).resolves.toBe(result);
  });
  it.each([
    [
      'an exported',
      `globalThis.before = typeof action; export async function action() { "use server"; return 42; }`,
      (moduleExports: any) => moduleExports.action,
    ],
    [
      'a top-level',
      `globalThis.before = typeof action; async function action() { "use server"; return 42; } export const get = () => action;`,
      (moduleExports: any) => moduleExports.get(),
    ],
    [
      'a nested, capturing',
      `export function outer(value) { globalThis.before = typeof action; return action; async function action() { "use server"; return value; } }`,
      (moduleExports: any) => moduleExports.outer(42),
    ],
  ])(
    'initializes %s inline server action declaration before it runs',
    async (_name, source, getAction) => {
      const global = globalThis as { before?: string };
      delete global.before;
      const { moduleExports, registrations } = runServerModule(
        source,
        {},
        { moduleDirective: false }
      );
      const action = getAction(moduleExports);
      expect(global.before).toBe('function');
      expect(registrations.map(([, name]) => name)).toEqual([
        expect.stringContaining('$$INLINE_ACTION'),
      ]);
      await expect(action()).resolves.toBe(42);
      delete global.before;
    }
  );
  it('exports and registers the value of an imported default export at its declaration', () => {
    const b = {
      __esModule: true,
      action: async () => 1,
      change() {
        b.action = async () => 2;
      },
    };
    const { moduleExports, registered } = runServerModule(
      `import { action, change } from './b'; export default action; change();`,
      { './b': b }
    );
    expect(registered.default).toBe(moduleExports.default);
    expect(moduleExports.default).not.toBe(b.action);
  });
  it('exports and registers the value of a default export at its declaration', async () => {
    const { moduleExports, registered } = runServerModule(
      `let action = async () => 1; export default action; action = async () => 2;`
    );
    expect(registered.default).toBe(moduleExports.default);
    await expect((moduleExports.default as () => Promise<number>)()).resolves.toBe(1);
  });
  it.each([
    ['exports before their declaration', `export { action }; const action = async () => 1;`],
    ['reassigned exports', `export let action = 1; action = async () => 2;`],
    ['default assignments', `let action; export default action = async () => 1;`],
    ['re-exports', `export { action, default } from './b';`],
  ])('registers %s after the module body runs, like React', (_name, source) => {
    const b = { __esModule: true, action: async () => 1, default: async () => 2 };
    const { moduleExports, registered } = runServerModule(source, { './b': b });
    expect(Object.keys(registered)).toEqual(Object.keys(moduleExports));
    for (const name of Object.keys(registered)) {
      expect(typeof registered[name]).toBe('function');
      expect(registered[name]).toBe(moduleExports[name]);
    }
  });
  it.each([
    ['re-exports', `export { a, default } from './b';`, ['a', 'default']],
    ['destructured exports', `export const { a, b: [c] } = obj;`, ['a', 'c']],
    ['class exports', `export class A {}`, ['A']],
    ['default class exports', `export default class {}`, ['default']],
    ['default expression exports', `export default make();`, ['default']],
    ['namespace re-exports', `export * as ns from './b';`, []],
    ['namespace exports', `import * as ns from './b'; export { ns };`, []],
    ['default interface exports', `export default interface A {}`, []],
    [
      'enum and namespace exports',
      `export enum A { B } export namespace C { export const x = 1; }`,
      ['A', 'C'],
    ],
    [
      'type and ambient exports',
      `type A = 1; interface B {} declare const c: number; declare function d(): void; const e = 1; export { A, B, c, d, e };`,
      ['e'],
    ],
  ])('compiles %s like React', (_name, source, names) => {
    const { code, metadata } = transformTest(`"use server"; ${source}`, {
      filename: '/unknown.ts',
    });
    expect(metadata.reactServerExportNames).toEqual(names.length ? names : undefined);
    if (!names.length) expect(code).not.toContain('registerServerReference');
  });
});

it('binds props to server actions', () => {
  expect(
    transformTest(`

function Something({ shared }) {
  const foo = async () => {
      "use server"
      return shared;
  }
}

    `).code
  ).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
    var _wrapBoundArgs = thunk => {
      let cache;
      return {
        get value() {
          return cache || (cache = thunk());
        }
      };
    };
    // hoisted action: <anonymous>
    export var _$$INLINE_ACTION = _registerServerReference(async _$$CLOSURE => {
      var [shared] = _$$CLOSURE.value;
      return shared;
    }, "./unknown", "_$$INLINE_ACTION");
    function Something({
      shared
    }) {
      const foo = _$$INLINE_ACTION.bind(null, _wrapBoundArgs(() => [shared]));
    }"
  `);
});

it('supports top-level directive', () => {
  expect(
    transformTest(`

"use server";
import { doSomethingOnTheServer } from "../server-stuff";

const SOME_CONSTANT = "beep";

export const test1 = async (formData) => {
  return doSomethingOnTheServer([formData, SOME_CONSTANT]);
};

export async function test2() {
  return doSomethingOnTheServer([SOME_CONSTANT]);
}

export { test2 as default, test2 as test3 };

async function test2a(formData) {
  return doSomethingOnTheServer([formData, SOME_CONSTANT]);
}

export { test2a };
`).code
  ).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["test1","test2","default","test3","test2a"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
    import { doSomethingOnTheServer } from "../server-stuff";
    const SOME_CONSTANT = "beep";
    export const test1 = async formData => {
      return doSomethingOnTheServer([formData, SOME_CONSTANT]);
    };
    export async function test2() {
      return doSomethingOnTheServer([SOME_CONSTANT]);
    }
    export { test2 as default, test2 as test3 };
    async function test2a(formData) {
      return doSomethingOnTheServer([formData, SOME_CONSTANT]);
    }
    export { test2a };
    if (typeof test1 === "function" && test1.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(test1, "./unknown", "test1");
    if (typeof test2 === "function" && test2.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(test2, "./unknown", "test2");
    if (typeof test2a === "function" && test2a.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(test2a, "./unknown", "test2a");"
  `);
});
it('supports top-level directive mixed with closure-level directives', () => {
  expect(
    transformTest(`

"use server";
import { doSomethingOnTheServer } from "../server-stuff";

const SOME_CONSTANT = "beep";

export const test1 = async (formData) => {
  return doSomethingOnTheServer(["top-level", formData, SOME_CONSTANT]);
};

const withAuth =
  (fn) =>
  async (...args) => {
    "use server";
    console.log("checking auth");
    return fn(...args);
  };

export const test4 = withAuth(async (x) => {
  "use server";
  return doSomethingOnTheServer(["inline-wrapped", x, SOME_CONSTANT]);
});
`).code
  ).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["test1","_$$INLINE_ACTION","test4","_$$INLINE_ACTION2"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
    var _wrapBoundArgs = thunk => {
      let cache;
      return {
        get value() {
          return cache || (cache = thunk());
        }
      };
    };
    import { doSomethingOnTheServer } from "../server-stuff";
    // hoisted action: <anonymous>
    export var _$$INLINE_ACTION2 = _registerServerReference(async x => {
      return doSomethingOnTheServer(["inline-wrapped", x, SOME_CONSTANT]);
    }, "./unknown", "_$$INLINE_ACTION2");
    // hoisted action: <anonymous>
    export var _$$INLINE_ACTION = _registerServerReference(async (_$$CLOSURE, ...args) => {
      var [fn] = _$$CLOSURE.value;
      console.log("checking auth");
      return fn(...args);
    }, "./unknown", "_$$INLINE_ACTION");
    const SOME_CONSTANT = "beep";
    export const test1 = async formData => {
      return doSomethingOnTheServer(["top-level", formData, SOME_CONSTANT]);
    };
    const withAuth = fn => _$$INLINE_ACTION.bind(null, _wrapBoundArgs(() => [fn]));
    export const test4 = withAuth(_$$INLINE_ACTION2);
    if (typeof test1 === "function" && test1.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(test1, "./unknown", "test1");
    if (typeof test4 === "function" && test4.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(test4, "./unknown", "test4");"
  `);
});

it('supports arrow function actions that are defined as props in JSX and using props', () => {
  expect(
    transformTest(`
import { doSomethingOnTheServer } from "../server-stuff";

export const Test = ({ foo, bar }) => {
  return (
    <form
      action={async (data) => {
        "use server";
        const test = data.get("test");
        await doSomethingOnTheServer({ test, foo });
        return { success: true };
      }}
    >
      <input name="test" type="text" />
      <button type="submit">Submit</button>
      <button
        type="button"
        formAction={async (data) => {
          "use server";
          const test = data.get("test");
          await doSomethingOnTheServer({ test, foo, bar });
          return { success: true };
        }}
      >
        Submit
      </button>
    </form>
  );
};`).code
  ).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION","_$$INLINE_ACTION2"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
    var _wrapBoundArgs = thunk => {
      let cache;
      return {
        get value() {
          return cache || (cache = thunk());
        }
      };
    };
    import { doSomethingOnTheServer } from "../server-stuff";
    import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
    // hoisted action: <anonymous>
    export var _$$INLINE_ACTION2 = _registerServerReference(async (_$$CLOSURE2, data) => {
      var [bar, foo] = _$$CLOSURE2.value;
      const test = data.get("test");
      await doSomethingOnTheServer({
        test,
        foo,
        bar
      });
      return {
        success: true
      };
    }, "./unknown", "_$$INLINE_ACTION2");
    // hoisted action: <anonymous>
    export var _$$INLINE_ACTION = _registerServerReference(async (_$$CLOSURE, data) => {
      var [foo] = _$$CLOSURE.value;
      const test = data.get("test");
      await doSomethingOnTheServer({
        test,
        foo
      });
      return {
        success: true
      };
    }, "./unknown", "_$$INLINE_ACTION");
    export const Test = ({
      foo,
      bar
    }) => {
      return /*#__PURE__*/_jsxs("form", {
        action: _$$INLINE_ACTION.bind(null, _wrapBoundArgs(() => [foo])),
        children: [/*#__PURE__*/_jsx("input", {
          name: "test",
          type: "text"
        }), /*#__PURE__*/_jsx("button", {
          type: "submit",
          children: "Submit"
        }), /*#__PURE__*/_jsx("button", {
          type: "button",
          formAction: _$$INLINE_ACTION2.bind(null, _wrapBoundArgs(() => [bar, foo])),
          children: "Submit"
        })]
      });
    };"
  `);
});

it('supports arrow function actions that are defined in a function component and using props', () => {
  expect(
    transformTest(`
import { doSomethingOnTheServer } from "../server-stuff";

export const Test = ({ foo }) => {
  const doStuff = async (data) => {
    "use server";
    const test = data.get("test");
    await doSomethingOnTheServer({ test, foo });
    return { success: true };
  };
  return (
    <form action={doStuff}>
      <input name="test" type="text" />
      <button type="submit">Submit</button>
    </form>
  );
};`).code
  ).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
    var _wrapBoundArgs = thunk => {
      let cache;
      return {
        get value() {
          return cache || (cache = thunk());
        }
      };
    };
    import { doSomethingOnTheServer } from "../server-stuff";
    import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
    // hoisted action: <anonymous>
    export var _$$INLINE_ACTION = _registerServerReference(async (_$$CLOSURE, data) => {
      var [foo] = _$$CLOSURE.value;
      const test = data.get("test");
      await doSomethingOnTheServer({
        test,
        foo
      });
      return {
        success: true
      };
    }, "./unknown", "_$$INLINE_ACTION");
    export const Test = ({
      foo
    }) => {
      const doStuff = _$$INLINE_ACTION.bind(null, _wrapBoundArgs(() => [foo]));
      return /*#__PURE__*/_jsxs("form", {
        action: doStuff,
        children: [/*#__PURE__*/_jsx("input", {
          name: "test",
          type: "text"
        }), /*#__PURE__*/_jsx("button", {
          type: "submit",
          children: "Submit"
        })]
      });
    };"
  `);
});

it('supports function server actions binding in order with extraneous imports at the end of the file', () => {
  const code = transformTest(`
    async function innerAction() {
      "use server";
    }

    function wrapAction() {
      return innerAction.bind(null, {});
    }

      // The extraneous import shifts the import to the wrong place
      import "foo"
    `).code!;
  expect(code).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server"; // hoisted action: innerAction
    export var _$$INLINE_ACTION = _registerServerReference(async function innerAction() {}, "./unknown", "_$$INLINE_ACTION");
    var innerAction = _$$INLINE_ACTION;
    function wrapAction() {
      return innerAction.bind(null, {});
    }

    // The extraneous import shifts the import to the wrong place
    import "foo";"
  `);

  // find the first line where 'var innerAction = _$$INLINE_ACTION;' is defined
  const INLINE_ACTION = code
    .split('\n')
    .findIndex((line) => line.includes(' innerAction = _$$INLINE_ACTION;'));

  // find the first line where 'var _$$INLINE_ACTION =' is defined
  const INLINE_ACTION_DECLARATION = code
    .split('\n')
    .findIndex((line) => line.includes(' _$$INLINE_ACTION ='));

  expect(INLINE_ACTION_DECLARATION).toBeLessThan(INLINE_ACTION);
});

it('supports arrow function server actions binding in order with extraneous imports at the end of the file', () => {
  const code = transformTest(`    
    const innerAction = async () => {
      "use server";
    }
    
    function wrapAction() {
      return innerAction.bind(null, {});
    }
    
      // The extraneous import shifts the import to the wrong place
      import "foo"
    `).code!;
  expect(code).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
    // hoisted action: <anonymous>
    export var _$$INLINE_ACTION = _registerServerReference(async () => {}, "./unknown", "_$$INLINE_ACTION");
    const innerAction = _$$INLINE_ACTION;
    function wrapAction() {
      return innerAction.bind(null, {});
    }

    // The extraneous import shifts the import to the wrong place
    import "foo";"
  `);

  // find the first line where 'var innerAction = _$$INLINE_ACTION;' is defined
  const INLINE_ACTION = code
    .split('\n')
    .findIndex((line) => line.includes(' innerAction = _$$INLINE_ACTION;'));

  // find the first line where 'var _$$INLINE_ACTION =' is defined
  const INLINE_ACTION_DECLARATION = code
    .split('\n')
    .findIndex((line) => line.includes(' _$$INLINE_ACTION ='));

  expect(INLINE_ACTION_DECLARATION).toBeLessThan(INLINE_ACTION);
});

it('supports function expression server actions binding in order with extraneous imports at the end of the file', () => {
  const code = transformTest(`    
    const innerAction = async function() {
      "use server";
    }
    
    function wrapAction() {
      return innerAction.bind(null, {});
    }
    
      // The extraneous import shifts the import to the wrong place
      import "foo"
    `).code!;
  expect(code).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
    // hoisted action: <anonymous>
    export var _$$INLINE_ACTION = _registerServerReference(async function () {}, "./unknown", "_$$INLINE_ACTION");
    const innerAction = _$$INLINE_ACTION;
    function wrapAction() {
      return innerAction.bind(null, {});
    }

    // The extraneous import shifts the import to the wrong place
    import "foo";"
  `);

  // find the first line where 'var innerAction = _$$INLINE_ACTION;' is defined
  const INLINE_ACTION = code
    .split('\n')
    .findIndex((line) => line.includes(' innerAction = _$$INLINE_ACTION;'));

  // find the first line where 'var _$$INLINE_ACTION =' is defined
  const INLINE_ACTION_DECLARATION = code
    .split('\n')
    .findIndex((line) => line.includes(' _$$INLINE_ACTION ='));

  expect(INLINE_ACTION_DECLARATION).toBeLessThan(INLINE_ACTION);
});

it('supports nested server actions', () => {
  expect(
    transformTest(`
/* eslint-disable @typescript-eslint/no-unused-vars */
import { doSomethingOnTheServer } from "../server-stuff";
import "./server-stuff";

export const Test = ({ foo }) => {
  const foo1 = foo;

  async function doStuff(data) {
    "use server";

    const nested = async () => {
      "use server";
      console.log("hi from nested!", foo1);
    };
    await nested();

    const test = data.get("test");
    await doSomethingOnTheServer({ test, foo: foo1 });
  }
  return (
    <form action={doStuff}>
      <input name="test" type="text" />
      <button type="submit">Submit</button>
    </form>
  );
};`).code
  ).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION","_$$INLINE_ACTION2"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
    var _wrapBoundArgs = thunk => {
      let cache;
      return {
        get value() {
          return cache || (cache = thunk());
        }
      };
    };
    /* eslint-disable @typescript-eslint/no-unused-vars */
    import { doSomethingOnTheServer } from "../server-stuff";
    import "./server-stuff";
    import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
    // hoisted action: <anonymous>
    export var _$$INLINE_ACTION2 = _registerServerReference(async _$$CLOSURE2 => {
      var [foo1] = _$$CLOSURE2.value;
      console.log("hi from nested!", foo1);
    }, "./unknown", "_$$INLINE_ACTION2");
    // hoisted action: doStuff
    export var _$$INLINE_ACTION = _registerServerReference(async function doStuff(_$$CLOSURE, data) {
      var [foo1] = _$$CLOSURE.value;
      const nested = _$$INLINE_ACTION2.bind(null, _wrapBoundArgs(() => [foo1]));
      await nested();
      const test = data.get("test");
      await doSomethingOnTheServer({
        test,
        foo: foo1
      });
    }, "./unknown", "_$$INLINE_ACTION");
    export const Test = ({
      foo
    }) => {
      var doStuff = _$$INLINE_ACTION.bind(null, _wrapBoundArgs(() => [foo1]));
      const foo1 = foo;
      return /*#__PURE__*/_jsxs("form", {
        action: doStuff,
        children: [/*#__PURE__*/_jsx("input", {
          name: "test",
          type: "text"
        }), /*#__PURE__*/_jsx("button", {
          type: "submit",
          children: "Submit"
        })]
      });
    };"
  `);
});

it('supports named actions that are defined in a function component and using props', () => {
  expect(
    transformTest(`
import { doSomethingOnTheServer } from "../server-stuff";

export const Test = ({ foo }) => {
  async function doStuff(data) {
    "use server";
    const test = data.get("test");
    await doSomethingOnTheServer({ test, foo });
    return { success: true };
  }
  return (
    <form action={doStuff}>
      <input name="test" type="text" />
      <button type="submit">Submit</button>
    </form>
  );
};`).code
  ).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
    var _wrapBoundArgs = thunk => {
      let cache;
      return {
        get value() {
          return cache || (cache = thunk());
        }
      };
    };
    import { doSomethingOnTheServer } from "../server-stuff";
    import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
    // hoisted action: doStuff
    export var _$$INLINE_ACTION = _registerServerReference(async function doStuff(_$$CLOSURE, data) {
      var [foo] = _$$CLOSURE.value;
      const test = data.get("test");
      await doSomethingOnTheServer({
        test,
        foo
      });
      return {
        success: true
      };
    }, "./unknown", "_$$INLINE_ACTION");
    export const Test = ({
      foo
    }) => {
      var doStuff = _$$INLINE_ACTION.bind(null, _wrapBoundArgs(() => [foo]));
      return /*#__PURE__*/_jsxs("form", {
        action: doStuff,
        children: [/*#__PURE__*/_jsx("input", {
          name: "test",
          type: "text"
        }), /*#__PURE__*/_jsx("button", {
          type: "submit",
          children: "Submit"
        })]
      });
    };"
  `);
});

it('supports named actions that are defined in JSX props', () => {
  expect(
    transformTest(`
import { doSomethingOnTheServer } from "../server-stuff";

export const Test = ({ foo }) => {
  return (
    <form
      action={async function doStuff(data) {
        "use server";
        const test = data.get("test");
        await doSomethingOnTheServer({ test, foo });
        return { success: true };
      }}
    >
      <input name="test" type="text" />
      <button type="submit">Submit</button>
    </form>
  );
};`).code
  ).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
    var _wrapBoundArgs = thunk => {
      let cache;
      return {
        get value() {
          return cache || (cache = thunk());
        }
      };
    };
    import { doSomethingOnTheServer } from "../server-stuff";
    import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
    // hoisted action: doStuff
    export var _$$INLINE_ACTION = _registerServerReference(async function doStuff(_$$CLOSURE, data) {
      var [foo] = _$$CLOSURE.value;
      const test = data.get("test");
      await doSomethingOnTheServer({
        test,
        foo
      });
      return {
        success: true
      };
    }, "./unknown", "_$$INLINE_ACTION");
    export const Test = ({
      foo
    }) => {
      return /*#__PURE__*/_jsxs("form", {
        action: _$$INLINE_ACTION.bind(null, _wrapBoundArgs(() => [foo])),
        children: [/*#__PURE__*/_jsx("input", {
          name: "test",
          type: "text"
        }), /*#__PURE__*/_jsx("button", {
          type: "submit",
          children: "Submit"
        })]
      });
    };"
  `);
});

it('supports actions using variables that were named after the function was declared', () => {
  expect(
    transformTest(`
import { doSomethingOnTheServer } from "../server-stuff";

export const Test = ({ foo }) => {
  async function doStuff(data) {
    "use server";
    const test = data.get("test");
    await doSomethingOnTheServer({ test, foo: foo2, beep: x });
    return { success: true };
  }
  const foo2 = foo;
  const x = 5;
  return (
    <form action={doStuff}>
      <input name="test" type="text" />
      <button type="submit">Submit</button>
    </form>
  );
};`).code
  ).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
    var _wrapBoundArgs = thunk => {
      let cache;
      return {
        get value() {
          return cache || (cache = thunk());
        }
      };
    };
    import { doSomethingOnTheServer } from "../server-stuff";
    import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
    // hoisted action: doStuff
    export var _$$INLINE_ACTION = _registerServerReference(async function doStuff(_$$CLOSURE, data) {
      var [foo2, x] = _$$CLOSURE.value;
      const test = data.get("test");
      await doSomethingOnTheServer({
        test,
        foo: foo2,
        beep: x
      });
      return {
        success: true
      };
    }, "./unknown", "_$$INLINE_ACTION");
    export const Test = ({
      foo
    }) => {
      var doStuff = _$$INLINE_ACTION.bind(null, _wrapBoundArgs(() => [foo2, x]));
      const foo2 = foo;
      const x = 5;
      return /*#__PURE__*/_jsxs("form", {
        action: doStuff,
        children: [/*#__PURE__*/_jsx("input", {
          name: "test",
          type: "text"
        }), /*#__PURE__*/_jsx("button", {
          type: "submit",
          children: "Submit"
        })]
      });
    };"
  `);
});

it('supports actions as named functions nested in components', () => {
  expect(
    transformTest(`
import { doSomethingOnTheServer } from "../server-stuff";

export const Test = ({ foo }) => {
  async function doStuff(data) {
    "use server";
    const test = data.get("test");
    await doSomethingOnTheServer({ test, foo: foo2 });
    return { success: true };
  }
  const foo2 = foo;

  async function doStuffWrapped(data) {
    "use server";
    return doStuff(data);
  }

  return (
    <form action={doStuffWrapped}>
      <input name="test" type="text" />
      <button type="submit">Submit</button>
    </form>
  );
};`).code
  ).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION","_$$INLINE_ACTION2"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
    var _wrapBoundArgs = thunk => {
      let cache;
      return {
        get value() {
          return cache || (cache = thunk());
        }
      };
    };
    import { doSomethingOnTheServer } from "../server-stuff";
    import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
    // hoisted action: doStuff
    export var _$$INLINE_ACTION = _registerServerReference(async function doStuff(_$$CLOSURE, data) {
      var [foo2] = _$$CLOSURE.value;
      const test = data.get("test");
      await doSomethingOnTheServer({
        test,
        foo: foo2
      });
      return {
        success: true
      };
    }, "./unknown", "_$$INLINE_ACTION");
    // hoisted action: doStuffWrapped
    export var _$$INLINE_ACTION2 = _registerServerReference(async function doStuffWrapped(_$$CLOSURE2, data) {
      var [doStuff] = _$$CLOSURE2.value;
      return doStuff(data);
    }, "./unknown", "_$$INLINE_ACTION2");
    export const Test = ({
      foo
    }) => {
      var doStuffWrapped = _$$INLINE_ACTION2.bind(null, _wrapBoundArgs(() => [doStuff]));
      var doStuff = _$$INLINE_ACTION.bind(null, _wrapBoundArgs(() => [foo2]));
      const foo2 = foo;
      return /*#__PURE__*/_jsxs("form", {
        action: doStuffWrapped,
        children: [/*#__PURE__*/_jsx("input", {
          name: "test",
          type: "text"
        }), /*#__PURE__*/_jsx("button", {
          type: "submit",
          children: "Submit"
        })]
      });
    };"
  `);
});

it('supports actions nested in components', () => {
  expect(
    transformTest(`
/* eslint-disable @typescript-eslint/no-unused-vars */
import { doSomethingOnTheServer } from "../server-stuff";
import "./server-stuff";

export const Test = ({ foo }) => {
  const foo1 = foo;
  const test = 5; // potential conflict
  if (foo) {
    const test = 5; // another potential conflict
    const foo2 = foo1;
    // eslint-disable-next-line no-constant-condition
    if (true) {
      // eslint-disable-next-line no-inner-declarations
      async function doStuff(data) {
        "use server";
        const test = data.get("test");
        if (Math.random() > 0.5) {
          // @ts-expect-error  missing decl for process
          console.log(process.env.WHATEVER);
          await doSomethingOnTheServer({ test, foo: foo2 });
        } else {
          const foo2 = "overrwritten";
          await doSomethingOnTheServer({ test, foo: foo2 });
        }
      }
      return (
        <form action={doStuff}>
          <input name="test" type="text" />
          <button type="submit">Submit</button>
        </form>
      );
    }
  }
  return null;
};`).code
  ).toMatchInlineSnapshot(`
    "/*rsc/actions: {"id":"./unknown","names":["_$$INLINE_ACTION"]}*/
    import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
    var _wrapBoundArgs = thunk => {
      let cache;
      return {
        get value() {
          return cache || (cache = thunk());
        }
      };
    };
    /* eslint-disable @typescript-eslint/no-unused-vars */
    import { doSomethingOnTheServer } from "../server-stuff";
    import "./server-stuff";
    import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
    // hoisted action: doStuff
    export var _$$INLINE_ACTION = _registerServerReference(async function doStuff(_$$CLOSURE, data) {
      var [foo2] = _$$CLOSURE.value;
      const test = data.get("test");
      if (Math.random() > 0.5) {
        // @ts-expect-error  missing decl for process
        console.log(process.env.WHATEVER);
        await doSomethingOnTheServer({
          test,
          foo: foo2
        });
      } else {
        const foo2 = "overrwritten";
        await doSomethingOnTheServer({
          test,
          foo: foo2
        });
      }
    }, "./unknown", "_$$INLINE_ACTION");
    export const Test = ({
      foo
    }) => {
      const foo1 = foo;
      const test = 5; // potential conflict
      if (foo) {
        const test = 5; // another potential conflict
        const foo2 = foo1;
        // eslint-disable-next-line no-constant-condition
        if (true) {
          var doStuff = _$$INLINE_ACTION.bind(null, _wrapBoundArgs(() => [foo2]));
          // eslint-disable-next-line no-inner-declarations

          return /*#__PURE__*/_jsxs("form", {
            action: doStuff,
            children: [/*#__PURE__*/_jsx("input", {
              name: "test",
              type: "text"
            }), /*#__PURE__*/_jsx("button", {
              type: "submit",
              children: "Submit"
            })]
          });
        }
      }
      return null;
    };"
  `);
});

describe('TypeScript', () => {
  it('supports re-exporting entire modules as types: export { type X } from "..."', () => {
    // The types should be removed from the output
    expect(
      transformTest(
        `
"use server";

export type { X } from './bar';
`,
        {
          filename: '/unknown.ts',
        }
      ).code
    ).toMatchInlineSnapshot(`""`);
  });
  it('supports re-exporting entire modules as types with valid exports: export { type X } from "..."', () => {
    expect(
      transformTest(
        `
"use server";
  
export type { X } from './bar';
export { Y } from './bar';
`,
        {
          filename: '/unknown.ts',
        }
      ).code
    ).toMatchInlineSnapshot(`
      "/*rsc/actions: {"id":"./unknown.ts","names":["Y"]}*/
      import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
      import { Y as _Y } from './bar';
      export { _Y as Y };
      if (typeof _Y === "function" && _Y.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(_Y, "./unknown.ts", "Y");"
    `);
  });
  it('supports re-exporting entire modules as types with valid exports: export { type X, Y } from "..."', () => {
    expect(
      transformTest(
        `
"use server";

export { type X, Y } from './bar';
`,
        {
          filename: '/unknown.ts',
        }
      ).code
    ).toMatchInlineSnapshot(`
      "/*rsc/actions: {"id":"./unknown.ts","names":["Y"]}*/
      import { registerServerReference as _registerServerReference } from "react-server-dom-webpack/server";
      import { Y as _Y } from './bar';
      export { _Y as Y };
      if (typeof _Y === "function" && _Y.$$typeof !== Symbol.for("react.server.reference")) _registerServerReference(_Y, "./unknown.ts", "Y");"
    `);
  });
  it('supports namespace type exports: export type * as X from "..."', () => {
    expect(
      transformTest(
        `
"use server";

export type * as X from './bar';
`,
        {
          filename: '/unknown.ts',
        }
      ).code
    ).toMatchInlineSnapshot(`""`);
  });

  it('supports re-exporting individual modules as types: export type { X } from "..."', () => {
    expect(
      transformTest(
        `
"use server";

export { type Foo } from './bar';
`,
        {
          filename: '/unknown.ts',
        }
      ).code
    ).toMatchInlineSnapshot(`"export {};"`);
  });
  it('supports ambient declaration exports', () => {
    expect(
      transformTest(
        `
"use server";

export declare function foo(): void;
export declare class MyClass {}
`,
        {
          filename: '/unknown.ts',
        }
      ).code
    ).toMatchInlineSnapshot(`""`);
  });
});
