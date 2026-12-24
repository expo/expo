import { getNavigationHrefFromState } from '../../global-state/getRouteInfoFromState';
import { getMockConfig } from '../../testing-library';
import { findFocusedRoute } from '../findFocusedRoute';
import { getPathFromState } from '../getPathFromState';
import { getStateFromPath } from '../getStateFromPath';
import { getUrlWithReactNavigationConcessions, stripBaseUrl } from '../getStateFromPath-forks';
import * as validatePathConfigModule from '../validatePathConfig';

beforeEach(() => {
  delete process.env.EXPO_BASE_URL;
});

afterAll(() => {
  delete process.env.EXPO_BASE_URL;
});

test('allows Expo Router route metadata', () => {
  expect(() =>
    getStateFromPath<object>('', {
      screens: {
        Foo: {
          path: 'foo',
          _route: {},
        },
      },
    } as any)
  ).not.toThrow();
});

test('preserves escaped slashes inside catch-all segments', () => {
  const path = '/docs/a%2Fb/%2F/c%252Fd';
  const config = { screens: { Docs: { path: 'docs/*slug?' } } };

  expect(getStateFromPath(path, config)).toEqual({
    routes: [{ name: 'Docs', path, params: { slug: ['a/b', '/', 'c%2Fd'] } }],
  });
});

test('preserves a slash-only segment in an optional catch-all', () => {
  const config = { screens: { Docs: { path: 'docs/*slug?' } } };

  expect(getStateFromPath('/docs/%2F', config)).toEqual({
    routes: [{ name: 'Docs', path: '/docs/%2F', params: { slug: ['/'] } }],
  });
});

test('round-trips escaped catch-all segments', () => {
  const path = '/docs/a%2Fb/%2F/%F0%9F%98%80/%252F';
  const config = { screens: { Docs: { path: 'docs/*slug?' } } };
  const state = getStateFromPath(path, config)!;

  expect(state.routes[0]?.params).toEqual({ slug: ['a/b', '/', '😀', '%2F'] });
  const serializedPath = getPathFromState(state, config);
  expect(serializedPath).toBe(path);
  expect(getStateFromPath(serializedPath, config)).toEqual({
    routes: [
      {
        name: 'Docs',
        path: '/docs/a%2Fb/%2F/%F0%9F%98%80/%252F',
        params: { slug: ['a/b', '/', '😀', '%2F'] },
      },
    ],
  });
});

test('round-trips escaped catch-all segments through a navigation href', () => {
  const config = getMockConfig(['docs/[...slug]']);
  const state = getStateFromPath('/docs/a%2Fb/c%252Fd', config)!;
  const href = getNavigationHrefFromState(state);

  expect(href).toBe('/docs/a%2Fb/c%252Fd');
  expect(findFocusedRoute(getStateFromPath(href, config)!)?.params).toEqual({
    slug: ['a/b', 'c%2Fd'],
  });
});

test('serializes a lone surrogate in a catch-all array as a replacement character', () => {
  const config = { screens: { Docs: { path: 'docs/*slug' } } };

  expect(
    getPathFromState({ routes: [{ name: 'Docs', params: { slug: ['\ud83d'] } }] }, config)
  ).toBe('/docs/%EF%BF%BD');
});

test('keeps ancestor and child values separate when they reuse a dynamic param name', () => {
  const state = getStateFromPath('/alpha/details/beta', {
    screens: {
      Root: {
        path: '',
        screens: {
          '[team]': {
            path: ':team',
            screens: {
              details: {
                path: 'details',
                screens: {
                  '[team]': ':team',
                },
              },
            },
          },
        },
      },
    },
  });

  expect(state).toMatchObject({
    routes: [
      {
        name: 'Root',
        state: {
          routes: [
            {
              name: '[team]',
              params: { team: 'alpha' },
              state: {
                routes: [
                  {
                    name: 'details',
                    state: { routes: [{ name: '[team]', params: { team: 'beta' } }] },
                  },
                ],
              },
            },
          ],
        },
      },
    ],
  });
});

describe(stripBaseUrl, () => {
  it.each([
    { path: '/', baseUrl: '', result: '/' },
    { path: '/one/two', baseUrl: '/one', result: '/two' },
    { path: '/one/two', baseUrl: '/one/two', result: '' },
    { path: '/one/two/', baseUrl: '/one/two', result: '/' },
    { path: '///one/', baseUrl: '/one', result: '/' },
    { path: 'one/', baseUrl: '/one', result: 'one/' },
    { path: '/a/b', baseUrl: '/one', result: '/a/b' },
    { path: '/menu', baseUrl: '/m', result: '/menu' },
    { path: '/one/twothree', baseUrl: '/one/two', result: '/one/twothree' },
    { path: '/m?foo=bar', baseUrl: '/m', result: '?foo=bar' },
    { path: '/m#hash', baseUrl: '/m', result: '#hash' },
    { path: '/menu', baseUrl: '/m/', result: '/menu' },
    { path: '/m/menu', baseUrl: '/m/', result: '/menu' },
    { path: '/m/', baseUrl: '/m/', result: '/' },
    { path: '/m', baseUrl: '/m/', result: '' },
    { path: '/one/two/three', baseUrl: '/one/two//', result: '/three' },
    { path: '/menu', baseUrl: '/', result: '/menu' },
  ])('returns "$result" for path "$path" with baseUrl "$baseUrl"', ({ path, baseUrl, result }) => {
    expect(stripBaseUrl(path, baseUrl)).toBe(result);
  });
});

describe('baseUrl', () => {
  beforeEach(() => {
    delete process.env.EXPO_BASE_URL;
  });

  it('accounts for baseUrl', () => {
    process.env.EXPO_BASE_URL = '/expo/prefix';

    const path = '/expo/prefix/bar';
    const config = getMockConfig(['_layout.tsx', 'bar.tsx', 'index.tsx']);

    expect(getStateFromPath<object>(path, config)).toEqual({
      routes: [
        {
          name: '__root',
          state: {
            routes: [
              {
                name: 'bar',
                path: '/bar',
              },
            ],
          },
        },
      ],
    });

    expect(getPathFromState(getStateFromPath<object>(path, config)!, config)).toBe(
      '/expo/prefix/bar'
    );
  });

  it('has baseUrl and state that does not match', () => {
    process.env.EXPO_BASE_URL = '/expo';
    const path = '/bar';
    const config = getMockConfig(['_layout.tsx', 'bar.tsx', 'index.tsx']);

    expect(getStateFromPath<object>(path, config)).toEqual({
      routes: [
        {
          name: '__root',
          state: {
            routes: [
              {
                name: 'bar',
                path: '/bar',
              },
            ],
          },
        },
      ],
    });
    expect(getPathFromState(getStateFromPath<object>(path, config)!, config)).toBe('/expo/bar');
  });

  it.each(['/menu', '/m/menu'])(
    'resolves "%s" to the menu route when baseUrl is a string prefix of the route name',
    (path) => {
      process.env.EXPO_BASE_URL = '/m';
      const config = getMockConfig(['_layout.tsx', 'menu.tsx', 'index.tsx']);

      expect(getStateFromPath<object>(path, config)).toEqual({
        routes: [
          {
            name: '__root',
            state: {
              routes: [
                {
                  name: 'menu',
                  path: '/menu',
                },
              ],
            },
          },
        ],
      });
      expect(getPathFromState(getStateFromPath<object>(path, config)!, config)).toBe('/m/menu');
    }
  );
});

describe(getUrlWithReactNavigationConcessions, () => {
  beforeEach(() => {
    delete process.env.EXPO_BASE_URL;
  });

  ['/', 'foo/', 'foo/bar/', 'foo/bar/baz/'].forEach((path) => {
    it(`returns the pathname for ${path}`, () => {
      expect(getUrlWithReactNavigationConcessions(path).nonstandardPathname).toBe(path);
    });
  });

  (
    [
      ['', '/'],
      ['https://acme.com/hello/world?foo=bar#123', 'hello/world/'],
      ['https://acme.com/hello/world/?foo=bar#123', 'hello/world/'],
    ] as const
  ).forEach(([url, expected]) => {
    it(`returns the pathname for ${url}`, () => {
      expect(getUrlWithReactNavigationConcessions(url).nonstandardPathname).toBe(expected);
    });
  });

  [
    ['/gh-pages/', '/'],
    ['https://acme.com/gh-pages/hello/world?foo=bar#123', 'hello/world/'],
    ['https://acme.com/gh-pages/hello/world/?foo=bar#123', 'hello/world/'],
  ].forEach(([url, expected]) => {
    it(`returns the pathname for ${url}`, () => {
      expect(getUrlWithReactNavigationConcessions(url!, 'gh-pages').nonstandardPathname).toBe(
        expected
      );
    });
  });
});

describe('hash', () => {
  it(`parses hashes`, () => {
    expect(
      getStateFromPath('/hello#123', {
        screens: {
          hello: 'hello',
        },
      } as any)
    ).toEqual({
      routes: [
        {
          name: 'hello',
          path: '/hello#123',
          params: {
            '#': '123',
          },
        },
      ],
    });
  });

  it('parses hashes with dynamic routes', () => {
    expect(getStateFromPath('/hello#123', getMockConfig(['[hello]']))).toEqual({
      routes: [
        {
          name: '__root',
          params: {
            hello: 'hello',
          },
          state: {
            routes: [
              {
                name: '[hello]',
                params: {
                  '#': '123',
                  hello: 'hello',
                },
                path: '/hello#123',
              },
            ],
          },
        },
      ],
    });
  });

  it('parses hashes with query params', () => {
    expect(getStateFromPath('/?#123', getMockConfig(['index']))).toEqual({
      routes: [
        {
          name: '__root',
          state: {
            routes: [
              {
                name: 'index',
                params: {
                  '#': '123',
                },
                path: '/?#123',
              },
            ],
          },
        },
      ],
    });

    // TODO: Test rest params
  });
});

it(`supports spaces`, () => {
  expect(
    getStateFromPath('/hello%20world', {
      screens: {
        'hello world': 'hello world',
      },
    } as any)
  ).toEqual({
    routes: [
      {
        name: 'hello world',
        path: '/hello%20world',
      },
    ],
  });

  expect(getStateFromPath('/hello%20world', getMockConfig(['[hello world]']))).toEqual({
    routes: [
      {
        name: '__root',
        params: {
          'hello world': 'hello world',
        },
        state: {
          routes: [
            {
              name: '[hello world]',
              params: {
                'hello world': 'hello world',
              },
              path: '/hello%20world',
            },
          ],
        },
      },
    ],
  });

  // TODO: Test rest params
});

it(`matches against dynamic groups`, () => {
  /*
   * It may appear that '(explore)' is a group name but there is not value to match '[user]'
   * Therefore, '(explore)' is used as the value for '[user]'
   * (app)/(explore)/[user]/index and (app)/([user])/[user]/index match equally well,
   * so the route listed first is used
   */
  expect(
    getStateFromPath(
      '/(app)/(explore)',
      getMockConfig([
        '+not-found',
        '(app)/_layout',
        '(app)/(explore)/_layout',
        '(app)/(explore)/[user]/index',
        '(app)/(explore)/explore',

        '(app)/([user])/_layout',
        '(app)/([user])/[user]/index',
        '(app)/([user])/explore',
      ])
    )
  ).toEqual({
    routes: [
      {
        name: '__root',
        params: {
          user: '(explore)',
        },
        state: {
          routes: [
            {
              name: '(app)',
              params: {
                user: '(explore)',
              },
              state: {
                routes: [
                  {
                    name: '(explore)',
                    params: {
                      user: '(explore)',
                    },
                    state: {
                      routes: [
                        {
                          name: '[user]/index',
                          params: {
                            user: '(explore)',
                          },
                          path: '',
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    ],
  });
});

it(`adds dynamic route params from all levels of the path`, () => {
  // A route at `app/[foo]/bar/[baz]/other` should get all of the params from the path.
  expect(
    getStateFromPath(
      '/foo/bar/baz/other',

      getMockConfig([
        '[foo]/_layout.tsx',
        '[foo]/bar/_layout.tsx',
        '[foo]/bar/[baz]/_layout.tsx',
        '[foo]/bar/[baz]/other.tsx',
      ])
    )
  ).toEqual({
    routes: [
      {
        name: '__root',
        params: {
          baz: 'baz',
          foo: 'foo',
        },
        state: {
          routes: [
            {
              name: '[foo]',
              params: {
                baz: 'baz',
                foo: 'foo',
              },
              state: {
                routes: [
                  {
                    name: 'bar',
                    params: {
                      baz: 'baz',
                      foo: 'foo',
                    },
                    state: {
                      routes: [
                        {
                          name: '[baz]',
                          params: {
                            baz: 'baz',
                            foo: 'foo',
                          },
                          state: {
                            routes: [
                              {
                                name: 'other',
                                params: {
                                  baz: 'baz',
                                  foo: 'foo',
                                },
                                path: '/foo/bar/baz/other',
                              },
                            ],
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    ],
  });
});

it(`handles not-found routes`, () => {
  expect(getStateFromPath('/missing-page', getMockConfig(['+not-found', 'index']))).toEqual({
    routes: [
      {
        name: '__root',
        params: {
          'not-found': ['missing-page'],
        },
        state: {
          routes: [
            {
              name: '+not-found',
              params: {
                'not-found': ['missing-page'],
              },
              path: '/missing-page',
            },
          ],
        },
      },
    ],
  });
});

it(`handles query params`, () => {
  expect(
    getStateFromPath('/?test=true&hello=world&array=1&array=2', getMockConfig(['index.tsx']))
  ).toEqual({
    routes: [
      {
        name: '__root',
        state: {
          routes: [
            {
              name: 'index',
              params: {
                array: ['1', '2'],
                hello: 'world',
                test: 'true',
              },
              path: '/?test=true&hello=world&array=1&array=2',
            },
          ],
        },
      },
    ],
  });
});

it(`matches routes with multiple spaces in path`, () => {
  expect(
    getStateFromPath('/hello%20beautiful%20world', {
      screens: {
        'hello beautiful world': 'hello beautiful world',
      },
    } as any)
  ).toEqual({
    routes: [
      {
        name: 'hello beautiful world',
        path: '/hello%20beautiful%20world',
      },
    ],
  });
});

it('orders grouped copies of the same route when other routes are interleaved', () => {
  const config = {
    screens: {
      '(z)/users/[id]': '(z)/users/:id',
      '(z)/index': '(z)',
      '(z)/posts/[slug]': '(z)/posts/:slug',
      '(z)/posts/[id]': '(z)/posts/:id',
      '(alpha)/users/[id]': '(alpha)/users/:id',
      '(alpha)/index': '(alpha)',
      '(alpha)/posts/[id]': '(alpha)/posts/:id',
    },
  };

  expect(getStateFromPath('/users/42', config)).toEqual({
    routes: [{ name: '(alpha)/users/[id]', params: { id: '42' }, path: '/users/42' }],
  });
  expect(getStateFromPath('/posts/42', config)).toEqual({
    routes: [{ name: '(z)/posts/[slug]', params: { slug: '42' }, path: '/posts/42' }],
  });
  expect(getStateFromPath('/', config)).toEqual({
    routes: [{ name: '(alpha)/index', path: '/' }],
  });
});

it('keeps the existing group order when navigating from the ungrouped index', () => {
  const config = {
    screens: { '(z)/users/[id]': '(z)/users/:id', '(alpha)/users/[id]': '(alpha)/users/:id' },
  };

  expect(getStateFromPath('/users/42', config, [])).toEqual({
    routes: [{ name: '(z)/users/[id]', params: { id: '42' }, path: '/users/42' }],
  });
});

it('orders grouped copies for cold links with parentheses in a parameter value', () => {
  const config = {
    screens: { '(z)/users/[id]': '(z)/users/:id', '(alpha)/users/[id]': '(alpha)/users/:id' },
  };

  expect(getStateFromPath('/users/a(b)', config)?.routes[0]).toMatchObject({
    name: '(alpha)/users/[id]',
    params: { id: 'a(b)' },
  });
});

it('matches raw and encoded parenthesized parameters in the same group on cold links', () => {
  const config = {
    screens: { '(z)/users/[id]': '(z)/users/:id', '(alpha)/users/[id]': '(alpha)/users/:id' },
  };

  expect(getStateFromPath('/users/%2842%29', config)?.routes[0]).toMatchObject({
    name: '(alpha)/users/[id]',
    params: { id: '(42)' },
  });
  expect(getStateFromPath('/users/(42)', config)?.routes[0]).toMatchObject({
    name: '(alpha)/users/[id]',
    params: { id: '(42)' },
  });
  expect(getStateFromPath('/users/(z)', config)?.routes[0]).toMatchObject({
    name: '(alpha)/users/[id]',
    params: { id: '(z)' },
  });
  expect(getStateFromPath('/(z)/users/(42)', config)?.routes[0]).toMatchObject({
    name: '(z)/users/[id]',
    params: { id: '(42)' },
  });
});

it('distinguishes explicit groups from parenthesized catch-all parameters on cold links', () => {
  const config = {
    screens: { '(z)/[...rest]': '(z)/*rest', '(alpha)/[...rest]': '(alpha)/*rest' },
  };

  expect(getStateFromPath('/(z)/x', config)?.routes[0]).toMatchObject({
    name: '(z)/[...rest]',
    params: { rest: ['x'] },
  });
  expect(getStateFromPath('/(alpha)/x', config)?.routes[0]).toMatchObject({
    name: '(alpha)/[...rest]',
    params: { rest: ['x'] },
  });
  expect(getStateFromPath('/%28alpha%29/x', config)?.routes[0]).toMatchObject({
    name: '(alpha)/[...rest]',
    params: { rest: ['(alpha)', 'x'] },
  });
});

it(`prioritizes hoisted index routes over dynamic groups`, () => {
  expect(
    getStateFromPath('/(one)', getMockConfig(['(one,two)/index.tsx', '(one,two)/[slug].tsx']))
  ).toEqual({
    routes: [
      {
        name: '__root',
        state: {
          routes: [
            {
              name: '(one)/index',
              path: '',
            },
          ],
        },
      },
    ],
  });
});

test('prepares the config resources once for each options object', () => {
  const validatePathConfig = jest.spyOn(validatePathConfigModule, 'validatePathConfig');
  try {
    const config = getMockConfig(['(a,b)/_layout.tsx', '(a,b)/profile.tsx', '(a,b)/index.tsx']);

    getStateFromPath('/profile', config, ['(a)']);
    getStateFromPath('/profile', config, ['(b)']);
    getStateFromPath('/', config);
    expect(validatePathConfig).toHaveBeenCalledTimes(1);

    getStateFromPath(
      '/profile',
      getMockConfig(['(a,b)/_layout.tsx', '(a,b)/profile.tsx', '(a,b)/index.tsx'])
    );
    expect(validatePathConfig).toHaveBeenCalledTimes(2);
  } finally {
    validatePathConfig.mockRestore();
  }
});
