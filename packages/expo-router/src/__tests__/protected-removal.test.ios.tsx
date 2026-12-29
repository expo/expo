import { act, fireEvent, screen } from '@testing-library/react-native';
import type { Dispatch, SetStateAction } from 'react';
import { StrictMode, useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Text } from 'react-native';

import { internalNavigationEvents } from '../global-state/internalNavigationEvents';
import { navigationRef } from '../global-state/navigationRef';
import { router } from '../imperative-api';
import JSStack from '../layouts/JSStack';
import Stack from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { Redirect } from '../link/Redirect';
import { type NavigationProp, type ParamListBase, StackActions } from '../react-navigation/native';
import {
  type CommonNavigationAction,
  extendRouterActions,
  RouterActionHandling,
  type StackActionType,
  StackRouter,
} from '../react-navigation/routers';
import { renderRouter } from '../testing-library';
import { useFocusEffect } from '../useFocusEffect';
import { useNavigation } from '../useNavigation';
import { Navigator, Slot } from '../views/Navigator';
import { Protected } from '../views/Protected';

// Each entry is the list of route names that one render of the navigator shows.
let shown: string[];

beforeEach(() => {
  shown = [];
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('removes a blocked screen and its route in the same render', async () => {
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
          <Stack.Screen name="settings" />
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="login" />
          </Stack.Protected>
        </Stack>
      );
    },
    index: () => <Text testID="index">index</Text>,
    settings: () => <Text testID="settings">settings</Text>,
    login: () => <Text testID="login">login</Text>,
  });

  await act(() => router.push('/settings'));
  await act(() => router.push('/login'));
  shown = [];

  await act(() => setSignedIn(true));

  expect(shown[0]).toBe('index > settings');
  expect(shown).not.toContain('index > settings > login');
  expect(screen.getByTestId('settings')).toBeVisible();
  expect(screen).toHavePathname('/settings');
  expect(
    navigationRef.getRootState().routes[0]!.state!.routes.map((route) => route.name)
  ).toStrictEqual(['index', 'settings']);
});

it('removes a blocked JS stack screen and its route in the same render', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [signedIn, setState] = useState(false);
      setSignedIn = setState;
      return (
        <JSStack
          layout={({ state, children }) => {
            shown.push(state.routes.map((route) => route.name).join(' > '));
            return <>{children}</>;
          }}>
          <JSStack.Screen name="index" />
          <JSStack.Screen name="settings" />
          <JSStack.Protected guard={!signedIn}>
            <JSStack.Screen name="login" />
          </JSStack.Protected>
        </JSStack>
      );
    },
    index: () => <Text testID="index">index</Text>,
    settings: () => <Text testID="settings">settings</Text>,
    login: () => <Text testID="login">login</Text>,
  });

  await act(() => router.push('/settings'));
  await act(() => router.push('/login'));
  shown = [];

  await act(() => setSignedIn(true));

  expect(shown[0]).toBe('index > settings');
  expect(shown).not.toContain('index > settings > login');
  expect(screen).toHavePathname('/settings');
});

it('keeps the state of the screen below a removed blocked screen', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [signedIn, setState] = useState(false);
      setSignedIn = setState;
      return (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Screen name="settings" />
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="login" />
          </Stack.Protected>
        </Stack>
      );
    },
    index: () => <Text testID="index">index</Text>,
    settings: function Settings() {
      const [count, setCount] = useState(0);
      return (
        <Text testID="settings" onPress={() => setCount((value) => value + 1)}>
          {`count ${count}`}
        </Text>
      );
    },
    login: () => <Text testID="login">login</Text>,
  });

  await act(() => router.push('/settings'));
  await fireEvent.press(screen.getByTestId('settings'));
  await act(() => router.push('/login'));

  await act(() => setSignedIn(true));

  expect(screen.getByTestId('settings')).toBeVisible();
  expect(screen.getByTestId('settings')).toHaveTextContent('count 1');
});

it('shows a fresh fallback screen when the blocked screen is the only entry', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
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
            <Stack.Protected guard={!signedIn}>
              <Stack.Screen name="login" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text testID="index">index</Text>,
      login: () => <Text testID="login">login</Text>,
    },
    { initialUrl: '/login' }
  );

  shown = [];
  await act(() => setSignedIn(true));

  expect(shown[0]).toBe('index');
  expect(shown).not.toContain('login');
  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHavePathname('/');
  expect(
    navigationRef.getRootState().routes[0]!.state!.routes.map((route) => route.name)
  ).toStrictEqual(['index']);
});

it('uses the anchor as the fresh fallback screen', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'home' },
        default: function Layout() {
          const [signedIn, setState] = useState(false);
          setSignedIn = setState;
          return (
            <Stack
              layout={({ state, children }) => {
                shown.push(state.routes.map((route) => route.name).join(' > '));
                return <>{children}</>;
              }}>
              <Stack.Screen name="index" />
              <Stack.Screen name="home" />
              <Stack.Protected guard={!signedIn}>
                <Stack.Screen name="login" />
              </Stack.Protected>
            </Stack>
          );
        },
      },
      index: () => <Text testID="index">index</Text>,
      home: () => <Text testID="home">home</Text>,
      login: () => <Text testID="login">login</Text>,
    },
    { initialUrl: '/login' }
  );

  shown = [];
  await act(() => setSignedIn(true));

  expect(shown[0]).toBe('home');
  expect(screen.getByTestId('home')).toBeVisible();
  expect(screen).toHavePathname('/home');
});

it('shows the fallback on a cold start at a blocked URL', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Stack
          layout={({ state, children }) => {
            shown.push(state.routes.map((route) => route.name).join(' > '));
            return <>{children}</>;
          }}>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false}>
            <Stack.Screen name="account" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    },
    { initialUrl: '/account' }
  );

  expect(shown[0]).toBe('index');
  expect(shown).not.toContain('account');
  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('focuses the fallback tab in the same render when the focused tab is blocked', async () => {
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
            <Tabs.Protected guard={signedIn}>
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

  expect(screen.getByLabelText('profile, tab, 3 of 3')).toBeVisible();
  shown = [];

  await act(() => setSignedIn(false));

  expect(shown[0]).toBe('index');
  expect(shown).not.toContain('profile');
  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen.queryByLabelText('profile, tab, 3 of 3')).toBeNull();
  expect(screen.getByLabelText('feed, tab, 2 of 2')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('rejects a push to a blocked route without redirectTo', async () => {
  await renderRouter({
    _layout: () => (
      <Stack
        layout={({ state, children }) => {
          shown.push(state.routes.map((route) => route.name).join(' > '));
          return <>{children}</>;
        }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="settings" />
        <Stack.Protected guard={false}>
          <Stack.Screen name="account" />
        </Stack.Protected>
      </Stack>
    ),
    index: () => <Text testID="index">index</Text>,
    settings: () => <Text testID="settings">settings</Text>,
    account: () => <Text testID="account">account</Text>,
  });

  await act(() => router.push('/settings'));
  shown = [];
  await act(() => router.push('/account'));

  expect(shown).not.toContain('index > settings > account');
  expect(screen.getByTestId('settings')).toBeVisible();
  expect(screen).toHavePathname('/settings');
  expect(
    navigationRef.getRootState().routes[0]!.state!.routes.map((route) => route.name)
  ).toStrictEqual(['index', 'settings']);
});

it('gives the fresh fallback screen the same key in render and in the stored state in Strict Mode', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: function Layout() {
        const [signedIn, setState] = useState(false);
        setSignedIn = setState;
        return (
          <Stack
            layout={({ state, children }) => {
              shown.push(state.routes.map((route) => route.key).join(' > '));
              return <>{children}</>;
            }}>
            <Stack.Screen name="index" />
            <Stack.Protected guard={!signedIn}>
              <Stack.Screen name="login" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text testID="index">index</Text>,
      login: () => <Text testID="login">login</Text>,
    },
    { initialUrl: '/login', wrapper: StrictMode }
  );

  shown = [];
  await act(() => setSignedIn(true));

  expect(shown[0]).toBe('index:0-1');
  expect(
    navigationRef.getRootState().routes[0]!.state!.routes.map((route) => route.key)
  ).toStrictEqual(['index:0-1']);
});

it('shows a fresh fallback screen that has a nested navigator', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: function Layout() {
        const [signedIn, setState] = useState(false);
        setSignedIn = setState;
        return (
          <Stack
            layout={({ state, children }) => {
              shown.push(state.routes.map((route) => route.name).join(' > '));
              return <>{children}</>;
            }}>
            <Stack.Protected guard={signedIn}>
              <Stack.Screen name="(app)" />
            </Stack.Protected>
            <Stack.Protected guard={!signedIn}>
              <Stack.Screen name="login" />
            </Stack.Protected>
          </Stack>
        );
      },
      '(app)/_layout': () => <Stack />,
      '(app)/index': () => <Text testID="home">home</Text>,
      login: () => <Text testID="login">login</Text>,
    },
    { initialUrl: '/login' }
  );

  shown = [];
  await act(() => setSignedIn(true));

  expect(shown[0]).toBe('(app)');
  expect(screen.getByTestId('home')).toBeVisible();
  expect(screen.queryByTestId('login')).toBeNull();
  expect(screen).toHavePathname('/');
});

it('removes a blocked screen of a custom navigator in the same render', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: function Layout() {
        const [signedIn, setState] = useState(false);
        setSignedIn = setState;
        return (
          <Navigator>
            <Navigator.Screen name="index" />
            <Protected guard={!signedIn}>
              <Navigator.Screen name="login" />
            </Protected>
            <Slot />
          </Navigator>
        );
      },
      index: () => <Text testID="index">index</Text>,
      login: () => <Text testID="login">login</Text>,
    },
    { initialUrl: '/login' }
  );

  await act(() => setSignedIn(true));

  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen.queryByTestId('login')).toBeNull();
  expect(screen).toHavePathname('/');
});

it('does not change a custom action that names a blocked route', async () => {
  const recordedNames: string[] = [];
  const RecordingRouter = extendRouterActions(
    StackRouter,
    (_state, action: StackActionType | CommonNavigationAction | RecordAction) => {
      if (action.type !== 'RECORD') {
        return RouterActionHandling.Delegate;
      }
      recordedNames.push(action.payload.name);
      return RouterActionHandling.Unhandled;
    }
  );
  let indexNavigation: NavigationProp<ParamListBase>;

  await renderRouter({
    _layout: () => (
      <Navigator router={RecordingRouter}>
        <Navigator.Screen name="index" />
        <Protected guard={false}>
          <Navigator.Screen name="account" />
        </Protected>
        <Slot />
      </Navigator>
    ),
    index: function Index() {
      indexNavigation = useNavigation<NavigationProp<ParamListBase>>();
      return <Text testID="index">index</Text>;
    },
    account: () => <Text testID="account">account</Text>,
  });

  await act(() => indexNavigation.dispatch({ type: 'RECORD', payload: { name: 'account' } }));

  expect(recordedNames).toStrictEqual(['account']);
});

type RecordAction = { type: 'RECORD'; payload: { name: string } };

it('pops a nested layout whose every route becomes blocked to the screen below it', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text testID="index">index</Text>,
    'nested/_layout': function NestedLayout() {
      const [signedIn, setState] = useState(true);
      setSignedIn = setState;
      return (
        <Stack>
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="index" />
          </Stack.Protected>
        </Stack>
      );
    },
    'nested/index': () => <Text testID="nested">nested</Text>,
  });

  await act(() => router.push('/nested'));
  await act(() => setSignedIn(false));

  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHavePathname('/');
  expect(
    navigationRef.getRootState().routes[0]!.state!.routes.map((route) => route.name)
  ).toStrictEqual(['index']);
});

it('pops a nested layout whose every route becomes blocked to the screen below it in Strict Mode', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text testID="index">index</Text>,
      previous: () => <Text testID="previous">previous</Text>,
      'nested/_layout': function NestedLayout() {
        const [signedIn, setState] = useState(true);
        setSignedIn = setState;
        return (
          <Stack>
            <Stack.Protected guard={signedIn}>
              <Stack.Screen name="index" />
            </Stack.Protected>
          </Stack>
        );
      },
      'nested/index': () => <Text testID="nested">nested</Text>,
    },
    { wrapper: StrictMode }
  );

  await act(() => router.push('/previous'));
  await act(() => router.push('/nested'));
  await act(() => setSignedIn(false));

  // A second pop or a replace with the fallback `index` would remove `previous`.
  expect(screen.getByTestId('previous')).toBeVisible();
  expect(screen).toHavePathname('/previous');
  expect(
    navigationRef.getRootState().routes[0]!.state!.routes.map((route) => route.name)
  ).toStrictEqual(['index', 'previous']);
});

it('does not report a preloaded route when a fresh fallback screen preloads the blocked route', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;
  const preloadedRouteKeys: string[] = [];

  await renderRouter(
    {
      _layout: function Layout() {
        const [signedIn, setState] = useState(true);
        setSignedIn = setState;
        return (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={signedIn}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: function Index() {
        // Runs before the navigator stores its new route names.
        useLayoutEffect(() => router.prefetch('/account'), []);
        return <Text testID="index">index</Text>;
      },
      account: () => <Text testID="account">account</Text>,
    },
    { initialUrl: '/account' }
  );
  const unsubscribe = internalNavigationEvents.addListener('routePreloaded', ({ routeKey }) =>
    preloadedRouteKeys.push(routeKey)
  );

  await act(() => setSignedIn(false));
  unsubscribe();

  expect(screen.getByTestId('index')).toBeVisible();
  expect(preloadedRouteKeys).toStrictEqual([]);
});

it('does not change the focus of the parent navigator when it rejects a push to a blocked route', async () => {
  let accountNavigation: NavigationProp<ParamListBase>;

  await renderRouter(
    {
      _layout: () => <Stack />,
      'account/_layout': () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false}>
            <Stack.Screen name="private" />
          </Stack.Protected>
        </Stack>
      ),
      'account/index': function AccountIndex() {
        accountNavigation = useNavigation<NavigationProp<ParamListBase>>();
        return <Text testID="account">account</Text>;
      },
      'account/private': () => <Text testID="private">private</Text>,
      help: () => <Text testID="help">help</Text>,
    },
    { initialUrl: '/account' }
  );

  await act(() => router.push('/help'));
  await act(() => accountNavigation.dispatch(StackActions.push('private')));

  expect(screen.getByTestId('help')).toBeVisible();
  expect(screen).toHavePathname('/help');
  expect(
    navigationRef.getRootState().routes[0]!.state!.routes.map((route) => route.name)
  ).toStrictEqual(['account', 'help']);
});

it('keeps the focused tab when a URL navigation to a blocked route of another tab is rejected', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="account" />
          <Tabs.Screen name="help" />
        </Tabs>
      ),
      'account/_layout': () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false}>
            <Stack.Screen name="private" />
          </Stack.Protected>
        </Stack>
      ),
      'account/index': () => <Text testID="account">account</Text>,
      'account/private': () => <Text testID="private">private</Text>,
      help: () => <Text testID="help">help</Text>,
    },
    { initialUrl: '/account' }
  );

  await act(() => router.navigate('/help'));
  await act(() => router.navigate('/account/private'));

  expect(screen.getByTestId('help')).toBeVisible();
  expect(screen).toHavePathname('/help');
  expect(navigationRef.getRootState().routes[0]!.state!.index).toBe(1);
});

it('warns when a navigation to a blocked route without redirectTo is rejected', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index" />
        <Stack.Protected guard={false}>
          <Stack.Screen name="account" />
        </Stack.Protected>
      </Stack>
    ),
    index: () => <Text testID="index">index</Text>,
    account: () => <Text testID="account">account</Text>,
  });

  await act(() => router.push('/account'));

  expect(warn).toHaveBeenCalledWith(
    'Expo Router did not navigate to "/account" because a `Protected` guard blocks the route and no `redirectTo` leads to a route that is not protected. ' +
      'Set `redirectTo` on the guard to a route that is not protected, or do not navigate to the route while the guard fails.'
  );
});

it('warns when a navigation is rejected because the redirectTo route is also blocked', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index" />
        <Stack.Protected guard={false} redirectTo="login">
          <Stack.Screen name="account" />
        </Stack.Protected>
        <Stack.Protected guard={false}>
          <Stack.Screen name="login" />
        </Stack.Protected>
      </Stack>
    ),
    index: () => <Text testID="index">index</Text>,
    account: () => <Text testID="account">account</Text>,
    login: () => <Text testID="login">login</Text>,
  });

  await act(() => router.push('/account'));

  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHavePathname('/');
  expect(warn).toHaveBeenCalledWith(
    'Expo Router did not navigate to "/account" because a `Protected` guard blocks the route and no `redirectTo` leads to a route that is not protected. ' +
      'Set `redirectTo` on the guard to a route that is not protected, or do not navigate to the route while the guard fails.'
  );
});

it('warns with the full href when a nested navigator rejects a navigation', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter(
    {
      _layout: () => <Stack />,
      'account/_layout': () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false}>
            <Stack.Screen name="private" />
          </Stack.Protected>
        </Stack>
      ),
      'account/index': () => <Text testID="account">account</Text>,
      'account/private': () => <Text testID="private">private</Text>,
    },
    { initialUrl: '/account' }
  );

  await act(() => router.navigate('/account/private?tab=settings'));

  expect(warn).toHaveBeenCalledWith(
    'Expo Router did not navigate to "/account/private?tab=settings" because a `Protected` guard blocks the route and no `redirectTo` leads to a route that is not protected. ' +
      'Set `redirectTo` on the guard to a route that is not protected, or do not navigate to the route while the guard fails.'
  );
});

it('does not warn when a prefetch of a blocked route is rejected', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index" />
        <Stack.Protected guard={false}>
          <Stack.Screen name="account" />
        </Stack.Protected>
      </Stack>
    ),
    index: () => <Text testID="index">index</Text>,
    account: () => <Text testID="account">account</Text>,
  });

  await act(() => router.prefetch('/account'));

  expect(warn).not.toHaveBeenCalled();
  expect(
    navigationRef.getRootState().routes[0]!.state!.routes.map((route) => route.name)
  ).toStrictEqual(['index']);
});

// https://github.com/expo/expo/issues/55445
describe('the screen shown in place of a route that is blocked on first render', () => {
  it('runs its focus effect and is focused when it mounts', async () => {
    let focusEffectRuns = 0;
    const focusedOnMount: boolean[] = [];

    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Protected guard={false}>
            <Stack.Screen name="index" />
          </Stack.Protected>
          <Stack.Screen name="login" />
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      login: function Login() {
        const navigation = useNavigation();
        useEffect(() => {
          focusedOnMount.push(navigation.isFocused());
        }, [navigation]);
        useFocusEffect(
          useCallback(() => {
            focusEffectRuns += 1;
          }, [])
        );
        return <Text testID="login">login</Text>;
      },
    });

    expect(screen.getByTestId('login')).toBeVisible();
    expect(focusEffectRuns).toBe(1);
    expect(focusedOnMount).toStrictEqual([true]);
  });

  it('runs a Redirect that the anchor renders', async () => {
    await renderRouter(
      {
        _layout: {
          unstable_settings: { anchor: 'index' },
          default: () => (
            <Stack>
              <Stack.Screen name="index" />
              <Stack.Screen name="welcome" />
              <Stack.Protected guard={false}>
                <Stack.Screen name="account" />
              </Stack.Protected>
            </Stack>
          ),
        },
        index: () => <Redirect href="/welcome" />,
        welcome: () => <Text testID="welcome">welcome</Text>,
        account: () => <Text testID="account">account</Text>,
      },
      { initialUrl: '/account' }
    );

    expect(screen.getByTestId('welcome')).toBeVisible();
    expect(screen).toHavePathname('/welcome');
  });
});
