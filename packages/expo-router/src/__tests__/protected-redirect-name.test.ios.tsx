import { act, screen } from '@testing-library/react-native';
import type { Dispatch, SetStateAction } from 'react';
import { useState } from 'react';
import { Text } from 'react-native';

import { navigationRef } from '../global-state/navigationRef';
import { router } from '../imperative-api';
import Stack from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { TabActions } from '../react-navigation/routers';
import { renderRouter } from '../testing-library';

// Each entry is the list of route names that one render of the navigator shows.
let shown: string[];

beforeEach(() => {
  shown = [];
});

it('shows the redirectTo route name on top of the remaining screens in the same render', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [signedIn, setState] = useState(false);
      setSignedIn = setState;
      return (
        <Stack
          layout={({ state, children }) => {
            shown.push(state.routes.map((route) => route.name).join(' > '));
            return <>{children}</>;
          }}>
          <Stack.Screen name="index" />
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="account" />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn} redirectTo="account">
            <Stack.Screen name="login" />
          </Stack.Protected>
        </Stack>
      );
    },
    index: () => <Text testID="index">index</Text>,
    account: () => <Text testID="account">account</Text>,
    login: () => <Text testID="login">login</Text>,
  });

  await act(() => router.push('/login'));
  shown = [];

  await act(() => setSignedIn(true));

  expect(shown[0]).toBe('index > account');
  expect(shown).not.toContain('index > login');
  expect(screen.getByTestId('account')).toBeVisible();
  expect(screen).toHavePathname('/account');
  expect(
    navigationRef.getRootState().routes[0]!.state!.routes.map((route) => route.name)
  ).toStrictEqual(['index', 'account']);
});

it('shows the redirectTo route name with params', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: function Layout() {
        const [signedIn, setState] = useState(false);
        setSignedIn = setState;
        return (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Screen name="profile/[id]" />
            <Stack.Protected
              guard={!signedIn}
              redirectTo={{ name: 'profile/[id]', params: { id: 'one' } }}>
              <Stack.Screen name="login" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text testID="index">index</Text>,
      'profile/[id]': () => <Text testID="profile">profile</Text>,
      login: () => <Text testID="login">login</Text>,
    },
    { initialUrl: '/login' }
  );

  await act(() => setSignedIn(true));

  expect(screen.getByTestId('profile')).toBeVisible();
  expect(screen).toHavePathname('/profile/one');
});

it('follows a chain of redirectTo route names', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Stack
          layout={({ state, children }) => {
            shown.push(state.routes.map((route) => route.name).join(' > '));
            return <>{children}</>;
          }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="welcome" />
          <Stack.Protected guard={false} redirectTo="welcome">
            <Stack.Screen name="account" />
          </Stack.Protected>
          <Stack.Protected guard={false} redirectTo="account">
            <Stack.Screen name="login" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      welcome: () => <Text testID="welcome">welcome</Text>,
      account: () => <Text testID="account">account</Text>,
      login: () => <Text testID="login">login</Text>,
    },
    { initialUrl: '/login' }
  );

  // `login` redirects to `account`, and the blocked `account` redirects to `welcome`.
  expect(shown[0]).toBe('welcome');
  expect(screen.getByTestId('welcome')).toBeVisible();
  expect(screen).toHavePathname('/welcome');
});

it('throws when redirectTo route names form a loop', async () => {
  const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(
    renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false} redirectTo="b">
            <Stack.Screen name="a" />
          </Stack.Protected>
          <Stack.Protected guard={false} redirectTo="a">
            <Stack.Screen name="b" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      a: () => <Text testID="a">a</Text>,
      b: () => <Text testID="b">b</Text>,
    })
  ).rejects.toThrow(
    'The `redirectTo` route names of the `Protected` components in "app/_layout" form a loop: a -> b -> a. ' +
      'Change one `redirectTo` to a route that is not protected.'
  );

  consoleErrorSpy.mockRestore();
});

it('runs a push to a blocked route on its redirectTo route name', async () => {
  await renderRouter({
    _layout: () => (
      <Stack
        layout={({ state, children }) => {
          shown.push(state.routes.map((route) => route.name).join(' > '));
          return <>{children}</>;
        }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="account" />
        <Stack.Protected guard={false} redirectTo="account">
          <Stack.Screen name="login" />
        </Stack.Protected>
      </Stack>
    ),
    index: () => <Text testID="index">index</Text>,
    account: () => <Text testID="account">account</Text>,
    login: () => <Text testID="login">login</Text>,
  });

  shown = [];
  await act(() => router.push('/login'));

  expect(shown[0]).toBe('index > account');
  expect(screen.getByTestId('account')).toBeVisible();
  expect(screen).toHavePathname('/account');
  expect(
    navigationRef.getRootState().routes[0]!.state!.routes.map((route) => route.name)
  ).toStrictEqual(['index', 'account']);
});

it('does not keep the path of the blocked route on the redirectTo route', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index" />
        <Stack.Screen name="account" />
        <Stack.Protected guard={false} redirectTo="account">
          <Stack.Screen name="login" />
        </Stack.Protected>
      </Stack>
    ),
    index: () => <Text testID="index">index</Text>,
    account: () => <Text testID="account">account</Text>,
    login: () => <Text testID="login">login</Text>,
  });

  await act(() => router.navigate('/login'));

  const routes = navigationRef.getRootState().routes[0]!.state!.routes;
  expect(routes.map((route) => route.name)).toStrictEqual(['index', 'account']);
  expect(routes[1]!.path).toBeUndefined();
});

it('shows the redirectTo route name on a cold start at a blocked URL', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Stack
          layout={({ state, children }) => {
            shown.push(state.routes.map((route) => route.name).join(' > '));
            return <>{children}</>;
          }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="login" />
          <Stack.Protected guard={false} redirectTo="login">
            <Stack.Screen name="account" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      login: () => <Text testID="login">login</Text>,
      account: () => <Text testID="account">account</Text>,
    },
    { initialUrl: '/account' }
  );

  expect(shown[0]).toBe('login');
  expect(screen.getByTestId('login')).toBeVisible();
  expect(screen).toHavePathname('/login');
});

it('replaces a guarded screen with the route and params from an href object on the first render', async () => {
  const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: () => (
        <Stack
          layout={({ state, children }) => {
            shown.push(state.routes[state.index]!.name);
            return <>{children}</>;
          }}>
          <Stack.Screen name="index" />
          <Stack.Protected
            guard={false}
            redirectTo={{
              pathname: '/home/[id]',
              params: { id: 'one', next: 'home', '#': 'step' },
            }}>
            <Stack.Screen name="account" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      'home/[id]': () => <Text testID="home">home</Text>,
      account: () => <Text testID="account">account</Text>,
      'undefined/index': () => <Text testID="undefined">undefined</Text>,
    },
    { initialUrl: '/account' }
  );

  const warnings = consoleWarnSpy.mock.calls.slice();
  consoleWarnSpy.mockRestore();
  expect(warnings).toStrictEqual([
    [
      'The `redirectTo` "/home/one?next=home#step" of a `Protected` component in "app/_layout" is a link. A link in `redirectTo` is deprecated and will be removed in the future. ' +
        'Use the name of a route in the same layout, or remove `redirectTo` to block the route.',
    ],
  ]);
  expect(shown[0]).toBe('home/[id]');
  expect(screen.getByTestId('home')).toBeVisible();
  expect(screen).toHavePathname('/home/one');
  expect(screen).toHaveSearchParams({ id: 'one', next: 'home', '#': 'step' });
});

it('follows an href to another layout instance, then replaces its guarded screen in the same render', async () => {
  const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter(
    {
      _layout: () => <Stack />,
      '[org]/_layout': () => <Stack />,
      '[org]/admin/_layout': () => (
        <Stack
          layout={({ state, children }) => {
            shown.push(state.routes[state.index]!.name);
            return <>{children}</>;
          }}>
          <Stack.Protected guard={false} redirectTo="/two/admin/secret">
            <Stack.Screen name="private" />
          </Stack.Protected>
          <Stack.Protected guard={false} redirectTo="./login">
            <Stack.Screen name="secret" />
          </Stack.Protected>
        </Stack>
      ),
      '[org]/admin/private': () => <Text>Private</Text>,
      '[org]/admin/secret': () => <Text>Secret</Text>,
      '[org]/admin/login': () => <Text>Login</Text>,
    },
    { initialUrl: '/one/admin/private' }
  );

  consoleWarnSpy.mockRestore();
  expect(shown[0]).toBe('private');
  expect(shown).not.toContain('secret');
  expect(screen).toHavePathname('/two/admin/login');
});

it('defers a relative href redirect when the focused screen has different path params', async () => {
  let setAllowed: Dispatch<SetStateAction<boolean>>;
  const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: () => <Stack />,
      '[org]/_layout': function Layout() {
        const [allowed, setState] = useState(true);
        setAllowed = setState;
        return (
          <Stack
            layout={({ state, children }) => {
              shown.push(state.routes[state.index]!.name);
              return <>{children}</>;
            }}>
            <Stack.Protected guard={allowed} redirectTo="./login">
              <Stack.Screen name="private" />
            </Stack.Protected>
          </Stack>
        );
      },
      '[org]/private': () => <Text>Private</Text>,
      '[org]/login': () => <Text>Login</Text>,
    },
    { initialUrl: '/one/private' }
  );

  await act(() => router.setParams({ org: 'two' }));
  expect(screen).toHavePathname('/two/private');
  shown = [];

  await act(() => setAllowed(false));

  const warnings = consoleWarnSpy.mock.calls.slice();
  consoleWarnSpy.mockRestore();
  expect(warnings).toStrictEqual([
    [
      'The `redirectTo` "./login" of a `Protected` component in "app/[org]/_layout" is a link. A link in `redirectTo` is deprecated and will be removed in the future. ' +
        'Use the name of a route in the same layout, or remove `redirectTo` to block the route.',
    ],
  ]);
  expect(screen).toHavePathname('/two/login');
  expect(shown[0]).toBe('private');
});

it('redirects a relative href in the same render when the path params match', async () => {
  let setAllowed: Dispatch<SetStateAction<boolean>>;
  const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: () => <Stack />,
      '[team]/_layout': function Layout() {
        const [allowed, setState] = useState(true);
        setAllowed = setState;
        return (
          <Stack
            layout={({ state, children }) => {
              shown.push(state.routes[state.index]!.name);
              return <>{children}</>;
            }}>
            <Stack.Protected guard={allowed} redirectTo="./login">
              <Stack.Screen name="private" />
            </Stack.Protected>
          </Stack>
        );
      },
      '[team]/private': () => <Text>Private</Text>,
      '[team]/login': () => <Text>Login</Text>,
    },
    { initialUrl: '/one/private' }
  );

  await act(() => router.setParams({ team: 'one', filter: 'recent' }));
  expect(screen).toHavePathnameWithParams('/one/private?filter=recent');
  shown = [];

  await act(() => setAllowed(false));

  consoleWarnSpy.mockRestore();
  expect(shown[0]).toBe('login');
  expect(screen).toHavePathname('/one/login');
});

it('replaces a revoked screen with the matching href destination in its route group', async () => {
  let setAllowed: Dispatch<SetStateAction<boolean>>;
  const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(a)/login': () => <Text>Other Login</Text>,
      '(b)/_layout': function Layout() {
        const [allowed, setState] = useState(true);
        setAllowed = setState;
        return (
          <Stack
            layout={({ state, children }) => {
              shown.push(state.routes[state.index]!.name);
              return <>{children}</>;
            }}>
            <Stack.Protected guard={allowed} redirectTo="/login">
              <Stack.Screen name="private" />
            </Stack.Protected>
          </Stack>
        );
      },
      '(b)/login': () => <Text>Login</Text>,
      '(b)/private': () => <Text>Private</Text>,
    },
    { initialUrl: '/(b)/private' }
  );
  shown = [];

  await act(() => setAllowed(false));

  consoleWarnSpy.mockRestore();
  expect(shown[0]).toBe('login');
  expect(screen.getByText('Login')).toBeVisible();
});

it('resolves a guarded layout href using the focused child route group', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Stack>
          <Stack.Protected guard={false} redirectTo="/landing/login">
            <Stack.Screen name="account" />
          </Stack.Protected>
        </Stack>
      ),
      'account/_layout': () => <Stack />,
      'account/(b)/private': () => <Text>Private</Text>,
      'landing/(a)/login': () => <Text>Other Login</Text>,
      'landing/(b)/login': () => <Text>Login</Text>,
    },
    { initialUrl: '/account/(b)/private' }
  );

  expect(screen.getByText('Login')).toBeVisible();
});

it('focuses the redirectTo tab in the same render', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: function Layout() {
        const [signedIn, setState] = useState(true);
        setSignedIn = setState;
        return (
          <Tabs
            layout={({ state, children }) => {
              shown.push(state.routes[state.index]!.name);
              return <>{children}</>;
            }}>
            <Tabs.Screen name="index" />
            <Tabs.Screen name="feed" />
            <Tabs.Protected guard={signedIn} redirectTo="feed">
              <Tabs.Screen name="profile" />
            </Tabs.Protected>
          </Tabs>
        );
      },
      index: () => <Text testID="index">index</Text>,
      feed: () => <Text testID="feed">feed</Text>,
      profile: () => <Text testID="profile">profile</Text>,
    },
    { initialUrl: '/profile' }
  );

  shown = [];
  await act(() => setSignedIn(false));

  expect(shown[0]).toBe('feed');
  expect(screen.getByTestId('feed')).toBeVisible();
  expect(screen).toHavePathname('/feed');
});

it('opens a fresh tab stack when a guard redirect changes the tab ID', async () => {
  let setAllowed: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: function Layout() {
        const [allowed, setState] = useState(true);
        setAllowed = setState;

        return (
          <Tabs>
            <Tabs.Screen
              name="profile"
              dangerouslySingular={(_, params) => params.id?.toString()}
            />
            <Tabs.Protected guard={allowed} redirectTo={{ name: 'profile', params: { id: 'new' } }}>
              <Tabs.Screen name="private" />
            </Tabs.Protected>
          </Tabs>
        );
      },
      'profile/_layout': () => <Stack />,
      'profile/index': () => <Text testID="profile">profile</Text>,
      'profile/details': () => <Text testID="details">details</Text>,
      private: () => <Text testID="private">private</Text>,
    },
    { initialUrl: '/profile' }
  );

  const tabsKey = navigationRef.getRootState().routes[0]!.state!.key;
  await act(() =>
    navigationRef.dispatch({ ...TabActions.jumpTo('profile', { id: 'old' }), target: tabsKey })
  );
  await act(() => router.push('/profile/details'));
  expect(screen.getByTestId('details')).toBeVisible();
  expect(navigationRef.getRootState().routes[0]!.state!.routes[0]!.params).toEqual({ id: 'old' });

  await act(() => router.navigate('/private'));
  expect(screen.getByTestId('private')).toBeVisible();
  await act(() => setAllowed(false));

  expect(screen.getByTestId('profile')).toBeVisible();
  expect(screen).toHavePathname('/profile');
  expect(navigationRef.getRootState().routes[0]!.state!.routes[0]).toMatchObject({
    params: { id: 'new' },
    state: { index: 0, routes: [{ name: 'index' }] },
  });
});

it('goes back to the redirectTo route when it is the screen below the blocked screen', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [signedIn, setState] = useState(true);
      setSignedIn = setState;
      return (
        <Stack
          layout={({ state, children }) => {
            shown.push(state.routes.map((route) => route.key).join(' > '));
            return <>{children}</>;
          }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="login" />
          <Stack.Protected guard={signedIn} redirectTo="login">
            <Stack.Screen name="private" />
          </Stack.Protected>
        </Stack>
      );
    },
    index: () => <Text testID="index">index</Text>,
    login: () => <Text testID="login">login</Text>,
    private: () => <Text testID="private">private</Text>,
  });

  await act(() => router.push('/login'));
  await act(() => router.push('/private'));
  shown = [];

  await act(() => setSignedIn(false));

  // `login` keeps the key of the entry that `router.push('/login')` added.
  expect(shown[0]).toBe('index:0-0 > login:0-1');
  expect(screen.getByTestId('login')).toBeVisible();
  expect(screen).toHavePathname('/login');
  expect(
    navigationRef.getRootState().routes[0]!.state!.routes.map((route) => route.key)
  ).toStrictEqual(['index:0-0', 'login:0-1']);
});

it('pushes the redirectTo route when the screen below the blocked screen is a different route', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [signedIn, setState] = useState(true);
      setSignedIn = setState;
      return (
        <Stack
          layout={({ state, children }) => {
            shown.push(state.routes.map((route) => route.name).join(' > '));
            return <>{children}</>;
          }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="login" />
          <Stack.Screen name="settings" />
          <Stack.Protected guard={signedIn} redirectTo="login">
            <Stack.Screen name="private" />
          </Stack.Protected>
        </Stack>
      );
    },
    index: () => <Text testID="index">index</Text>,
    login: () => <Text testID="login">login</Text>,
    settings: () => <Text testID="settings">settings</Text>,
    private: () => <Text testID="private">private</Text>,
  });

  await act(() => router.push('/login'));
  await act(() => router.push('/settings'));
  await act(() => router.push('/private'));
  shown = [];

  await act(() => setSignedIn(false));

  expect(shown[0]).toBe('index > login > settings > login');
  expect(screen.getByTestId('login')).toBeVisible();
  expect(screen).toHavePathname('/login');
  expect(
    navigationRef.getRootState().routes[0]!.state!.routes.map((route) => route.name)
  ).toStrictEqual(['index', 'login', 'settings', 'login']);
});

describe('link redirectTo', () => {
  let consoleWarnSpy: jest.SpyInstance<void, Parameters<typeof console.warn>>;

  beforeEach(() => {
    consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleWarnSpy.mockRestore();
  });

  it('focuses the final sibling route with its href params on the first render', async () => {
    const focusedRoutes: { name: string; params?: object }[] = [];

    await renderRouter(
      {
        _layout: () => (
          <Stack
            layout={({ state, children }) => {
              const { name, params } = state.routes[state.index]!;
              focusedRoutes.push({ name, params });
              return <>{children}</>;
            }}>
            <Stack.Protected guard={false} redirectTo="/verify">
              <Stack.Screen name="private" />
            </Stack.Protected>
            <Stack.Protected guard={false} redirectTo="/login/one">
              <Stack.Screen name="verify" />
            </Stack.Protected>
            <Stack.Screen name="login/[id]" />
          </Stack>
        ),
        private: () => <Text>Private</Text>,
        verify: () => <Text>Verify</Text>,
        'login/[id]': () => <Text>Login</Text>,
      },
      { initialUrl: '/private' }
    );

    expect(focusedRoutes[0]).toEqual({ name: 'login/[id]', params: { id: 'one' } });
    expect(focusedRoutes).not.toContainEqual(expect.objectContaining({ name: 'private' }));
    expect(focusedRoutes).not.toContainEqual(expect.objectContaining({ name: 'verify' }));
    expect(screen.getByText('Login')).toBeVisible();
    expect(screen).toHavePathname('/login/one');
  });

  it('renders the guarded siblings before following an href out of their navigator', async () => {
    await renderRouter(
      {
        _layout: () => (
          <Stack
            layout={({ state, children }) => {
              shown.push(state.routes[state.index]!.name);
              return <>{children}</>;
            }}>
            <Stack.Protected guard={false} redirectTo="/verify">
              <Stack.Screen name="private" />
            </Stack.Protected>
            <Stack.Protected guard={false} redirectTo="/auth/login">
              <Stack.Screen name="verify" />
            </Stack.Protected>
          </Stack>
        ),
        private: () => <Text>Private</Text>,
        verify: () => <Text>Verify</Text>,
        'auth/_layout': () => <Stack />,
        'auth/login': () => <Text>Login</Text>,
      },
      { initialUrl: '/private' }
    );

    expect(shown[0]).toBe('private');
    expect(shown).toContain('verify');
    expect(screen.getByText('Login')).toBeVisible();
    expect(screen).toHavePathname('/auth/login');
  });

  it('renders a guarded index in another navigator before returning to the original navigator', async () => {
    const renderExternalIndex = jest.fn(() => <Text>External</Text>);

    await renderRouter(
      {
        _layout: () => (
          <Stack
            layout={({ state, children }) => {
              shown.push(state.routes[state.index]!.name);
              return <>{children}</>;
            }}>
            <Stack.Protected guard={false} redirectTo="/external">
              <Stack.Screen name="private" />
            </Stack.Protected>
            <Stack.Screen name="login" />
          </Stack>
        ),
        private: () => <Text>Private</Text>,
        login: () => <Text>Login</Text>,
        'external/_layout': () => (
          <Stack
            layout={({ state, children }) => {
              shown.push(`external/${state.routes[state.index]!.name}`);
              return <>{children}</>;
            }}>
            <Stack.Protected guard={false} redirectTo="/login">
              <Stack.Screen name="index" />
            </Stack.Protected>
          </Stack>
        ),
        'external/index': renderExternalIndex,
      },
      { initialUrl: '/private' }
    );

    expect(shown[0]).toBe('private');
    expect(shown).toContain('external/index');
    expect(shown.indexOf('external/index')).toBeLessThan(shown.indexOf('login'));
    expect(renderExternalIndex).not.toHaveBeenCalled();
    expect(screen.getByText('Login')).toBeVisible();
    expect(screen).toHavePathname('/login');
  });

  it('warns that a link redirectTo is deprecated', async () => {
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false} redirectTo="/login">
            <Stack.Screen name="account" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      '(auth)/_layout': () => <Stack />,
      '(auth)/login': () => <Text testID="login">login</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    expect(consoleWarnSpy).toHaveBeenCalledWith(
      'The `redirectTo` "/login" of a `Protected` component in "app/_layout" is a link. A link in `redirectTo` is deprecated and will be removed in the future. ' +
        'Use the name of a route in the same layout, or remove `redirectTo` to block the route.'
    );
  });

  it('warns once for each link when a second guard starts to fail', async () => {
    let setSubscribed: Dispatch<SetStateAction<boolean>>;

    await renderRouter({
      _layout: function Layout() {
        const [subscribed, setState] = useState(true);
        setSubscribed = setState;
        return (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={false} redirectTo="/signin">
              <Stack.Screen name="account" />
            </Stack.Protected>
            <Stack.Protected guard={subscribed} redirectTo="/upgrade">
              <Stack.Screen name="premium" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text testID="index">index</Text>,
      '(auth)/_layout': () => <Stack />,
      '(auth)/signin': () => <Text testID="signin">signin</Text>,
      '(auth)/upgrade': () => <Text testID="upgrade">upgrade</Text>,
      account: () => <Text testID="account">account</Text>,
      premium: () => <Text testID="premium">premium</Text>,
    });

    // The guard of `premium` passes, so only the `/signin` link warns.
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);

    await act(() => setSubscribed(false));

    expect(consoleWarnSpy).toHaveBeenCalledTimes(2);
    expect(consoleWarnSpy).toHaveBeenNthCalledWith(
      1,
      'The `redirectTo` "/signin" of a `Protected` component in "app/_layout" is a link. A link in `redirectTo` is deprecated and will be removed in the future. ' +
        'Use the name of a route in the same layout, or remove `redirectTo` to block the route.'
    );
    expect(consoleWarnSpy).toHaveBeenNthCalledWith(
      2,
      'The `redirectTo` "/upgrade" of a `Protected` component in "app/_layout" is a link. A link in `redirectTo` is deprecated and will be removed in the future. ' +
        'Use the name of a route in the same layout, or remove `redirectTo` to block the route.'
    );
  });
});

it('runs a navigation on the redirectTo tab when its navigator blocks the nested route', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="index" />
          <Tabs.Screen name="login" />
          <Tabs.Protected guard={false} redirectTo="login">
            <Tabs.Screen name="private" />
          </Tabs.Protected>
        </Tabs>
      ),
      index: () => <Text testID="index">index</Text>,
      'login/_layout': () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false}>
            <Stack.Screen name="page" />
          </Stack.Protected>
        </Stack>
      ),
      'login/index': () => <Text testID="login">login</Text>,
      'login/page': () => <Text testID="login-page">login page</Text>,
      'private/_layout': () => <Stack />,
      'private/index': () => <Text testID="private">private</Text>,
      'private/page': () => <Text testID="private-page">private page</Text>,
    },
    { initialUrl: '/login' }
  );

  await act(() => router.navigate('/'));
  await act(() => router.navigate('/private/page'));

  expect(screen.getByTestId('login')).toBeVisible();
  expect(screen).toHavePathname('/login');
});
