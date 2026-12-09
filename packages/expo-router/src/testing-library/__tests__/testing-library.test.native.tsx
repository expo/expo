import { expect as importedExpect } from '@jest/globals';
import { ok, rejects, throws } from 'node:assert/strict';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { type PropsWithChildren, useState } from 'react';
import { Button, Text } from 'react-native';

import {
  act,
  fireEvent,
  getMockConfig,
  getMockContext,
  renderRouter,
  screen,
  testRouter,
} from '..';
import { getStateFromPath } from '../../fork/getStateFromPath';
import { useLocalSearchParams } from '../../hooks/useLocalSearchParams';
import { useRouter } from '../../hooks/useRouter';
import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { Redirect } from '../../link/Redirect';

afterEach(() => {
  jest.useRealTimers();
});

it('reports how to install the missing React Native Testing Library dependency', () => {
  const missingDependency = Object.assign(
    new Error("Cannot find module '@testing-library/react-native'"),
    {
      code: 'MODULE_NOT_FOUND',
    }
  );
  jest.doMock('@testing-library/react-native', () => {
    throw missingDependency;
  });

  try {
    throws(
      () => jest.isolateModules(() => require('..')),
      (error: unknown) => {
        ok(error instanceof Error);
        expect(error.message).toBe(
          `[expo-router/testing-library] "@testing-library/react-native" failed to import. You need to install it to use expo-router's testing library.`
        );
        expect(error.cause).toBe(missingDependency);
        return true;
      }
    );
  } finally {
    jest.dontMock('@testing-library/react-native');
  }
});

it('renders inline components and modules at the default URL with the supplied wrapper', async () => {
  const result = await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      details: { default: () => <Text>Details</Text> },
    },
    {
      wrapper: function Wrapper({ children }: PropsWithChildren) {
        return (
          <>
            <Text>Wrapper content</Text>
            {children}
          </>
        );
      },
    }
  );

  expect(result.getByText('Home')).toBeVisible();
  expect(result.getPathname()).toBe('/');
  expect(screen.getByText('Wrapper content')).toBeVisible();
  await act(() => router.push('/details'));
  expect(result.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(result.getByText('Home')).toBeVisible();
});

it('renders routes from extensionless filenames', async () => {
  const result = await renderRouter(['index', 'directory/a', '(group)/b'], {
    initialUrl: '/directory/a',
  });

  expect(result.getPathname()).toBe('/directory/a');
  expect(result.getSegments()).toEqual(['directory', 'a']);
  await act(() => router.navigate('/b'));
  expect(result.getPathname()).toBe('/b');
  expect(result.getSegments()).toEqual(['(group)', 'b']);
});

it('renders routes from a directory relative to the Jest working directory', async () => {
  await renderRouter('./src/testing-library/__tests__/fixtures/app', {
    initialUrl: '/nested/details',
  });

  expect(screen.getByText('Fixture details')).toBeVisible();
  await act(() => router.navigate('/'));
  expect(screen.getByText('Fixture home')).toBeVisible();
});

it('renders routes from app in the working directory when called without arguments', async () => {
  const cwd = jest.spyOn(process, 'cwd').mockReturnValue(join(__dirname, 'fixtures'));

  try {
    await renderRouter();
    expect(screen.getByText('Fixture home')).toBeVisible();
  } finally {
    cwd.mockRestore();
  }
});

it('overrides fixture routes and adds new routes while keeping the other fixture routes', async () => {
  await renderRouter(
    {
      appDir: './src/testing-library/__tests__/fixtures/app',
      overrides: {
        'nested/details': () => <Text>Overridden details</Text>,
        extra: () => <Text>Extra route</Text>,
      },
    },
    { initialUrl: '/nested/details' }
  );

  expect(screen.getByText('Overridden details')).toBeVisible();
  await act(() => router.navigate('/'));
  expect(screen.getByText('Fixture home')).toBeVisible();
  await act(() => router.navigate('/extra'));
  expect(screen.getByText('Extra route')).toBeVisible();
});

it.skip('renders an inline route named appDir', async () => {
  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      appDir: () => <Text>App directory route</Text>,
    },
    { initialUrl: '/appDir' }
  );

  expect(screen.getByText('App directory route')).toBeVisible();
  await act(() => router.navigate('/'));
  expect(screen.getByText('Home')).toBeVisible();
});

it('reads the active pathname without search params or a fragment', async () => {
  const result = await renderRouter(
    {
      _layout: () => <Stack />,
      'users/[id]': () => <Text>User</Text>,
      settings: () => <Text>Settings</Text>,
    },
    { initialUrl: '/users/42?tab=overview#bio' }
  );

  expect(result.getPathname()).toBe('/users/42');
  await act(() => router.push('/settings?mode=edit'));
  expect(result.getPathname()).toBe('/settings');
  await act(() => router.back());
  expect(result.getPathname()).toBe('/users/42');
});

it('reads the active pathname with updated query params and the original fragment', async () => {
  const result = await renderRouter(
    {
      index: () => <Text>Home</Text>,
      'guide/[page]': function Page() {
        const { page } = useLocalSearchParams();
        return <Text>Page {page}</Text>;
      },
    },
    { initialUrl: 'https://example.test/guide/intro?mode=read#install' }
  );

  expect(result.getByText('Page intro')).toBeVisible();
  expect(result.getPathnameWithParams()).toBe('/guide/intro?mode=read#install');
  await act(() => router.setParams({ mode: 'edit' }));
  expect(result.getPathnameWithParams()).toBe('/guide/intro?mode=edit#install');
});

it('reads current file segments including the group and dynamic placeholder', async () => {
  const result = await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      '(account)/users/[id]': () => <Text>User</Text>,
    },
    { initialUrl: '/users/42?tab=activity' }
  );

  expect(result.getSegments()).toEqual(['(account)', 'users', '[id]']);
  await act(() => router.push('/'));
  expect(result.getSegments()).toEqual([]);
  await act(() => router.back());
  expect(result.getSegments()).toEqual(['(account)', 'users', '[id]']);
});

it('reads current catch-all captures and repeated query values', async () => {
  const result = await renderRouter(
    {
      _layout: () => <Stack />,
      'docs/[...parts]': () => <Text>Document</Text>,
    },
    { initialUrl: '/docs/start/install?tag=one&tag=two' }
  );

  expect(result.getSearchParams()).toEqual({
    parts: ['start', 'install'],
    tag: ['one', 'two'],
  });
  await act(() => router.push('/docs/start?tag=three'));
  expect(result.getSearchParams()).toEqual({ parts: ['start'], tag: 'three' });
  await act(() => router.back());
  expect(result.getSearchParams()).toEqual({
    parts: ['start', 'install'],
    tag: ['one', 'two'],
  });
});

it('reads the current root navigation state and its child stack history', async () => {
  const result = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  expect(result.getRouterState()?.routes[0]?.name).toBe('__root');
  expect(result.getRouterState()?.routes[0]?.state?.index).toBe(0);
  expect(result.getRouterState()?.routes[0]?.state?.routes.map(({ name }) => name)).toEqual([
    'index',
  ]);

  await act(() => router.push('/details'));
  expect(result.getRouterState()?.routes[0]?.state?.index).toBe(1);
  expect(result.getRouterState()?.routes[0]?.state?.routes.map(({ name }) => name)).toEqual([
    'index',
    'details',
  ]);

  await act(() => router.back());
  expect(result.getRouterState()?.routes[0]?.state?.index).toBe(0);
  expect(result.getRouterState()?.routes[0]?.state?.routes.map(({ name }) => name)).toEqual([
    'index',
  ]);
});

it('matches the pathname exactly and reports mismatches and negated matches', async () => {
  await renderRouter(['[slug]'], { initialUrl: '/home?test=true' });

  expect(screen).toHavePathname('/home');
  importedExpect(screen).toHavePathname('/home');
  importedExpect(screen).not.toHavePathname('/xyz');
  await importedExpect(Promise.resolve(screen)).resolves.toHavePathname('/home');
  throws(
    () => expect(screen).toHavePathname('/xyz'),
    (error: unknown) => {
      ok(error instanceof Error);
      expect(stripVTControlCharacters(error.message)).toBe(
        'expect(received).toHavePathname(expected)\n\nExpected: "/xyz"\nReceived: "/home"'
      );
      return true;
    }
  );
  throws(
    () => expect(screen).not.toHavePathname('/home'),
    (error: unknown) => {
      ok(error instanceof Error);
      expect(stripVTControlCharacters(error.message)).toBe(
        'expect(received).not.toHavePathname(expected)\n\nExpected: not "/home"\nReceived: "/home"'
      );
      return true;
    }
  );
});

it('matches the pathname with params exactly and reports mismatches and negated matches', async () => {
  await renderRouter(['[slug]'], { initialUrl: '/home?test=true' });

  importedExpect(screen).toHavePathnameWithParams('/home?test=true');
  importedExpect(screen).not.toHavePathnameWithParams('/home?test=false');
  throws(
    () => expect(screen).toHavePathnameWithParams('/home?test=false'),
    (error: unknown) => {
      ok(error instanceof Error);
      expect(stripVTControlCharacters(error.message)).toBe(
        'expect(received).toHavePathnameWithParams(expected)\n\nExpected: "/home?test=false"\nReceived: "/home?test=true"'
      );
      return true;
    }
  );
  throws(
    () => expect(screen).not.toHavePathnameWithParams('/home?test=true'),
    (error: unknown) => {
      ok(error instanceof Error);
      expect(stripVTControlCharacters(error.message)).toBe(
        'expect(received).not.toHavePathnameWithParams(expected)\n\nExpected: not "/home?test=true"\nReceived: "/home?test=true"'
      );
      return true;
    }
  );
});

it('matches segments in order and reports mismatches and negated matches', async () => {
  await renderRouter(['directory/[slug]'], { initialUrl: '/directory/home' });

  importedExpect(screen).toHaveSegments(['directory', '[slug]']);
  importedExpect(screen).not.toHaveSegments(['[slug]', 'directory']);
  throws(
    () => expect(screen).toHaveSegments(['[slug]', 'directory']),
    (error: unknown) => {
      ok(error instanceof Error);
      expect(stripVTControlCharacters(error.message))
        .toBe(`expect(received).toHaveSegments(expected)

- Expected  - 1
+ Received  + 1

  Array [
-   "[slug]",
    "directory",
+   "[slug]",
  ]`);
      return true;
    }
  );
  throws(
    () => expect(screen).not.toHaveSegments(['directory', '[slug]']),
    (error: unknown) => {
      ok(error instanceof Error);
      expect(stripVTControlCharacters(error.message)).toBe(
        'expect(received).not.toHaveSegments(expected)\n\nExpected: not ["directory", "[slug]"]\nReceived: ["directory", "[slug]"]'
      );
      return true;
    }
  );
});

it('matches all search params including array order and reports mismatches and negated matches', async () => {
  await renderRouter(['[slug]/[...catchAll]'], {
    initialUrl: '/home/long/name?test=true',
  });

  const params = { slug: 'home', test: 'true', catchAll: ['long', 'name'] };
  const reversedParams = {
    slug: 'home',
    test: 'true',
    catchAll: ['name', 'long'],
  };

  importedExpect(screen).toHaveSearchParams(params);
  importedExpect(screen).not.toHaveSearchParams(reversedParams);
  importedExpect(screen).not.toHaveSearchParams({ slug: 'home', catchAll: ['long', 'name'] });
  throws(
    () => expect(screen).toHaveSearchParams(reversedParams),
    (error: unknown) => {
      ok(error instanceof Error);
      expect(stripVTControlCharacters(error.message))
        .toBe(`expect(received).toHaveSearchParams(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "catchAll": Array [
-     "name",
      "long",
+     "name",
    ],
    "slug": "home",
    "test": "true",
  }`);
      return true;
    }
  );
  throws(
    () => expect(screen).not.toHaveSearchParams(params),
    (error: unknown) => {
      ok(error instanceof Error);
      expect(stripVTControlCharacters(error.message)).toBe(
        'expect(received).not.toHaveSearchParams(expected)\n\nExpected: not {"catchAll": ["long", "name"], "slug": "home", "test": "true"}\nReceived: {"catchAll": ["long", "name"], "slug": "home", "test": "true"}'
      );
      return true;
    }
  );
});

it('matches the whole router state and reports partial and negated matches', async () => {
  await renderRouter(['[slug]'], {
    initialUrl: '/home?test=true',
  });

  importedExpect(screen).toHaveRouterState(
    importedExpect.objectContaining({
      routes: [
        importedExpect.objectContaining({
          name: '__root',
          state: importedExpect.objectContaining({
            index: 0,
            routes: [
              importedExpect.objectContaining({
                name: '[slug]',
                params: { slug: 'home', test: 'true' },
              }),
            ],
          }),
        }),
      ],
    })
  );
  const state = {
    index: 0,
    key: expect.any(String),
    routeKeySeq: 1,
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        params: { slug: 'home' },
        state: {
          index: 0,
          key: expect.any(String),
          routeKeySeq: 1,
          routeNames: ['[slug]'],
          routes: [
            {
              key: expect.any(String),
              name: '[slug]',
              params: { slug: 'home', test: 'true' },
              path: '/home?test=true',
            },
          ],
          stale: false,
        },
      },
    ],
    stale: false,
  };
  importedExpect(screen).toHaveRouterState(state);
  importedExpect(screen).not.toHaveRouterState(undefined);

  throws(
    () => expect(screen).toHaveRouterState({ routes: [{ name: '__root' }] }),
    (error: unknown) => {
      ok(error instanceof Error);
      expect(stripVTControlCharacters(error.message).replace(/"key":\s*"[^"]+"/g, '"key": "<key>"'))
        .toMatchInlineSnapshot(`
       "expect(received).toHaveRouterState(expected)

       - Expected  -  0
       + Received  + 33

         Object {
       +   "index": 0,
       +   "key": "<key>",
       +   "routeKeySeq": 1,
       +   "routeNames": Array [
       +     "__root",
       +     "+not-found",
       +     "_sitemap",
       +   ],
           "routes": Array [
             Object {
       +       "key": "<key>",
               "name": "__root",
       +       "params": Object {
       +         "slug": "home",
               },
       +       "state": Object {
       +         "index": 0,
       +         "key": "<key>",
       +         "routeKeySeq": 1,
       +         "routeNames": Array [
       +           "[slug]",
                 ],
       +         "routes": Array [
       +           Object {
       +             "key": "<key>",
       +             "name": "[slug]",
       +             "params": Object {
       +               "slug": "home",
       +               "test": "true",
       +             },
       +             "path": "/home?test=true",
       +           },
       +         ],
       +         "stale": false,
       +       },
       +     },
       +   ],
       +   "stale": false,
         }"
      `);
      return true;
    }
  );
  throws(
    () => expect(screen).not.toHaveRouterState(state),
    (error: unknown) => {
      ok(error instanceof Error);
      expect(stripVTControlCharacters(error.message).replace(/"key":\s*"[^"]+"/g, '"key": "<key>"'))
        .toMatchInlineSnapshot(`
       "expect(received).not.toHaveRouterState(expected)

       Expected: not {"index": 0, "key": Any<String>, "routeKeySeq": 1, "routeNames": ["__root", "+not-found", "_sitemap"], "routes": [{"key": Any<String>, "name": "__root", "params": {"slug": "home"}, "state": {"index": 0, "key": Any<String>, "routeKeySeq": 1, "routeNames": ["[slug]"], "routes": [{"key": Any<String>, "name": "[slug]", "params": {"slug": "home", "test": "true"}, "path": "/home?test=true"}], "stale": false}}], "stale": false}
       Received: {"index": 0, "key": "<key>", "routeKeySeq": 1, "routeNames": ["__root", "+not-found", "_sitemap"], "routes": [{"key": "<key>", "name": "__root", "params": {"slug": "home"}, "state": {"index": 0, "key": "<key>", "routeKeySeq": 1, "routeNames": ["[slug]"], "routes": [{"key": "<key>", "name": "[slug]", "params": {"slug": "home", "test": "true"}, "path": "/home?test=true"}], "stale": false}}], "stale": false}"
      `);
      return true;
    }
  );
});

it('navigates to a route and preserves the focused visit on repeat', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    profile: function Profile() {
      const { tab } = useLocalSearchParams();
      return <Text>Profile tab {tab}</Text>;
    },
  });

  await testRouter.navigate('/profile?tab=activity');
  expect(screen.getByText('Profile tab activity')).toBeVisible();
  await testRouter.navigate('/profile?tab=activity');
  expect(screen.getByText('Profile tab activity')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('pushes separate visits to the same route', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    card: function Card() {
      const [marker, setMarker] = useState('Mark card');
      return (
        <Button
          title={marker}
          accessibilityLabel={marker}
          onPress={() => setMarker('Marked card')}
        />
      );
    },
  });

  await testRouter.push('/card?tab=overview');
  await act(() => fireEvent.press(screen.getByRole('button', { name: 'Mark card' })));
  expect(screen.getByRole('button', { name: 'Marked card' })).toBeVisible();

  await testRouter.push('/card');
  expect(screen.getByRole('button', { name: 'Mark card' })).toBeVisible();
  expect(
    screen.getByRole('button', {
      name: 'Marked card',
      includeHiddenElements: true,
    })
  ).not.toBeVisible();
  await act(() => router.back());
  expect(screen.getByRole('button', { name: 'Marked card' })).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('replaces the current visit so Back returns to the previous route', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    profile: () => <Text>Profile</Text>,
    settings: function Settings() {
      const { mode } = useLocalSearchParams();
      return <Text>Settings mode {mode}</Text>;
    },
  });

  await act(() => router.push('/profile'));
  await testRouter.replace('/settings?mode=edit');

  expect(screen.getByText('Settings mode edit')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('reports when navigate settles on a different URL after a redirect', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    alias: () => <Redirect href="/destination" />,
    destination: () => <Text>Destination</Text>,
  });

  await rejects(testRouter.navigate('/alias'), (error: unknown) => {
    ok(error instanceof Error);
    expect(stripVTControlCharacters(error.message)).toBe(
      'expect(received).toHavePathnameWithParams(expected)\n\nExpected: "/alias"\nReceived: "/destination"'
    );
    return true;
  });
  expect(screen.getByText('Destination')).toBeVisible();
});

it('reports when push settles on a different URL after a redirect', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    alias: () => <Redirect href="/destination" />,
    destination: () => <Text>Destination</Text>,
  });

  await rejects(testRouter.push('/alias'), (error: unknown) => {
    ok(error instanceof Error);
    expect(stripVTControlCharacters(error.message)).toBe(
      'expect(received).toHavePathnameWithParams(expected)\n\nExpected: "/alias"\nReceived: "/destination"'
    );
    return true;
  });
  expect(screen.getByText('Destination')).toBeVisible();
});

it('reports when replace settles on a different URL after a redirect', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    alias: () => <Redirect href="/destination" />,
    destination: () => <Text>Destination</Text>,
  });

  await rejects(testRouter.replace('/alias'), (error: unknown) => {
    ok(error instanceof Error);
    expect(stripVTControlCharacters(error.message)).toBe(
      'expect(received).toHavePathnameWithParams(expected)\n\nExpected: "/alias"\nReceived: "/destination"'
    );
    return true;
  });
  expect(screen.getByText('Destination')).toBeVisible();
});

it('checks the optional expected URL after Back changes the route', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    list: () => <Text>List</Text>,
    details: () => <Text>Details</Text>,
    confirm: () => <Text>Confirm</Text>,
  });

  await act(() => router.push('/list?tab=overview'));
  await act(() => router.push('/details?mode=read'));
  await act(() => router.push('/confirm'));

  await testRouter.back('/details?mode=read');
  expect(screen.getByText('Details')).toBeVisible();
  await rejects(testRouter.back('/list?tab=wrong'), (error: unknown) => {
    ok(error instanceof Error);
    expect(stripVTControlCharacters(error.message)).toBe(
      'expect(received).toHavePathnameWithParams(expected)\n\nExpected: "/list?tab=wrong"\nReceived: "/list?tab=overview"'
    );
    return true;
  });
  expect(screen.getByText('List')).toBeVisible();
  await testRouter.back();
  expect(screen.getByText('Home')).toBeVisible();
});

it('rejects Back at the bottom of the stack', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  await rejects(testRouter.back(), (error: unknown) => {
    ok(error instanceof Error);
    expect(stripVTControlCharacters(error.message)).toBe(
      'expect(received).toBe(expected) // Object.is equality\n\nExpected: true\nReceived: false'
    );
    return true;
  });
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  await testRouter.back();
  expect(screen.getByText('Home')).toBeVisible();
});

it('reports Back availability synchronously as stack history changes', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const router = useRouter();
      return (
        <Button
          title="Open details"
          accessibilityLabel="Open details"
          onPress={() => router.push('/details')}
        />
      );
    },
    details: () => <Text>Details</Text>,
  });

  expect(testRouter.canGoBack()).toBe(false);
  await act(() => fireEvent.press(screen.getByRole('button', { name: 'Open details' })));
  expect(screen.getByText('Details')).toBeVisible();
  expect(testRouter.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(testRouter.canGoBack()).toBe(false);
});

it('updates query params without an expected URL and preserves Back history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    profile: function Profile() {
      const { tab } = useLocalSearchParams();
      return <Text>Tab {tab}</Text>;
    },
  });

  await act(() => router.push('/profile?tab=overview'));
  expect(screen.getByText('Tab overview')).toBeVisible();
  await testRouter.setParams({ tab: 'activity' });
  expect(screen.getByText('Tab activity')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it.skip('accepts a matching expected URL after updating query params', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    profile: function Profile() {
      const { tab } = useLocalSearchParams();
      return <Text>Tab {tab}</Text>;
    },
  });

  await act(() => router.push('/profile?tab=overview'));
  await testRouter.setParams({ tab: 'activity' }, '/profile?tab=activity');
  expect(screen.getByText('Tab activity')).toBeVisible();
});

it.skip('reports a mismatched expected URL after updating query params', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    profile: function Profile() {
      const { tab } = useLocalSearchParams();
      return <Text>Tab {tab}</Text>;
    },
  });

  await act(() => router.push('/profile?tab=overview'));
  await rejects(
    testRouter.setParams({ tab: 'saved' }, '/profile?tab=activity'),
    (error: unknown) => {
      ok(error instanceof Error);
      expect(stripVTControlCharacters(error.message)).toBe(
        'expect(received).toHavePathnameWithParams(expected)\n\nExpected: "/profile?tab=activity"\nReceived: "/profile?tab=saved"'
      );
      return true;
    }
  );
  expect(screen.getByText('Tab saved')).toBeVisible();
});

it('dismisses all visits above the bottom of the stack', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    list: () => <Text>List</Text>,
    details: () => <Text>Details</Text>,
  });

  await act(() => router.push('/list'));
  await act(() => router.push('/details'));
  await testRouter.dismissAll();

  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
  await act(() => router.push('/details'));
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('dismisses the child stack while preserving the parent stack history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'flow/_layout': () => <Stack />,
    'flow/index': () => <Text>Flow list</Text>,
    'flow/first': () => <Text>First detail</Text>,
    'flow/second': () => <Text>Second detail</Text>,
  });

  await act(() => router.push('/flow'));
  await act(() => router.push('/flow/first'));
  await act(() => router.push('/flow/second'));
  expect(screen.getByText('Second detail')).toBeVisible();

  await testRouter.dismissAll();

  expect(screen.getByText('Flow list')).toBeVisible();
  expect(screen.queryByText('First detail', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Second detail', { includeHiddenElements: true })).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('resolves mock context keys to their default and named exports', () => {
  const Home = () => <Text>Home</Text>;
  const Details = () => <Text>Details</Text>;
  const context = getMockContext({
    index: Home,
    'nested/details': { default: Details, title: 'Details route' },
  });

  expect(context.keys()).toEqual(['./index.js', './nested/details.js']);
  expect(context('./index.js')).toEqual({ default: Home });
  expect(context('./nested/details.js')).toEqual({
    default: Details,
    title: 'Details route',
  });

  const arrayContext = getMockContext(['empty']);
  const { default: Empty } = arrayContext('./empty.js');
  expect(Empty()).toBeNull();
});

it('returns a compact linking config by default', () => {
  const config = getMockConfig(['items/_layout', 'items/index', 'items/[id]']);

  expect(config).toEqual({
    screens: {
      __root: {
        path: '',
        screens: {
          items: {
            path: 'items',
            screens: { index: '', '[id]': ':id' },
          },
        },
      },
      _sitemap: '_sitemap',
      '+not-found': '*not-found',
    },
  });
  expect(getStateFromPath('/items/42', config)).toMatchObject({
    routes: [
      {
        name: '__root',
        state: {
          routes: [
            {
              name: 'items',
              state: {
                routes: [{ name: '[id]', params: { id: '42' }, path: '/items/42' }],
              },
            },
          ],
        },
      },
    ],
  });
});

it('returns expanded linking screen records when metaOnly is false', () => {
  const config = getMockConfig(['index', 'guide/[...parts]'], false);

  expect(config).toMatchObject({
    screens: {
      __root: {
        path: '',
        screens: {
          index: { path: '', screens: {} },
          'guide/[...parts]': { path: 'guide/*parts', screens: {} },
        },
      },
      _sitemap: { path: '_sitemap' },
      '+not-found': { path: '*not-found' },
    },
  });
  expect(getStateFromPath('/guide/start/install', config)).toMatchObject({
    routes: [
      {
        name: '__root',
        state: {
          routes: [
            {
              name: 'guide/[...parts]',
              params: { parts: ['start', 'install'] },
              path: '/guide/start/install',
            },
          ],
        },
      },
    ],
  });
});

it('preserves the mocked clock inside and outside the rendered route', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2025-06-17T12:00:00.000Z'));

  await renderRouter({
    index: () => (
      <>
        <Text>{new Date().toISOString()}</Text>
        <Text>{Date.now()}</Text>
      </>
    ),
  });

  expect(screen.getByText('2025-06-17T12:00:00.000Z')).toBeVisible();
  expect(screen.getByText('1750161600000')).toBeVisible();
  expect(new Date().toISOString()).toBe('2025-06-17T12:00:00.000Z');
  expect(Date.now()).toBe(1750161600000);
});
