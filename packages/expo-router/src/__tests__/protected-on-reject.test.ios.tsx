import { act, fireEvent, screen } from '@testing-library/react-native';
import type { ComponentProps, Dispatch, SetStateAction } from 'react';
import {
  createContext,
  StrictMode,
  Suspense,
  use,
  useEffect,
  useLayoutEffect,
  useState,
} from 'react';
import { Text } from 'react-native';

import { usePathname } from '../hooks';
import { router } from '../imperative-api';
import Drawer from '../layouts/Drawer';
import Stack from '../layouts/Stack';
import JSTabs from '../layouts/Tabs';
import { Redirect } from '../link/Redirect';
import { NativeTabs } from '../native-tabs';
import { StackRouter } from '../react-navigation/routers';
import { createStandardRouterNavigator } from '../standard-navigation';
import { renderRouter } from '../testing-library';
import { TabList, TabSlot, TabTrigger, Tabs } from '../ui';
import { Navigator, Slot } from '../views/Navigator';
import { Protected } from '../views/Protected';

jest.mock('react-native-drawer-layout', () => {
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  // `requireActual` returns `unknown` members, so name the real module type.
  const actual = jest.requireActual(
    'react-native-drawer-layout'
  ) as typeof import('react-native-drawer-layout');

  return {
    ...actual,
    Drawer: ({ children }: ComponentProps<typeof actual.Drawer>) => <View>{children}</View>,
  };
});

const REJECTED_ACCOUNT_WARNING =
  'Expo Router did not navigate to "/account" because a `Protected` guard blocks the route and no `redirectTo` leads to a route that is not protected. ' +
  'Set `redirectTo` on the guard to a route that is not protected, or do not navigate to the route while the guard fails.';

let warn: jest.SpyInstance;

beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('requested behaviour', () => {
  it('calls onReject once with the href when push is rejected', async () => {
    const onReject = jest.fn();
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false} onReject={onReject}>
            <Stack.Screen name="account" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.push('/account?tab=billing'));

    expect(onReject.mock.calls).toEqual([[{ href: '/account?tab=billing' }]]);
    expect(screen).toHavePathname('/');
  });

  it('calls onReject once with the href when navigate is rejected', async () => {
    const onReject = jest.fn();
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false} onReject={onReject}>
            <Stack.Screen name="account" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.navigate('/account?tab=billing'));

    expect(onReject.mock.calls).toEqual([[{ href: '/account?tab=billing' }]]);
    expect(screen).toHavePathname('/');
  });

  it('calls onReject once with the href when replace is rejected', async () => {
    const onReject = jest.fn();
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false} onReject={onReject}>
            <Stack.Screen name="account" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.replace('/account?tab=billing'));

    expect(onReject.mock.calls).toEqual([[{ href: '/account?tab=billing' }]]);
    expect(screen).toHavePathname('/');
  });

  it('calls onReject once when a Redirect is rejected', async () => {
    const onReject = jest.fn();
    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Screen name="old" />
            <Stack.Protected guard={false} onReject={onReject}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack>
        ),
        index: () => <Text testID="index">index</Text>,
        old: () => <Redirect href="/account" />,
        account: () => <Text testID="account">account</Text>,
      },
      { wrapper: StrictMode }
    );

    await act(() => router.push('/old'));

    expect(onReject.mock.calls).toEqual([[{ href: '/account' }]]);
  });

  it('calls onReject once when a TabTrigger press is rejected', async () => {
    const onReject = jest.fn();
    await renderRouter(
      {
        _layout: () => (
          <Tabs>
            <TabList>
              <TabTrigger name="a" href="/a/b/private" />
            </TabList>
            <TabSlot />
          </Tabs>
        ),
        'a/_layout': () => (
          <Tabs>
            <TabList>
              <TabTrigger name="index" href="/a" />
              <TabTrigger name="b" href="/a/b" />
            </TabList>
            <TabTrigger name="a" testID="private-trigger" />
            <TabSlot />
          </Tabs>
        ),
        'a/index': () => <Text testID="a-index">A</Text>,
        'a/b/_layout': () => (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={false} onReject={onReject}>
              <Stack.Screen name="private" />
            </Stack.Protected>
          </Stack>
        ),
        'a/b/index': () => <Text testID="b-index">B</Text>,
        'a/b/private': () => <Text testID="private">Private</Text>,
      },
      { initialUrl: '/a/b', wrapper: StrictMode }
    );

    await act(() => router.navigate('/a'));
    await fireEvent.press(screen.getByTestId('private-trigger'));

    expect(onReject.mock.calls).toEqual([[{ href: '/a/b/private' }]]);
    expect(screen).toHavePathname('/a');
    expect(warn).not.toHaveBeenCalled();
  });

  it('does not call onReject for a prefetch', async () => {
    const onReject = jest.fn();
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false} onReject={onReject}>
            <Stack.Screen name="account" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.prefetch('/account'));

    expect(onReject).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('does not call onReject when redirectTo handles the navigation', async () => {
    const onReject = jest.fn();
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false} redirectTo="login" onReject={onReject}>
            <Stack.Screen name="account" />
          </Stack.Protected>
          <Stack.Screen name="login" />
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
      login: () => <Text testID="login">login</Text>,
    });

    await act(() => router.push('/account'));

    expect(screen.getByTestId('login')).toBeVisible();
    expect(onReject).not.toHaveBeenCalled();
  });

  it('does not call onReject when the navigation passes the guard', async () => {
    const onReject = jest.fn();
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard onReject={onReject}>
            <Stack.Screen name="account" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.push('/account'));

    expect(screen.getByTestId('account')).toBeVisible();
    expect(onReject).not.toHaveBeenCalled();
  });

  it('does not call onReject when the layout that owns the guard is not mounted', async () => {
    const onReject = jest.fn();
    await renderRouter({
      _layout: () => <Stack />,
      index: () => <Text testID="index">index</Text>,
      'account/_layout': () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false} onReject={onReject}>
            <Stack.Screen name="private" />
          </Stack.Protected>
        </Stack>
      ),
      'account/index': () => <Text testID="account">account</Text>,
      'account/private': () => <Text testID="private">private</Text>,
    });

    await act(() => router.push('/account/private'));

    expect(screen.getByTestId('account')).toBeVisible();
    expect(onReject).not.toHaveBeenCalled();
  });

  it('warns once per rejection in Strict Mode when onReject is omitted', async () => {
    await renderRouter(
      {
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
      },
      { wrapper: StrictMode }
    );

    await act(() => router.push('/account'));

    expect(warn.mock.calls).toEqual([[REJECTED_ACCOUNT_WARNING]]);
  });

  it('does not warn when onReject handles the rejection', async () => {
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false} onReject={() => {}}>
            <Stack.Screen name="account" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.push('/account'));

    expect(warn).not.toHaveBeenCalled();
  });
});

describe('delivery', () => {
  it('calls onReject after the commit, once per rejection, in Strict Mode', async () => {
    const events: string[] = [];
    // React logs an error when a callback sets the state of a component during render.
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    await renderRouter(
      {
        _layout: function Layout() {
          const [count, setCount] = useState(0);
          useLayoutEffect(() => {
            events.push(`commit ${count}`);
          }, [count]);
          return (
            <Stack>
              <Stack.Screen name="index" />
              <Stack.Protected
                guard={false}
                onReject={({ href }) => {
                  events.push(href);
                  setCount(count + 1);
                }}>
                <Stack.Screen name="account" />
              </Stack.Protected>
            </Stack>
          );
        },
        index: () => <Text testID="index">index</Text>,
        account: () => <Text testID="account">account</Text>,
      },
      { wrapper: StrictMode }
    );
    events.length = 0;

    await act(() => router.push('/account'));

    expect(events).toEqual(['/account', 'commit 1']);
    expect(error).not.toHaveBeenCalled();
  });

  it('calls onReject once for each rejected push of one handler', async () => {
    const onReject = jest.fn();
    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={false} onReject={onReject}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack>
        ),
        index: () => <Text testID="index">index</Text>,
        account: () => <Text testID="account">account</Text>,
      },
      { wrapper: StrictMode }
    );

    await act(() => {
      router.push('/account');
      router.push('/account');
    });

    expect(onReject.mock.calls).toEqual([[{ href: '/account' }], [{ href: '/account' }]]);
  });

  it('calls onReject once when React replays a rejection behind a suspended transition', async () => {
    const onReject = jest.fn();
    let resolveSlow!: () => void;
    const slow = new Promise<void>((resolve) => {
      resolveSlow = resolve;
    });
    // Suspends in a boundary that already shows content, so React holds the transition.
    function SuspendOnSlow() {
      if (usePathname() === '/slow') {
        use(slow);
      }
      return null;
    }
    await renderRouter({
      _layout: () => (
        <>
          <Suspense>
            <SuspendOnSlow />
          </Suspense>
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Screen name="slow" />
            <Stack.Protected guard={false} onReject={onReject}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack>
        </>
      ),
      index: () => <Text testID="index">index</Text>,
      slow: () => <Text testID="slow">slow</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.push('/slow', { inTransition: true }));
    expect(screen.queryByTestId('slow')).toBeNull();
    // React commits the urgent push alone, then replays it on top of the transition.
    await act(() => router.push('/account', { inTransition: false }));
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('slow')).toBeNull();
    await act(async () => resolveSlow());

    expect(screen.getByTestId('slow')).toBeVisible();
    expect(onReject.mock.calls).toEqual([[{ href: '/account' }]]);
  });

  it('calls onReject for a pending transition when an urgent rejection commits first', async () => {
    const onReject = jest.fn();
    let resolve: () => void;
    const gate = new Promise<void>((done) => {
      resolve = done;
    });
    // Suspends inside a boundary that already shows content, so the transition stays pending.
    function Pathname() {
      const pathname = usePathname();
      if (pathname === '/slow') {
        use(gate);
      }
      return <Text testID="pathname">{pathname}</Text>;
    }
    await renderRouter({
      _layout: () => (
        <>
          <Suspense fallback={null}>
            <Pathname />
          </Suspense>
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Screen name="slow" />
            <Stack.Protected guard={false} onReject={onReject}>
              <Stack.Screen name="account" />
              <Stack.Screen name="billing" />
            </Stack.Protected>
          </Stack>
        </>
      ),
      index: () => <Text>index</Text>,
      slow: () => <Text>slow</Text>,
      account: () => <Text>account</Text>,
      billing: () => <Text>billing</Text>,
    });

    await act(() => {
      router.push('/account', { inTransition: true });
      router.push('/slow', { inTransition: true });
    });
    expect(screen.getByTestId('pathname')).toHaveTextContent('/');
    expect(onReject).not.toHaveBeenCalled();

    await act(() => router.push('/billing', { inTransition: false }));
    await act(async () => resolve());

    expect(screen.getByTestId('pathname')).toHaveTextContent('/slow');
    expect(onReject.mock.calls).toEqual([[{ href: '/billing' }], [{ href: '/account' }]]);
  });

  it('waits for the commit when the rejection is part of a suspended transition', async () => {
    const onReject = jest.fn();
    let resolveSlow!: () => void;
    const slow = new Promise<void>((resolve) => {
      resolveSlow = resolve;
    });
    function SuspendOnSlow() {
      if (usePathname() === '/slow') {
        use(slow);
      }
      return null;
    }
    await renderRouter({
      _layout: () => (
        <>
          <Suspense>
            <SuspendOnSlow />
          </Suspense>
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Screen name="slow" />
            <Stack.Protected guard={false} onReject={onReject}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack>
        </>
      ),
      index: () => <Text testID="index">index</Text>,
      slow: () => <Text testID="slow">slow</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => {
      router.push('/slow', { inTransition: true });
      router.push('/account', { inTransition: true });
    });
    expect(onReject).not.toHaveBeenCalled();
    await act(async () => resolveSlow());

    expect(screen.getByTestId('slow')).toBeVisible();
    expect(onReject.mock.calls).toEqual([[{ href: '/account' }]]);
  });

  it('calls the callback of the latest render', async () => {
    let setCount!: Dispatch<SetStateAction<number>>;
    const seen: number[] = [];
    await renderRouter({
      _layout: function Layout() {
        const [count, setState] = useState(0);
        setCount = setState;
        return (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={false} onReject={() => seen.push(count)}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => setCount(1));
    await act(() => router.push('/account'));
    await act(() => {
      router.push('/account');
      setCount(2);
    });

    expect(seen).toEqual([1, 2]);
  });

  it('calls the new callback when the layout renders in the commit that rejects', async () => {
    let requestCount!: () => void;
    const seen: number[] = [];
    await renderRouter({
      _layout: function Layout() {
        const [requested, setRequested] = useState(0);
        const [count, setCount] = useState(0);
        requestCount = () => setRequested(1);
        // Runs in the same effect phase that processes the push, so both reach one commit.
        useEffect(() => setCount(requested), [requested]);
        return (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={false} onReject={() => seen.push(count)}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => {
      router.push('/account');
      requestCount();
    });

    expect(seen).toEqual([1]);
  });

  it('starts and stops calling onReject when the prop is added and removed', async () => {
    const onReject = jest.fn();
    let setEnabled!: Dispatch<SetStateAction<boolean>>;
    await renderRouter({
      _layout: function Layout() {
        const [enabled, setState] = useState(false);
        setEnabled = setState;
        return (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={false} onReject={enabled ? onReject : undefined}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => setEnabled(true));
    await act(() => router.push('/account'));
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
    await act(() => setEnabled(false));
    await act(() => router.push('/account'));

    expect(onReject).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls).toEqual([[REJECTED_ACCOUNT_WARNING]]);
  });

  it('reports an onReject that throws and still delivers the next rejection', async () => {
    const hrefs: string[] = [];
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected
            guard={false}
            onReject={({ href }) => {
              hrefs.push(href);
              throw new Error('boom');
            }}>
            <Stack.Screen name="account" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => {
      router.push('/account?a=1');
      router.push('/account?a=2');
    });

    expect(hrefs).toEqual(['/account?a=1', '/account?a=2']);
    expect(warn.mock.calls).toEqual([
      ['An error occurred in a navigation event listener while handling navigation-rejected: boom'],
      ['An error occurred in a navigation event listener while handling navigation-rejected: boom'],
    ]);
  });
});

describe('which guard is called', () => {
  it('calls the outermost failing guard when guards nest', async () => {
    const outer = jest.fn();
    const inner = jest.fn();
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false} onReject={outer}>
            <Stack.Protected guard={false} onReject={inner}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.push('/account'));

    expect(outer.mock.calls).toEqual([[{ href: '/account' }]]);
    expect(inner).not.toHaveBeenCalled();
  });

  it('calls the inner guard when the outer guard passes', async () => {
    const outer = jest.fn();
    const inner = jest.fn();
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard onReject={outer}>
            <Stack.Protected guard={false} onReject={inner}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.push('/account'));

    expect(inner.mock.calls).toEqual([[{ href: '/account' }]]);
    expect(outer).not.toHaveBeenCalled();
  });

  it('warns and skips the inner guard when the outermost failing guard has no onReject', async () => {
    const inner = jest.fn();
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false}>
            <Stack.Protected guard={false} onReject={inner}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.push('/account'));

    expect(inner).not.toHaveBeenCalled();
    expect(warn.mock.calls).toEqual([[REJECTED_ACCOUNT_WARNING]]);
  });

  it('calls the guard of the requested route when its redirectTo route is also blocked', async () => {
    const account = jest.fn();
    const login = jest.fn();
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false} redirectTo="login" onReject={account}>
            <Stack.Screen name="account" />
          </Stack.Protected>
          <Stack.Protected guard={false} onReject={login}>
            <Stack.Screen name="login" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
      login: () => <Text testID="login">login</Text>,
    });

    await act(() => router.push('/account'));

    expect(account.mock.calls).toEqual([[{ href: '/account' }]]);
    expect(login).not.toHaveBeenCalled();
  });

  it('calls the guard of the linked route when a link in redirectTo is blocked', async () => {
    const account = jest.fn();
    const login = jest.fn();
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false} redirectTo="/login" onReject={account}>
            <Stack.Screen name="account" />
          </Stack.Protected>
          <Stack.Protected guard={false} onReject={login}>
            <Stack.Screen name="login" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
      login: () => <Text testID="login">login</Text>,
    });

    await act(() => router.push('/account'));

    // The guard does not reject `/account`: its screen opens and redirects to the link.
    expect(account).not.toHaveBeenCalled();
    expect(login.mock.calls).toEqual([[{ href: '/login' }]]);
  });

  it('calls the guard of the nested navigator that rejects', async () => {
    const root = jest.fn();
    const nested = jest.fn();
    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="account" />
            <Stack.Protected guard={false} onReject={root}>
              <Stack.Screen name="private" />
            </Stack.Protected>
          </Stack>
        ),
        private: () => <Text testID="root-private">private</Text>,
        'account/_layout': () => (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={false} onReject={nested}>
              <Stack.Screen name="private" />
            </Stack.Protected>
          </Stack>
        ),
        'account/index': () => <Text testID="account">account</Text>,
        'account/private': () => <Text testID="private">private</Text>,
      },
      { initialUrl: '/account' }
    );

    await act(() => router.push('/account/private?tab=settings'));

    expect(nested.mock.calls).toEqual([[{ href: '/account/private?tab=settings' }]]);
    expect(root).not.toHaveBeenCalled();
  });

  it('calls a nested guard below an unfocused tab', async () => {
    const onReject = jest.fn();
    await renderRouter(
      {
        _layout: () => (
          <JSTabs>
            <JSTabs.Screen name="account" />
            <JSTabs.Screen name="help" />
          </JSTabs>
        ),
        'account/_layout': () => (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={false} onReject={onReject}>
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

    expect(screen).toHavePathname('/help');
    expect(onReject.mock.calls).toEqual([[{ href: '/account/private' }]]);
  });

  it('calls the guard of a group or directory with the full href', async () => {
    const onReject = jest.fn();
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Protected guard={false} onReject={onReject}>
            <Stack.Screen name="(app)" />
            <Stack.Screen name="docs/index" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text testID="index">index</Text>,
      '(app)/_layout': () => <Stack />,
      '(app)/home': () => <Text testID="home">home</Text>,
      'docs/index': () => <Text testID="docs">docs</Text>,
    });

    await act(() => router.push('/home'));
    await act(() => router.push('/docs'));

    expect(onReject.mock.calls).toEqual([[{ href: '/home' }], [{ href: '/docs' }]]);
  });
});

describe('side effects inside onReject', () => {
  it('runs a router.push from onReject', async () => {
    const onReject = jest.fn(() => router.push('/verify'));
    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Screen name="verify" />
            <Stack.Protected guard={false} onReject={onReject}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack>
        ),
        index: () => <Text testID="index">index</Text>,
        verify: () => <Text testID="verify">verify</Text>,
        account: () => <Text testID="account">account</Text>,
      },
      { wrapper: StrictMode }
    );

    await act(() => router.push('/account'));

    expect(onReject).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('verify')).toBeVisible();
    await act(() => router.back());
    expect(screen).toHavePathname('/');
  });

  it('shows state that onReject sets in the layout', async () => {
    await renderRouter({
      _layout: function Layout() {
        const [message, setMessage] = useState('');
        return (
          <>
            <Text testID="toast">{message}</Text>
            <Stack>
              <Stack.Screen name="index" />
              <Stack.Protected
                guard={false}
                onReject={({ href }) => setMessage(`Verify your account to open ${href}`)}>
                <Stack.Screen name="account" />
              </Stack.Protected>
            </Stack>
          </>
        );
      },
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.push('/account'));

    expect(screen.getByTestId('toast')).toHaveTextContent('Verify your account to open /account');
  });

  it('calls onReject once when it sets layout state while a rejected Redirect stays mounted', async () => {
    let calls = 0;
    await renderRouter({
      _layout: function Layout() {
        const [, setToast] = useState<object>();
        return (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected
              guard={false}
              onReject={() => {
                calls += 1;
                if (calls < 5) {
                  setToast({ calls });
                }
              }}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Redirect href="/account" />,
      account: () => <Text testID="account">account</Text>,
    });

    expect(calls).toBe(1);
  });

  it('calls onReject again when it re-renders the screen of a rejected Redirect', async () => {
    // `Redirect` navigates again on every render of its screen, so each call is a new navigation.
    // Without the cap of 5 messages, this app would loop.
    const Toast = createContext('');
    let calls = 0;
    await renderRouter({
      _layout: function Layout() {
        const [message, setMessage] = useState('');
        return (
          <Toast value={message}>
            <Stack>
              <Stack.Screen name="index" />
              <Stack.Protected
                guard={false}
                onReject={() => {
                  calls += 1;
                  setMessage(`rejected ${Math.min(calls, 5)}`);
                }}>
                <Stack.Screen name="account" />
              </Stack.Protected>
            </Stack>
          </Toast>
        );
      },
      index: function Index() {
        use(Toast);
        return <Redirect href="/account" />;
      },
      account: () => <Text testID="account">account</Text>,
    });

    expect(calls).toBe(6);
  });

  it('calls onReject when the layout that owns the guard unmounts before delivery', async () => {
    const onReject = jest.fn();
    await renderRouter(
      {
        _layout: () => <Stack />,
        home: () => <Text testID="home">home</Text>,
        'account/_layout': () => (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={false} onReject={onReject}>
              <Stack.Screen name="private" />
            </Stack.Protected>
          </Stack>
        ),
        'account/index': () => <Text testID="account">account</Text>,
        'account/private': () => <Text testID="private">private</Text>,
      },
      { initialUrl: '/account' }
    );

    await act(() => {
      router.push('/account/private');
      router.replace('/home');
    });

    expect(screen.getByTestId('home')).toBeVisible();
    expect(screen.queryByTestId('account')).toBeNull();
    expect(onReject.mock.calls).toEqual([[{ href: '/account/private' }]]);
  });

  it('calls onReject when the guard passes in the same commit that rejects the navigation', async () => {
    const onReject = jest.fn();
    let requestVerification!: () => void;
    await renderRouter({
      _layout: function Layout() {
        const [requested, setRequested] = useState(false);
        const [verified, setVerified] = useState(false);
        requestVerification = () => setRequested(true);
        // Runs in the same effect phase that processes the push, so both reach one commit.
        useEffect(() => setVerified(requested), [requested]);
        return (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={verified} onReject={onReject}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => {
      router.push('/account');
      requestVerification();
    });

    expect(screen).toHavePathname('/');
    expect(onReject.mock.calls).toEqual([[{ href: '/account' }]]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('follows the guard value of a guard that changes in the same handler', async () => {
    const onReject = jest.fn();
    let setVerified!: Dispatch<SetStateAction<boolean>>;
    await renderRouter({
      _layout: function Layout() {
        const [verified, setState] = useState(false);
        setVerified = setState;
        return (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={verified} onReject={onReject}>
              <Stack.Screen name="account" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => {
      router.push('/account');
      setVerified(true);
    });

    expect(screen.getByTestId('account')).toBeVisible();
    expect(onReject).not.toHaveBeenCalled();
  });
});

describe('navigators', () => {
  it('works in Tabs', async () => {
    const onReject = jest.fn();
    await renderRouter({
      _layout: () => (
        <JSTabs>
          <JSTabs.Screen name="index" />
          <JSTabs.Protected guard={false} onReject={onReject}>
            <JSTabs.Screen name="account" />
          </JSTabs.Protected>
        </JSTabs>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.push('/account'));

    expect(onReject.mock.calls).toEqual([[{ href: '/account' }]]);
  });

  it('works in NativeTabs', async () => {
    const onReject = jest.fn();
    await renderRouter({
      _layout: () => (
        <NativeTabs>
          <NativeTabs.Trigger name="index" />
          <Protected guard={false} onReject={onReject}>
            <NativeTabs.Trigger name="account" />
          </Protected>
        </NativeTabs>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.push('/account'));

    expect(onReject.mock.calls).toEqual([[{ href: '/account' }]]);
  });

  it('works in Drawer', async () => {
    const onReject = jest.fn();
    await renderRouter({
      _layout: () => (
        <Drawer>
          <Drawer.Screen name="index" />
          <Drawer.Protected guard={false} onReject={onReject}>
            <Drawer.Screen name="account" />
          </Drawer.Protected>
        </Drawer>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.push('/account'));

    expect(onReject.mock.calls).toEqual([[{ href: '/account' }]]);
  });

  it('works in a standard router navigator', async () => {
    const onReject = jest.fn();
    const Standard = createStandardRouterNavigator(
      ({ state, descriptors }) => descriptors[state.routes[state.index]!.key]!.render(),
      StackRouter
    );
    await renderRouter({
      _layout: () => (
        <Standard>
          <Standard.Screen name="index" />
          <Standard.Protected guard={false} onReject={onReject}>
            <Standard.Screen name="account" />
          </Standard.Protected>
        </Standard>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.push('/account'));

    expect(onReject.mock.calls).toEqual([[{ href: '/account' }]]);
  });

  it('works in a custom Navigator', async () => {
    const onReject = jest.fn();
    await renderRouter({
      _layout: () => (
        <Navigator>
          <Navigator.Screen name="index" />
          <Protected guard={false} onReject={onReject}>
            <Navigator.Screen name="account" />
          </Protected>
          <Slot />
        </Navigator>
      ),
      index: () => <Text testID="index">index</Text>,
      account: () => <Text testID="account">account</Text>,
    });

    await act(() => router.push('/account'));

    expect(onReject.mock.calls).toEqual([[{ href: '/account' }]]);
  });
});
