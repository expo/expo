import { screen, act, fireEvent } from '@testing-library/react-native';
import { use } from 'react';
import { Text } from 'react-native';

import type { RedirectConfig } from '../exports';
import { router, useLocalSearchParams, usePathname } from '../exports';
import { navigationRef } from '../global-state/navigationRef';
import { RouterConfigContext } from '../global-state/routerConfigContext';
import type { StoreRedirects } from '../global-state/types';
import Stack from '../layouts/Stack';
import { Tabs } from '../layouts/Tabs';
import { renderRouter } from '../testing-library';
import { expectCompleteStateToMatch } from './assertCompleteState';

const mockRedirects = jest.fn(() => [] as RedirectConfig[]);
const mockRewrites = jest.fn((): Pick<RedirectConfig, 'source' | 'destination'>[] => []);
const mockOpenURL = jest.fn((url: string) => undefined);

jest.mock('expo-constants', () => {
  const original = jest.requireActual('expo-constants');
  return {
    ...original,
    expoConfig: {
      extra: {
        router: {
          get redirects() {
            return mockRedirects();
          },
          get rewrites() {
            return mockRewrites();
          },
        },
      },
    },
  };
});

beforeEach(() => {
  mockRedirects.mockReturnValue([]);
  mockRewrites.mockReturnValue([]);
});

jest.mock('expo-linking', () => {
  return {
    ...jest.requireActual('expo-linking'),
    get openURL() {
      return (url: string) => mockOpenURL(url);
    },
  };
});

it('exposes redirects and rewrites through the store context', async () => {
  const redirect = { source: '/foo', destination: '/bar' } as RedirectConfig;
  const externalRedirect = { source: '/away', destination: '//example.com' } as RedirectConfig;
  const rewrite = { source: '/old', destination: '/new' } as RedirectConfig;
  mockRedirects.mockReturnValue([redirect, externalRedirect]);
  mockRewrites.mockReturnValue([rewrite]);

  let contextRedirects: StoreRedirects[] | undefined;

  function Index() {
    contextRedirects = use(RouterConfigContext)!.redirects;
    return null;
  }

  await renderRouter({
    index: Index,
    bar: () => null,
    new: () => null,
  });

  expect(contextRedirects).toEqual([
    [expect.any(RegExp), redirect, false],
    [expect.any(RegExp), externalRedirect, true],
    [expect.any(RegExp), rewrite, false],
  ]);
});

it('uses the rewrite destination pathname and keeps the fragment on a relative push', async () => {
  mockRewrites.mockReturnValue([{ source: '/docs/old', destination: '/docs/new' }]);

  await renderRouter(
    {
      _layout: () => <Stack />,
      'docs/intro': () => <Text>Intro</Text>,
      'docs/new': function New() {
        const pathname = usePathname();
        const { '#': fragment } = useLocalSearchParams();
        return <Text>{`New: ${pathname} #${fragment ?? ''}`}</Text>;
      },
    },
    { initialUrl: '/docs/intro' }
  );

  await act(() => router.push('./old#x'));

  expect(screen.getByText('New: /docs/new #x')).toBeVisible();
});

it('deep link to a redirect', async () => {
  mockRedirects.mockReturnValue([
    {
      source: '/foo',
      destination: '/bar',
    } as RedirectConfig,
  ]);

  await renderRouter(
    {
      index: () => null,
      bar: () => <Text testID="bar" />,
    },
    {
      initialUrl: '/foo',
    }
  );

  expect(screen.getByTestId('bar')).toBeTruthy();

  expectCompleteStateToMatch(navigationRef.getRootState(), {
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        state: {
          index: 0,
          key: expect.any(String),
          routeNames: ['index', 'bar', 'foo'],
          routes: [
            {
              key: expect.any(String),
              name: 'bar',
              path: '/bar',
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
  });
});

it('deep link to a dynamic redirect', async () => {
  mockRedirects.mockReturnValue([
    {
      source: '/foo/[slug]',
      destination: 'deeply/nested/route/[slug]',
    } as RedirectConfig,
  ]);

  await renderRouter(
    {
      index: () => null,
      'deeply/nested/route/[slug]': () => <Text testID="nested" />,
    },
    {
      initialUrl: '/foo/bar',
    }
  );

  expectCompleteStateToMatch(navigationRef.getRootState(), {
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        params: {
          slug: 'bar',
        },
        state: {
          index: 0,
          key: expect.any(String),
          routeNames: ['index', 'deeply/nested/route/[slug]', 'foo/[slug]'],
          routes: [
            {
              key: expect.any(String),
              name: 'deeply/nested/route/[slug]',
              params: {
                slug: 'bar',
              },
              path: '/deeply/nested/route/bar',
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
  });
});

it('keeps extra params as query params', async () => {
  mockRedirects.mockReturnValue([
    {
      source: '/foo/[slug]',
      destination: '/bar',
    } as RedirectConfig,
  ]);

  await renderRouter(
    {
      index: () => null,
      bar: () => <Text testID="bar" />,
    },
    {
      initialUrl: '/foo/hello?extra=param',
    }
  );

  expectCompleteStateToMatch(navigationRef.getRootState(), {
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        state: {
          index: 0,
          key: expect.any(String),
          routeNames: ['index', 'bar', 'foo/[slug]'],
          routes: [
            {
              key: expect.any(String),
              name: 'bar',
              params: {
                extra: 'param',
              },
              path: '/bar?extra=param',
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
  });
});

it('can redirect from single to catch all', async () => {
  mockRedirects.mockReturnValue([
    {
      source: '/foo/[slug]',
      destination: 'bar/[...slug]',
    } as RedirectConfig,
  ]);

  await renderRouter(
    {
      index: () => null,
      'bar/[...slug]': () => <Text testID="bar" />,
    },
    {
      initialUrl: '/foo/bar',
    }
  );

  expectCompleteStateToMatch(navigationRef.getRootState(), {
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        params: {
          slug: ['bar'],
        },
        state: {
          index: 0,
          key: expect.any(String),
          routeNames: ['index', 'foo/[slug]', 'bar/[...slug]'],
          routes: [
            {
              key: expect.any(String),
              name: 'bar/[...slug]',
              params: {
                slug: ['bar'],
              },
              path: '/bar/bar',
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
  });
});

it('can push to a redirect', async () => {
  mockRedirects.mockReturnValue([
    {
      source: '/foo',
      destination: '/bar',
    } as RedirectConfig,
  ]);

  await renderRouter({
    index: () => null,
    bar: () => <Text testID="bar" />,
  });

  expectCompleteStateToMatch(navigationRef.getRootState(), {
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        state: {
          index: 0,
          key: expect.any(String),
          routeNames: ['index', 'bar', 'foo'],
          routes: [
            {
              key: expect.any(String),
              name: 'index',
              path: '/',
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
  });

  await act(() => router.push('/foo'));

  expect(navigationRef.getRootState()).toStrictEqual({
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        state: {
          index: 1,
          key: expect.any(String),
          routeNames: ['index', 'bar', 'foo'],
          routes: [
            {
              key: expect.any(String),
              name: 'index',
              path: '/',
            },
            {
              key: expect.any(String),
              name: 'bar',
              params: {},
              path: undefined,
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
          type: 'stack',
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
    type: 'stack',
  });
});

it('does not render redirects in tabs', async () => {
  mockRedirects.mockReturnValue([
    {
      source: '/foo',
      destination: '/bar',
    } as RedirectConfig,
  ]);

  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="bar" />
      </Tabs>
    ),
    index: () => null,
    bar: () => <Text testID="bar" />,
  });

  expect(() => screen.getByLabelText('foo')).toThrow();
});

it('redirect to external URL', async () => {
  mockRedirects.mockReturnValue([
    {
      source: '/foo',
      destination: '//example.com',
    } as RedirectConfig,
  ]);

  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="bar" />
      </Tabs>
    ),
    index: () => null,
    bar: () => <Text testID="bar" />,
  });

  await act(() => router.push('/foo'));

  expect(mockOpenURL).toHaveBeenCalledWith('https://example.com');
});

it('redirects will override existing routes', async () => {
  mockRedirects.mockReturnValue([
    {
      source: '(tabs)/explore',
      destination: '//example.com',
    } as RedirectConfig,
  ]);

  await renderRouter({
    _layout: () => <Stack />,
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="explore" />
      </Tabs>
    ),
    '(tabs)/explore': () => <Text testID="explore">Explore</Text>,
    index: () => null,
    bar: () => <Text testID="bar" />,
  });

  await act(() => router.push('/explore'));

  expect(mockOpenURL).toHaveBeenCalledWith('https://example.com');
});

it('tabs can still work for redirects', async () => {
  mockRedirects.mockReturnValue([
    {
      source: './(tabs)/explore',
      destination: '/page',
    } as RedirectConfig,
  ]);

  await renderRouter(
    {
      _layout: () => <Stack />,
      '(tabs)/_layout': () => (
        <Tabs>
          <Tabs.Screen name="index" />
          <Tabs.Screen name="explore" />
        </Tabs>
      ),
      '(tabs)/index': () => <Text testID="index">Index</Text>,
      '(tabs)/explore': () => <Text testID="explore">Explore</Text>,
      '/page': () => <Text testID="page">Page</Text>,
    },
    {}
  );

  expect(mockOpenURL.mock.calls).toEqual([]);

  await fireEvent.press(screen.getByLabelText('explore, tab, 2 of 2'));

  expect(screen).toHavePathname('/page');
  expect(mockOpenURL.mock.calls).toEqual([]);
});

it('tabs can still work for external redirects', async () => {
  mockRedirects.mockReturnValue([
    {
      source: './(tabs)/explore.tsx',
      destination: '//example.com',
    } as RedirectConfig,
  ]);

  await renderRouter(
    {
      _layout: () => <Stack />,
      '(tabs)/_layout': () => (
        <Tabs>
          <Tabs.Screen name="index" />
          <Tabs.Screen name="explore" />
        </Tabs>
      ),
      '(tabs)/index': () => <Text testID="index">Index</Text>,
      '(tabs)/explore': () => <Text testID="explore">Explore</Text>,
    },
    {}
  );

  expect(mockOpenURL.mock.calls).toEqual([]);

  await fireEvent.press(screen.getByLabelText('explore, tab, 2 of 2'));

  expect(mockOpenURL.mock.calls).toEqual([['https://example.com']]);
});

it('not existing nested route redirects correctly', async () => {
  mockRedirects.mockReturnValue([
    {
      source: '/test/1234',
      destination: '/explore',
    } as RedirectConfig,
  ]);

  await renderRouter(
    {
      _layout: () => <Stack />,
      '[id]': () => <Text testID="id">ID</Text>,
      index: () => <Text testID="index">Index</Text>,
      explore: () => <Text testID="explore">Explore</Text>,
    },
    {}
  );

  await act(() => router.push('/test/1234'));

  expect(navigationRef.getRootState()).toStrictEqual({
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        state: {
          index: 1,
          key: expect.any(String),
          routeNames: ['index', 'explore', 'test/1234', '[id]'],
          routes: [
            {
              key: expect.any(String),
              name: 'index',
              path: '/',
            },
            {
              key: expect.any(String),
              name: 'explore',
              params: {},
              path: undefined,
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
          type: 'stack',
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
    type: 'stack',
  });
});

it('guard fallback skips a redirect route and renders the first unguarded screen', async () => {
  // The app config has no `destinationContextKey`. Route generation adds it.
  mockRedirects.mockReturnValue([{ source: '/old', destination: '/secret' } as RedirectConfig]);

  await renderRouter(
    {
      _layout: () => (
        <Stack>
          <Stack.Protected guard={false}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
          <Stack.Protected guard>
            <Stack.Screen name="login" />
          </Stack.Protected>
        </Stack>
      ),
      '(auth)/_layout': () => <Stack />,
      '(auth)/index': () => <Text testID="index" />,
      '(auth)/secret': () => <Text testID="secret" />,
      login: () => <Text testID="login" />,
    },
    { initialUrl: '/' }
  );

  expect(screen.getByTestId('login')).toBeVisible();
});

it('does not redirect a child path of the redirect source', async () => {
  mockRedirects.mockReturnValue([{ source: '/old', destination: '/new' } as RedirectConfig]);

  await renderRouter(
    {
      index: () => null,
      new: () => <Text testID="new" />,
      'old/[id]': () => <Text testID="old-detail" />,
    },
    { initialUrl: '/old/123' }
  );

  expect(screen.getByTestId('old-detail')).toBeVisible();
});

it('redirects to a destination nested under the redirect source', async () => {
  mockRedirects.mockReturnValue([
    { source: '/invoices', destination: '/invoices/list' } as RedirectConfig,
  ]);

  await renderRouter(
    {
      index: () => null,
      'invoices/list': () => <Text testID="invoices-list" />,
    },
    { initialUrl: '/invoices' }
  );

  expect(screen.getByTestId('invoices-list')).toBeVisible();
});

it('redirects a catch-all source', async () => {
  mockRedirects.mockReturnValue([
    { source: '/docs/[...path]', destination: '/guides/[...path]' } as RedirectConfig,
  ]);

  await renderRouter(
    {
      index: () => null,
      'guides/[...path]': () => <Text testID="guides" />,
    },
    { initialUrl: '/docs/a/b' }
  );

  expect(screen.getByTestId('guides')).toBeVisible();
  expect(screen).toHavePathname('/guides/a/b');
});
