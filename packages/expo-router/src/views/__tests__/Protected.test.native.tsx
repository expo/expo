import Constants from 'expo-constants';
import type { Dispatch, SetStateAction } from 'react';
import { createContext, use, useState } from 'react';
import { Button, Text } from 'react-native';

import { useIsNavigating } from '../../global-state/useIsNavigating';
import { useLocalSearchParams } from '../../hooks';
import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import Tabs from '../../layouts/Tabs';
import { Redirect } from '../../link/Redirect';
import { act, fireEvent, renderRouter, screen } from '../../testing-library';

jest.mock('expo-constants', () => {
  const actual: typeof import('expo-constants') = jest.requireActual('expo-constants');
  return {
    ...actual,
    __esModule: true,
    default: Object.create(actual.default, {
      expoConfig: {
        configurable: true,
        get: () => actual.default.expoConfig,
      },
    }),
  };
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('keeps the current Stack screen when an in-app attempt to open a denied screen is blocked', async () => {
  let grantAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [guard, setGuard] = useState(false);
      grantAccess = setGuard;
      return (
        <Stack>
          <Stack.Protected guard={guard}>
            <Stack.Screen name="secret" />
          </Stack.Protected>
        </Stack>
      );
    },
    index: () => <Text>Home</Text>,
    before: () => (
      <Button
        title="Open Secret"
        accessibilityLabel="Open Secret"
        onPress={() => router.push('/secret')}
      />
    ),
    secret: () => <Text>Secret</Text>,
  });

  await act(() => router.push('/before'));
  await fireEvent.press(screen.getByLabelText('Open Secret'));

  expect(screen.getByLabelText('Open Secret')).toBeVisible();
  expect(screen.queryByText('Secret', { includeHiddenElements: true })).toBeNull();
  expect(screen).toHavePathname('/before');

  await act(() => grantAccess(true));
  await act(() => router.push('/secret'));

  expect(screen.getByText('Secret')).toBeVisible();
  expect(screen).toHavePathname('/secret');
});

it('uses the index fallback on cold entry until the user retries the unlocked route', async () => {
  let grantAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: function Layout() {
        const [guard, setGuard] = useState(false);
        grantAccess = setGuard;
        return (
          <Stack>
            <Stack.Protected guard={guard}>
              <Stack.Screen name="secret" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text>Home</Text>,
      secret: () => <Text>Secret</Text>,
    },
    { initialUrl: '/secret' }
  );

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Secret', { includeHiddenElements: true })).toBeNull();
  expect(screen).toHavePathname('/');

  await act(() => grantAccess(true));
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.push('/secret'));
  expect(screen.getByText('Secret')).toBeVisible();
  expect(screen).toHavePathname('/secret');
});

it('skips a redirect alias while finding an available fallback for a denied anchor', async () => {
  jest.spyOn(Constants, 'expoConfig', 'get').mockReturnValue({
    name: 'Test',
    slug: 'test',
    extra: { router: { redirects: [{ source: '/old', destination: '/secret' }] } },
  });

  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: '(auth)' },
        default: () => (
          <Stack>
            <Stack.Protected guard={false}>
              <Stack.Screen name="(auth)" />
            </Stack.Protected>
            <Stack.Screen name="login" />
          </Stack>
        ),
      },
      '(auth)/_layout': () => <Stack />,
      '(auth)/index': () => <Text>Auth Home</Text>,
      '(auth)/secret': () => <Text>Secret</Text>,
      login: () => <Text>Login</Text>,
    },
    { initialUrl: '/(auth)' }
  );

  expect(screen.getByText('Login')).toBeVisible();
  expect(screen).toHavePathname('/login');
});

it('uses the child Stack anchor on cold entry to a denied child route', async () => {
  let grantAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'index' },
        default: () => <Stack />,
      },
      index: () => <Text>Root Home</Text>,
      'child/_layout': {
        unstable_settings: { anchor: 'home' },
        default: function ChildLayout() {
          const [guard, setGuard] = useState(false);
          grantAccess = setGuard;
          return (
            <Stack>
              <Stack.Protected guard={guard}>
                <Stack.Screen name="secret" />
              </Stack.Protected>
            </Stack>
          );
        },
      },
      'child/index': () => <Text>Child Index</Text>,
      'child/home': () => <Text>Child Home</Text>,
      'child/secret': () => <Text>Secret</Text>,
    },
    { initialUrl: '/child/secret' }
  );

  expect(screen.getByText('Child Home')).toBeVisible();
  expect(screen).toHavePathname('/child/home');

  await act(() => grantAccess(true));
  expect(screen.getByText('Child Home')).toBeVisible();

  await act(() => router.push('/child/secret'));
  expect(screen.getByText('Secret')).toBeVisible();
});

it('shows an accessible screen when the stack anchor is protected on first render', async () => {
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: {
      unstable_settings: { anchor: 'secret' },
      default: () => (
        <Stack>
          <Stack.Protected guard={false}>
            <Stack.Screen name="secret" />
          </Stack.Protected>
          <Stack.Screen name="index" />
        </Stack>
      ),
    },
    index: () => <Text testID="index">index</Text>,
    secret: () => <Text testID="secret">secret</Text>,
  });

  expect(screen.getByTestId('index')).toBeVisible();
  expect(warnSpy).toHaveBeenCalledWith(
    'Expo Router skipped the anchor "secret" in "./_layout.js" because its guard was false on first render. Use an anchor that is accessible on first render.'
  );
});

it('focuses the preceding public visit and removes guarded visits when the focused Stack route is revoked', async () => {
  let setAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'home' },
        default: function Layout() {
          const [guard, setGuard] = useState(true);
          setAccess = setGuard;
          return (
            <>
              <Text testID="is-navigating">{String(useIsNavigating())}</Text>
              <Stack>
                <Stack.Protected guard={guard}>
                  <Stack.Screen name="vault" />
                  <Stack.Screen name="secret" />
                </Stack.Protected>
              </Stack>
            </>
          );
        },
      },
      index: () => <Text>Index</Text>,
      home: () => <Text>Home</Text>,
      before: function Before() {
        const [draft, setDraft] = useState('Empty draft');
        return (
          <Button
            title={draft}
            accessibilityLabel={draft}
            onPress={() => setDraft('Saved draft')}
          />
        );
      },
      vault: () => <Text>Vault</Text>,
      secret: () => <Text>Secret</Text>,
    },
    { initialUrl: '/home' }
  );

  await act(() => router.push('/before'));
  await fireEvent.press(screen.getByLabelText('Empty draft'));
  await act(() => router.push('/secret'));
  expect(screen.getByText('Secret')).toBeVisible();
  await act(() => router.push('/vault'));
  expect(screen.getByText('Vault')).toBeVisible();

  await act(() => setAccess(false));

  expect(screen.getByLabelText('Saved draft')).toBeVisible();
  expect(screen).toHavePathname('/before');
  expect(screen.getByTestId('is-navigating')).toHaveTextContent('false');

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen).toHavePathname('/home');
});

it('removes all visits to a revoked dynamic index route and preserves the public visits between them', async () => {
  let setAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [guard, setGuard] = useState(true);
      setAccess = setGuard;
      return (
        <Stack>
          <Stack.Protected guard={guard}>
            <Stack.Screen name="secret/[id]" />
          </Stack.Protected>
        </Stack>
      );
    },
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    'secret/[id]/index': function Secret() {
      const { id } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty secret draft');
      return (
        <>
          <Text>Secret {id}</Text>
          <Button
            title={draft}
            accessibilityLabel={draft}
            onPress={() => setDraft('Saved secret draft')}
          />
        </>
      );
    },
    bridge: function Bridge() {
      const [draft, setDraft] = useState('Empty public draft');
      return (
        <Button
          title={draft}
          accessibilityLabel={draft}
          onPress={() => setDraft('Saved public draft')}
        />
      );
    },
    public: () => <Text>Public</Text>,
  });

  await act(() => router.push('/before'));
  expect(screen.getByText('Before')).toBeVisible();
  await act(() => router.push('/secret/42'));
  expect(screen.getByText('Secret 42')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Empty secret draft'));
  await act(() => router.push('/bridge'));
  await fireEvent.press(screen.getByLabelText('Empty public draft'));
  await act(() => router.push('/secret/7'));
  expect(screen.getByText('Secret 7')).toBeVisible();
  await act(() => router.push('/public'));
  expect(screen.getByText('Public')).toBeVisible();

  await act(() => setAccess(false));
  expect(screen.getByText('Public')).toBeVisible();
  expect(screen.queryByText('Secret 42', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Secret 7', { includeHiddenElements: true })).toBeNull();

  await act(() => setAccess(true));
  expect(screen.getByText('Public')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByLabelText('Saved public draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Before')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await act(() => router.push('/secret/42'));
  expect(screen.getByText('Secret 42')).toBeVisible();
  expect(screen.getByLabelText('Empty secret draft')).toBeVisible();
});

it('uses the new Stack guard value when granting access and pushing in the same event', async () => {
  const AccessContext = createContext<Dispatch<SetStateAction<boolean>>>(() => {});

  await renderRouter({
    _layout: function Layout() {
      const [guard, setGuard] = useState(false);
      return (
        <AccessContext value={setGuard}>
          <Stack>
            <Stack.Protected guard={guard} redirectTo="/login">
              <Stack.Screen name="secret" />
            </Stack.Protected>
          </Stack>
        </AccessContext>
      );
    },
    index: function Home() {
      const setAccess = use(AccessContext);
      return (
        <Button
          title="Grant access and open Secret"
          accessibilityLabel="Grant access and open Secret"
          onPress={() => {
            setAccess(true);
            router.push('/secret');
          }}
        />
      );
    },
    login: () => <Text>Login</Text>,
    secret: () => <Text>Secret</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Grant access and open Secret'));

  expect(screen.getByText('Secret')).toBeVisible();
  expect(screen).toHavePathname('/secret');

  await act(() => router.back());
  expect(screen.getByLabelText('Grant access and open Secret')).toBeVisible();
});

it('settles a queued push and prunes guarded history when a Stack guard is revoked', async () => {
  let setGuard: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [guard, setState] = useState(true);
      setGuard = setState;
      return (
        <>
          <Text testID="is-navigating">{String(useIsNavigating())}</Text>
          <Stack>
            <Stack.Protected guard={guard}>
              <Stack.Screen name="secret" />
            </Stack.Protected>
            <Stack.Screen name="other" />
            <Stack.Screen name="third" />
          </Stack>
        </>
      );
    },
    index: () => <Text testID="index">index</Text>,
    secret: () => <Text testID="secret">secret</Text>,
    other: () => <Text testID="other">other</Text>,
    third: () => <Text testID="third">third</Text>,
  });

  await act(() => router.push('/secret'));
  expect(screen.getByTestId('secret')).toBeVisible();
  await act(() => router.push('/other'));
  expect(screen.getByTestId('other')).toBeVisible();

  await act(() => {
    setGuard(false);
    router.push('/third', { inTransition: true });
  });

  expect(screen.getByTestId('third')).toBeVisible();
  expect(screen).toHavePathname('/third');
  expect(screen.getByTestId('is-navigating')).toHaveTextContent('false');

  await act(() => router.back());

  expect(screen.getByTestId('other')).toBeVisible();
  expect(screen).toHavePathname('/other');

  await act(() => router.back());

  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHavePathname('/');
  expect(router.canGoBack()).toBe(false);
});

it('replaces a guarded group with the root index when they share a URL', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: function Layout() {
        const [signedIn, setState] = useState(true);
        setSignedIn = setState;
        return (
          <Stack>
            <Stack.Protected guard={signedIn}>
              <Stack.Screen name="(app)" />
            </Stack.Protected>
            <Stack.Protected guard={!signedIn}>
              <Stack.Screen name="index" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text testID="login">Login</Text>,
      '(app)/_layout': () => (
        <Tabs>
          <Tabs.Screen name="(home)" />
        </Tabs>
      ),
      '(app)/(home)/_layout': () => <Stack />,
      '(app)/(home)/index': () => <Text testID="home">Home</Text>,
    },
    { initialUrl: '/(app)/(home)' }
  );

  expect(screen.getByTestId('home')).toBeVisible();
  expect(screen).toHavePathname('/');
  await act(() => setSignedIn(false));
  expect(screen.getByTestId('login')).toBeVisible();
  expect(screen).toHavePathname('/');
  expect(screen.queryByTestId('home', { includeHiddenElements: true })).toBeNull();

  await act(() => setSignedIn(true));

  expect(screen.getByTestId('home')).toBeVisible();
  expect(screen).toHavePathname('/');
  expect(screen.queryByTestId('login', { includeHiddenElements: true })).toBeNull();
});

it('opens the root index on a cold start at a guarded group that shares its URL', async () => {
  let grantAccess: Dispatch<SetStateAction<boolean>>;
  const appRendered = jest.fn();

  await renderRouter(
    {
      _layout: function Layout() {
        const [guard, setGuard] = useState(false);
        grantAccess = setGuard;
        return (
          <Stack>
            <Stack.Protected guard={guard}>
              <Stack.Screen name="(app)" />
            </Stack.Protected>
            <Stack.Screen name="index" />
          </Stack>
        );
      },
      '(app)/_layout': () => (
        <Tabs>
          <Tabs.Screen name="(home)" />
        </Tabs>
      ),
      '(app)/(home)/_layout': () => <Stack />,
      '(app)/(home)/index': () => {
        appRendered();
        return <Text testID="home">Home</Text>;
      },
      index: () => <Text testID="login">Login</Text>,
    },
    { initialUrl: '/(app)/(home)' }
  );

  expect(screen.getByTestId('login')).toBeVisible();
  expect(screen.queryByTestId('home', { includeHiddenElements: true })).toBeNull();
  expect(screen).toHavePathname('/');
  expect(appRendered).not.toHaveBeenCalled();

  await act(() => grantAccess(true));
  expect(screen.getByTestId('login')).toBeVisible();

  await act(() => router.push('/(app)/(home)'));

  expect(screen.getByTestId('home')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('protects a dynamic index route declared without the index suffix', async () => {
  let grantAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: function Layout() {
        const [guard, setGuard] = useState(false);
        grantAccess = setGuard;
        return (
          <Stack>
            <Stack.Protected guard={guard}>
              <Stack.Screen name="otp/[flow]" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text testID="index">index</Text>,
      'otp/[flow]/index': function Otp() {
        const { flow } = useLocalSearchParams();
        return <Text>OTP {flow}</Text>;
      },
    },
    { initialUrl: '/otp/signin' }
  );

  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHavePathname('/');

  expect(screen.queryByText('OTP signin', { includeHiddenElements: true })).toBeNull();

  await act(() => grantAccess(true));

  await act(() => router.replace('/otp/signin'));

  expect(screen.getByText('OTP signin')).toBeVisible();
  expect(screen).toHavePathname('/otp/signin');
});

it('protects the index of a dynamic layout', async () => {
  let grantAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: function Layout() {
        const [guard, setGuard] = useState(false);
        grantAccess = setGuard;
        return (
          <Stack>
            <Stack.Protected guard={guard}>
              <Stack.Screen name="otp/[flow]" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text testID="index">index</Text>,
      'otp/[flow]/_layout': () => <Stack />,
      'otp/[flow]/index': function Otp() {
        const { flow } = useLocalSearchParams();
        return <Text>OTP {flow}</Text>;
      },
    },
    { initialUrl: '/otp/signin' }
  );

  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHavePathname('/');

  expect(screen.queryByText('OTP signin', { includeHiddenElements: true })).toBeNull();

  await act(() => grantAccess(true));

  await act(() => router.replace('/otp/signin'));

  expect(screen.getByText('OTP signin')).toBeVisible();
  expect(screen).toHavePathname('/otp/signin');
});

it('protects a dynamic layout whose only child is a non-index route', async () => {
  let grantAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: function Layout() {
        const [guard, setGuard] = useState(false);
        grantAccess = setGuard;
        return (
          <Stack>
            <Stack.Protected guard={guard}>
              <Stack.Screen name="otp/[flow]" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text testID="index">index</Text>,
      'otp/[flow]/_layout': () => <Stack />,
      'otp/[flow]/step1': function Otp() {
        const { flow } = useLocalSearchParams();
        return <Text>Step 1 {flow}</Text>;
      },
    },
    { initialUrl: '/otp/signin/step1' }
  );

  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHavePathname('/');

  expect(screen.queryByText('Step 1 signin', { includeHiddenElements: true })).toBeNull();

  await act(() => grantAccess(true));

  await act(() => router.replace('/otp/signin/step1'));

  expect(screen.getByText('Step 1 signin')).toBeVisible();
  expect(screen).toHavePathname('/otp/signin/step1');
});

it('preserves params in a dynamic parent anchor', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '[id]/_layout': {
        unstable_settings: { anchor: 'index' },
        default: () => <Stack />,
      },
      '[id]/index': function Profile() {
        const { id } = useLocalSearchParams();
        return <Text>Profile {id}</Text>;
      },
      '[id]/nested/_layout': function NestedLayout() {
        return (
          <Stack>
            <Stack.Protected guard={false}>
              <Stack.Screen name="index" />
            </Stack.Protected>
          </Stack>
        );
      },
      '[id]/nested/index': () => <Text testID="nested-index">nested index</Text>,
    },
    { initialUrl: '/alice/nested' }
  );

  expect(screen.getByText('Profile alice')).toBeVisible();
  expect(screen).toHavePathname('/alice');
});

it('redirects to the configured pathless group when groups share a URL', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: '(two)' },
        default: () => (
          <Stack>
            <Stack.Protected guard={false}>
              <Stack.Screen name="secret" />
            </Stack.Protected>
          </Stack>
        ),
      },
      '(one)/_layout': () => <Stack />,
      '(one)/index': () => <Text testID="one">one</Text>,
      '(two)/_layout': () => <Stack />,
      '(two)/index': () => <Text testID="two">two</Text>,
      secret: () => <Text testID="secret">secret</Text>,
    },
    { initialUrl: '/secret' }
  );

  expect(screen.getByTestId('two')).toBeVisible();
  expect(screen.queryByTestId('one', { includeHiddenElements: true })).toBeNull();
  expect(screen).toHavePathname('/');
});

it('redirects a native link in a running app until access is granted', async () => {
  let deliverLink: (url: string) => void = () => {};
  let grantAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [guard, setGuard] = useState(false);
      grantAccess = setGuard;
      return (
        <Stack>
          <Stack.Protected guard={guard} redirectTo="/login">
            <Stack.Screen name="secret/[id]" />
          </Stack.Protected>
        </Stack>
      );
    },
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    login: () => <Text>Login</Text>,
    'secret/[id]': function Secret() {
      const { id } = useLocalSearchParams();
      return <Text>Secret {id}</Text>;
    },
    '+native-intent': {
      legacy_subscribe(listener) {
        deliverLink = listener;
        return () => {};
      },
    },
  });

  await act(() => router.push('/before'));
  expect(screen.getByText('Before')).toBeVisible();

  await act(() => deliverLink('/secret/42'));
  expect(screen.getByText('Login')).toBeVisible();
  expect(screen.queryByText('Secret 42', { includeHiddenElements: true })).toBeNull();
  expect(screen).toHavePathname('/login');

  await act(() => grantAccess(true));
  await act(() => deliverLink('/secret/42'));
  expect(screen.getByText('Secret 42')).toBeVisible();
  expect(screen).toHavePathname('/secret/42');
});

it('redirects out of a pathless group to the parent index', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'index' },
        default: () => <Stack />,
      },
      index: () => <Text testID="index">index</Text>,
      '(app)/_layout': function AppLayout() {
        return (
          <Stack>
            <Stack.Protected guard={false}>
              <Stack.Screen name="secret" />
            </Stack.Protected>
          </Stack>
        );
      },
      '(app)/secret': () => <Text testID="secret">secret</Text>,
    },
    { initialUrl: '/secret' }
  );

  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen.queryByTestId('secret', { includeHiddenElements: true })).toBeNull();
  expect(screen).toHavePathname('/');
});

it('uses the outermost failing guard across three levels and opens routes as each guard passes', async () => {
  let grantAccount: Dispatch<SetStateAction<boolean>>;
  let grantPremium: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [account, setAccount] = useState(false);
      const [premium, setPremium] = useState(false);
      grantAccount = setAccount;
      grantPremium = setPremium;
      return (
        <Stack>
          <Stack.Protected guard={account} redirectTo="/login">
            <Stack.Screen name="account" />
            <Stack.Protected guard={premium} redirectTo="/upgrade">
              <Stack.Protected guard>
                <Stack.Screen name="premium" />
              </Stack.Protected>
            </Stack.Protected>
          </Stack.Protected>
        </Stack>
      );
    },
    index: () => <Text>Home</Text>,
    login: () => <Text>Login</Text>,
    upgrade: () => <Text>Upgrade</Text>,
    account: () => <Text>Account</Text>,
    premium: () => <Text>Premium</Text>,
  });

  await act(() => router.push('/premium'));
  expect(screen.getByText('Login')).toBeVisible();
  expect(screen).toHavePathname('/login');

  await act(() => grantAccount(true));
  await act(() => router.push('/account'));
  expect(screen.getByText('Account')).toBeVisible();

  await act(() => router.push('/premium'));
  expect(screen.getByText('Upgrade')).toBeVisible();
  expect(screen).toHavePathname('/upgrade');

  await act(() => grantPremium(true));
  await act(() => router.push('/premium'));
  expect(screen.getByText('Premium')).toBeVisible();
  expect(screen).toHavePathname('/premium');
});

it('uses the default fallback when the outer failing guard has no redirect', async () => {
  let grantOuterAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: function Layout() {
        const [guard, setGuard] = useState(false);
        grantOuterAccess = setGuard;
        return (
          <Stack>
            <Stack.Protected guard={guard}>
              <Stack.Protected guard={false} redirectTo="/upgrade">
                <Stack.Screen name="premium" />
              </Stack.Protected>
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text>Home</Text>,
      upgrade: () => <Text>Upgrade</Text>,
      premium: () => <Text>Premium</Text>,
    },
    { initialUrl: '/premium' }
  );

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen).toHavePathname('/');

  await act(() => grantOuterAccess(true));
  await act(() => router.push('/premium'));
  expect(screen.getByText('Upgrade')).toBeVisible();
  expect(screen).toHavePathname('/upgrade');
});

it('uses the default fallback when only the inner guard fails and it has no redirect', async () => {
  let grantInnerAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: function Layout() {
        const [guard, setGuard] = useState(false);
        grantInnerAccess = setGuard;
        return (
          <Stack>
            <Stack.Protected guard redirectTo="/login">
              <Stack.Protected guard={guard}>
                <Stack.Screen name="premium" />
              </Stack.Protected>
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text>Home</Text>,
      login: () => <Text>Login</Text>,
      premium: () => <Text>Premium</Text>,
    },
    { initialUrl: '/premium' }
  );

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen).toHavePathname('/');

  await act(() => grantInnerAccess(true));
  await act(() => router.push('/premium'));
  expect(screen.getByText('Premium')).toBeVisible();
  expect(screen).toHavePathname('/premium');
});

it('redirects a guarded route to an explicit redirectTo target', async () => {
  await renderRouter(
    {
      _layout: function Layout() {
        return (
          <Stack>
            <Stack.Protected guard={false} redirectTo="/login">
              <Stack.Screen name="secret" />
            </Stack.Protected>
            <Stack.Screen name="login" />
          </Stack>
        );
      },
      index: () => <Text testID="index">index</Text>,
      login: () => <Text testID="login">login</Text>,
      secret: () => <Text testID="secret">secret</Text>,
    },
    { initialUrl: '/secret' }
  );

  expect(screen.getByTestId('login')).toBeVisible();
  expect(screen.queryByTestId('secret', { includeHiddenElements: true })).toBeNull();
  expect(screen).toHavePathname('/login');
});

it('uses updated route params from an object redirectTo', async () => {
  let setLoginId: Dispatch<SetStateAction<string>>;

  await renderRouter({
    _layout: function Layout() {
      const [id, setId] = useState('one');
      setLoginId = setId;
      return (
        <Stack>
          <Stack.Protected guard={false} redirectTo={{ pathname: '/login/[id]', params: { id } }}>
            <Stack.Screen name="secret" />
          </Stack.Protected>
        </Stack>
      );
    },
    index: () => <Text>Home</Text>,
    secret: () => <Text>Secret</Text>,
    'login/[id]': function Login() {
      const { id } = useLocalSearchParams();
      return <Text>Login {id}</Text>;
    },
  });

  await act(() => router.push('/secret'));
  expect(screen.getByText('Login one')).toBeVisible();
  expect(screen).toHavePathname('/login/one');

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  await act(() => setLoginId('two'));
  await act(() => router.push('/secret'));

  expect(screen.getByText('Login two')).toBeVisible();
  expect(screen).toHavePathname('/login/two');
});

it('replaces a revoked focused Stack screen with its explicit redirect destination', async () => {
  let setAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [guard, setGuard] = useState(true);
      setAccess = setGuard;
      return (
        <Stack>
          <Stack.Protected guard={guard} redirectTo="/login">
            <Stack.Screen name="secret" />
          </Stack.Protected>
        </Stack>
      );
    },
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    secret: () => <Text>Secret</Text>,
    login: () => <Text>Login</Text>,
  });

  await act(() => router.push('/before'));
  await act(() => router.push('/secret'));
  expect(screen.getByText('Secret')).toBeVisible();

  await act(() => setAccess(false));
  expect(screen.getByText('Login')).toBeVisible();
  expect(screen).toHavePathname('/login');
  expect(screen.queryByText('Secret', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Before')).toBeVisible();
  expect(screen).toHavePathname('/before');
});

it('throws when the redirectTo of a passing Protected component is an external URL', async () => {
  const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

  try {
    await expect(
      renderRouter({
        _layout: () => (
          <Stack>
            <Stack.Protected guard redirectTo="https://example.com/login">
              <Stack.Screen name="secret" />
            </Stack.Protected>
          </Stack>
        ),
        index: () => <Text testID="home">home</Text>,
        secret: () => <Text testID="secret">secret</Text>,
      })
    ).rejects.toThrow(
      new Error(
        '`Protected` in "app/_layout" requires an app route for `redirectTo`. Open external URLs with `Linking.openURL`.'
      )
    );
  } finally {
    errorSpy.mockRestore();
  }
});

it('throws when the redirectTo of a passing Protected component has an external pathname', async () => {
  const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

  try {
    await expect(
      renderRouter({
        _layout: () => (
          <Stack>
            <Stack.Protected guard redirectTo={{ pathname: 'https://example.com/login' }}>
              <Stack.Screen name="secret" />
            </Stack.Protected>
          </Stack>
        ),
        index: () => <Text testID="home">home</Text>,
        secret: () => <Text testID="secret">secret</Text>,
      })
    ).rejects.toThrow(
      new Error(
        '`Protected` in "app/_layout" requires an app route for `redirectTo`. Open external URLs with `Linking.openURL`.'
      )
    );
  } finally {
    errorSpy.mockRestore();
  }
});

it('throws when the redirectTo of a passing Protected component is ".."', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(
    renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Protected guard redirectTo="..">
            <Stack.Screen name="secret" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text>Home</Text>,
      secret: () => <Text>Secret</Text>,
    })
  ).rejects.toThrow(
    new Error(
      '`Protected` in "app/_layout" does not support ".." for `redirectTo`. Use the name of a route in the same layout, such as "index".'
    )
  );
});

it('throws when the redirectTo of a passing Protected component is "../"', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(
    renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Protected guard redirectTo="../">
            <Stack.Screen name="secret" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text>Home</Text>,
      secret: () => <Text>Secret</Text>,
    })
  ).rejects.toThrow(
    new Error(
      '`Protected` in "app/_layout" does not support "../" for `redirectTo`. Use the name of a route in the same layout, such as "index".'
    )
  );
});

it('resolves a relative guard redirect from the denied route reached through Redirect', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    open: () => <Redirect href="/child/secret" />,
    login: () => <Text>Root Login</Text>,
    'child/_layout': () => (
      <Stack>
        <Stack.Protected guard={false} redirectTo="./login">
          <Stack.Screen name="secret" />
        </Stack.Protected>
      </Stack>
    ),
    'child/index': () => <Text>Child Home</Text>,
    'child/login': () => <Text>Child Login</Text>,
    'child/secret': () => <Text>Secret</Text>,
  });

  await act(() => router.push('/before'));
  await act(() => router.push('/open'));

  expect(screen.getByText('Child Login')).toBeVisible();
  expect(screen).toHavePathname('/child/login');
  expect(screen.queryByText('Secret', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Before')).toBeVisible();
  expect(screen).toHavePathname('/before');
});

it('follows a chain of explicit guard redirects without rendering either denied screen', async () => {
  const renderSecret = jest.fn();
  const renderVerify = jest.fn();

  await renderRouter(
    {
      _layout: () => (
        <Stack>
          <Stack.Protected guard={false} redirectTo="/verify">
            <Stack.Screen name="secret" />
          </Stack.Protected>
          <Stack.Protected guard={false} redirectTo="/login">
            <Stack.Screen name="verify" />
          </Stack.Protected>
        </Stack>
      ),
      index: () => <Text>Home</Text>,
      login: () => <Text>Login</Text>,
      secret: () => {
        renderSecret();
        return <Text>Secret</Text>;
      },
      verify: () => {
        renderVerify();
        return <Text>Verify</Text>;
      },
    },
    { initialUrl: '/secret' }
  );

  expect(screen.getByText('Login')).toBeVisible();
  expect(screen).toHavePathname('/login');
  expect(renderSecret).not.toHaveBeenCalled();
  expect(renderVerify).not.toHaveBeenCalled();
});

it('rejects duplicate screen aliases across a denied guard boundary', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(
    renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Protected guard={false}>
            <Stack.Screen name="otp/[flow]" />
          </Stack.Protected>
          <Stack.Screen name="otp/[flow]/index" />
        </Stack>
      ),
      index: () => <Text>Home</Text>,
      'otp/[flow]/index': () => <Text>OTP</Text>,
    })
  ).rejects.toThrow(new Error('Screen names must be unique: otp/[flow],otp/[flow]'));
});

it('does not render the navigator when every route is guarded from the start', async () => {
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: function Layout() {
      return (
        <>
          <Text testID="layout">layout</Text>
          <Stack>
            <Stack.Protected guard={false}>
              <Stack.Screen name="index" />
              <Stack.Screen name="second" />
            </Stack.Protected>
          </Stack>
        </>
      );
    },
    index: () => <Text testID="index">index</Text>,
    second: () => <Text testID="second">second</Text>,
  });

  expect(screen.getByTestId('layout')).toBeVisible();
  expect(screen.queryByTestId('index', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('second', { includeHiddenElements: true })).toBeNull();
  expect(warnSpy).toHaveBeenCalledWith(
    'Every route of the navigator in "app/_layout" is protected, so the navigator renders nothing. Make at least one route accessible, or protect the layout in its parent layout.'
  );
  expect(JSON.stringify(screen.toJSON())).not.toContain('RNSScreenStack');
  await act(() => router.push('/second'));

  expect(screen.getByTestId('layout')).toBeVisible();
  expect(screen.queryByTestId('index', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('second', { includeHiddenElements: true })).toBeNull();
});

it('replaces a fully guarded nested navigator with the parent fallback when they share a URL', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'index' },
        default: () => <Stack />,
      },
      index: () => <Text testID="login">Login</Text>,
      '(app)/_layout': function AppLayout() {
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
      '(app)/index': () => <Text testID="home">Home</Text>,
    },
    { initialUrl: '/(app)' }
  );

  expect(screen.getByTestId('home')).toBeVisible();
  expect(screen).toHavePathname('/');
  await act(() => setSignedIn(false));
  expect(screen.getByTestId('login')).toBeVisible();
  expect(screen.queryByTestId('home', { includeHiddenElements: true })).toBeNull();
  expect(screen).toHavePathname('/');
});

it('returns to the preceding parent visit when all nested guards flip false', async () => {
  let setGuard: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: {
      unstable_settings: { anchor: 'index' },
      default: () => <Stack />,
    },
    index: () => <Text testID="index">Home</Text>,
    before: () => <Text>Before</Text>,
    'nested/_layout': function NestedLayout() {
      const [guard, setState] = useState(true);
      setGuard = setState;
      return (
        <Stack>
          <Stack.Protected guard={guard}>
            <Stack.Screen name="index" />
            <Stack.Screen name="second" />
          </Stack.Protected>
        </Stack>
      );
    },
    'nested/index': () => <Text testID="nested-index">nested index</Text>,
    'nested/second': () => <Text testID="second">second</Text>,
  });

  await act(() => router.push('/before'));
  expect(screen.getByText('Before')).toBeVisible();
  await act(() => router.push('/nested/second'));
  expect(screen.getByTestId('second')).toBeVisible();

  await act(() => setGuard(false));

  expect(screen.getByText('Before')).toBeVisible();
  expect(screen).toHavePathname('/before');

  await act(() => router.back());
  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('does not redirect when the parent anchor is the fully guarded navigator', async () => {
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'nested' },
        default: () => <Stack />,
      },
      index: () => <Text testID="index">index</Text>,
      'nested/_layout': function NestedLayout() {
        return (
          <Stack>
            <Stack.Protected guard={false}>
              <Stack.Screen name="index" />
            </Stack.Protected>
          </Stack>
        );
      },
      'nested/index': () => <Text testID="nested-index">nested index</Text>,
    },
    { initialUrl: '/nested' }
  );

  expect(screen.queryByTestId('nested-index', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('index', { includeHiddenElements: true })).toBeNull();
  expect(screen).toHavePathname('/nested');
  expect(warnSpy).toHaveBeenCalledWith(
    'Every route of the navigator in "app/nested/_layout" is protected, so the navigator renders nothing. Make at least one route accessible, or protect the layout in its parent layout.'
  );
});

it('skips a self-targeting parent anchor and redirects to the grandparent anchor', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'home' },
        default: () => <Stack />,
      },
      home: () => <Text testID="home">home</Text>,
      'nested/_layout': {
        unstable_settings: { anchor: 'deep' },
        default: () => <Stack />,
      },
      'nested/deep/_layout': function DeepLayout() {
        return (
          <Stack>
            <Stack.Protected guard={false}>
              <Stack.Screen name="index" />
            </Stack.Protected>
          </Stack>
        );
      },
      'nested/deep/index': () => <Text testID="deep-index">deep index</Text>,
    },
    { initialUrl: '/nested/deep' }
  );

  expect(screen.getByTestId('home')).toBeVisible();
  expect(screen).toHavePathname('/home');
});

it('preserves a parent anchor whose name ends in index', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'reindex' },
        default: () => <Stack />,
      },
      reindex: () => <Text testID="reindex">reindex</Text>,
      'nested/_layout': function NestedLayout() {
        return (
          <Stack>
            <Stack.Protected guard={false}>
              <Stack.Screen name="index" />
            </Stack.Protected>
          </Stack>
        );
      },
      'nested/index': () => <Text testID="nested-index">nested index</Text>,
    },
    { initialUrl: '/nested' }
  );

  expect(screen.getByTestId('reindex')).toBeVisible();
  expect(screen).toHavePathname('/reindex');
});

it('redirects out of a fully guarded nested navigator via redirectTo', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text testID="index">index</Text>,
      login: () => <Text testID="login">login</Text>,
      'nested/_layout': function NestedLayout() {
        return (
          <Stack>
            <Stack.Protected guard={false} redirectTo="/login">
              <Stack.Screen name="secret" />
            </Stack.Protected>
          </Stack>
        );
      },
      'nested/secret': () => <Text testID="secret">secret</Text>,
    },
    { initialUrl: '/nested/secret' }
  );

  expect(screen.getByTestId('login')).toBeVisible();
  expect(screen).toHavePathname('/login');
});

it('starts the navigator at its first route when all root routes become accessible again', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  let setGuard: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [guard, setState] = useState(true);
      setGuard = setState;
      return (
        <>
          <Text testID="layout">Layout</Text>
          <Stack>
            <Stack.Protected guard={guard}>
              <Stack.Screen name="index" />
              <Stack.Screen name="second" />
            </Stack.Protected>
          </Stack>
        </>
      );
    },
    index: () => <Text testID="index">index</Text>,
    second: () => <Text testID="second">second</Text>,
  });

  await act(() => router.push('/second'));
  expect(screen.getByTestId('second')).toBeVisible();
  expect(screen).toHavePathname('/second');

  await act(() => setGuard(false));

  expect(screen.getByTestId('layout')).toBeVisible();
  expect(screen.queryByTestId('index', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('second', { includeHiddenElements: true })).toBeNull();

  await act(() => setGuard(true));

  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHavePathname('/');
  expect(router.canGoBack()).toBe(false);
});

it('hides a denied tab and opens it when access is granted in the navigation event', async () => {
  const AccessContext = createContext<Dispatch<SetStateAction<boolean>>>(() => {});

  await renderRouter({
    _layout: function Layout() {
      const [guard, setGuard] = useState(false);
      return (
        <AccessContext value={setGuard}>
          <Tabs>
            <Tabs.Screen name="index" />
            <Tabs.Protected guard={guard}>
              <Tabs.Screen name="secret" options={{ tabBarAccessibilityLabel: 'Secret tab' }} />
            </Tabs.Protected>
          </Tabs>
        </AccessContext>
      );
    },
    index: function Home() {
      const setAccess = use(AccessContext);
      return (
        <>
          <Button
            title="Open Secret"
            accessibilityLabel="Open Secret"
            onPress={() => router.push('/secret')}
          />
          <Button
            title="Grant access and open Secret"
            accessibilityLabel="Grant access and open Secret"
            onPress={() => {
              setAccess(true);
              router.push('/secret');
            }}
          />
        </>
      );
    },
    secret: () => <Text>Secret</Text>,
  });

  expect(screen.queryByLabelText('Secret tab')).toBeNull();

  await fireEvent.press(screen.getByLabelText('Open Secret'));

  expect(screen.getByLabelText('Open Secret')).toBeVisible();
  expect(screen.queryByText('Secret', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByLabelText('Secret tab')).toBeNull();
  expect(screen).toHavePathname('/');

  await fireEvent.press(screen.getByLabelText('Grant access and open Secret'));

  expect(screen.getByText('Secret')).toBeVisible();
  expect(screen.getByLabelText('Secret tab')).toBeVisible();
  expect(screen).toHavePathname('/secret');
});

it('selects the visible Tabs anchor when the revoked tab shares its URL', async () => {
  let setSignedIn: Dispatch<SetStateAction<boolean>>;

  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'index' },
        default: function Layout() {
          const [signedIn, setAccess] = useState(true);
          setSignedIn = setAccess;
          return (
            <Tabs backBehavior="initialRoute">
              <Tabs.Protected guard={signedIn}>
                <Tabs.Screen name="(app)" options={{ tabBarAccessibilityLabel: 'App tab' }} />
              </Tabs.Protected>
              <Tabs.Screen name="help" options={{ tabBarAccessibilityLabel: 'Help tab' }} />
              <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Login tab' }} />
            </Tabs>
          );
        },
      },
      index: () => <Text>Login</Text>,
      help: () => <Text>Help</Text>,
      '(app)/_layout': () => <Stack />,
      '(app)/index': () => <Text>App Home</Text>,
    },
    { initialUrl: '/(app)' }
  );

  expect(screen.getByText('App Home')).toBeVisible();
  expect(screen.getByLabelText('App tab')).toBeVisible();
  expect(screen).toHavePathname('/');

  await act(() => setSignedIn(false));

  expect(screen.getByText('Login')).toBeVisible();
  expect(screen.getByLabelText('Login tab')).toBeVisible();
  expect(screen.getByLabelText('Help tab')).toBeVisible();
  expect(screen.queryByLabelText('App tab')).toBeNull();
  expect(screen.queryByText('App Home', { includeHiddenElements: true })).toBeNull();
  expect(screen).toHavePathname('/');
});

it('keeps only accessible visits in Tabs Back history after access is restored', async () => {
  let setAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [guard, setGuard] = useState(true);
      setAccess = setGuard;
      return (
        <Tabs backBehavior="history">
          <Tabs.Screen name="index" />
          <Tabs.Screen name="before" options={{ tabBarAccessibilityLabel: 'Before tab' }} />
          <Tabs.Protected guard={guard}>
            <Tabs.Screen name="secret" options={{ tabBarAccessibilityLabel: 'Secret tab' }} />
          </Tabs.Protected>
          <Tabs.Screen name="public" options={{ tabBarAccessibilityLabel: 'Public tab' }} />
        </Tabs>
      );
    },
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    secret: () => <Text>Secret</Text>,
    public: () => <Text>Public</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Before tab'));
  expect(screen.getByText('Before')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Secret tab'));
  expect(screen.getByText('Secret')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Public tab'));
  expect(screen.getByText('Public')).toBeVisible();

  await act(() => setAccess(false));
  expect(screen.getByText('Public')).toBeVisible();
  expect(screen.queryByLabelText('Secret tab')).toBeNull();

  await act(() => setAccess(true));
  expect(screen.getByText('Public')).toBeVisible();
  expect(screen.getByLabelText('Secret tab')).toBeVisible();

  await act(() => router.back());

  expect(screen).toHavePathname('/before');
  expect(screen.getByText('Before')).toBeVisible();
});

it('goes Back to the preceding public tab while access remains revoked', async () => {
  let revokeAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [guard, setGuard] = useState(true);
      revokeAccess = setGuard;
      return (
        <Tabs backBehavior="history">
          <Tabs.Screen name="index" />
          <Tabs.Screen name="before" options={{ tabBarAccessibilityLabel: 'Before tab' }} />
          <Tabs.Protected guard={guard}>
            <Tabs.Screen name="secret" options={{ tabBarAccessibilityLabel: 'Secret tab' }} />
          </Tabs.Protected>
          <Tabs.Screen name="public" options={{ tabBarAccessibilityLabel: 'Public tab' }} />
        </Tabs>
      );
    },
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    secret: () => <Text>Secret</Text>,
    public: () => <Text>Public</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Before tab'));
  expect(screen.getByText('Before')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Secret tab'));
  expect(screen.getByText('Secret')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Public tab'));
  expect(screen.getByText('Public')).toBeVisible();

  await act(() => revokeAccess(false));
  expect(screen.getByText('Public')).toBeVisible();
  expect(screen.queryByLabelText('Secret tab')).toBeNull();

  await act(() => router.back());

  expect(screen).toHavePathname('/before');
  expect(screen.getByText('Before')).toBeVisible();
});

it('replaces fully guarded Tabs with a parent fallback at the same URL', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'index' },
        default: () => <Stack />,
      },
      index: () => <Text testID="login">Login</Text>,
      '(tabs)/_layout': () => (
        <Tabs>
          <Tabs.Protected guard={false}>
            <Tabs.Screen name="index" />
          </Tabs.Protected>
        </Tabs>
      ),
      '(tabs)/index': () => <Text testID="home">Home</Text>,
    },
    { initialUrl: '/(tabs)' }
  );

  expect(screen.getByTestId('login')).toBeVisible();
  expect(screen.queryByTestId('home', { includeHiddenElements: true })).toBeNull();
  expect(screen).toHavePathname('/');
});

it('prefers a protected screen redirect over the tab visibility fallback', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'tabs/_layout': () => (
        <Tabs>
          <Tabs.Screen name="index" />
          <Tabs.Protected guard={false} redirectTo="/login">
            <Tabs.Screen name="secret" />
          </Tabs.Protected>
        </Tabs>
      ),
      'tabs/index': () => <Text>Tab Home</Text>,
      'tabs/secret': () => <Text>Secret</Text>,
      login: () => <Text>Login</Text>,
    },
    { initialUrl: '/tabs/secret' }
  );

  expect(screen).toHavePathname('/login');
  expect(screen.getByText('Login')).toBeVisible();
  expect(screen.queryByText('Secret', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(false);
});

it('redirects a fully guarded layout without warning that no screens are declared', async () => {
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: () => <Stack />,
      'tabs/_layout': () => (
        <Tabs>
          <Tabs.Protected guard={false} redirectTo="/sign-in">
            <Tabs.Screen name="index" />
            <Tabs.Screen name="second" />
          </Tabs.Protected>
        </Tabs>
      ),
      'tabs/index': () => <Text>Tab Home</Text>,
      'tabs/second': () => <Text>Second</Text>,
      'sign-in': () => <Text>Sign In</Text>,
    },
    { initialUrl: '/tabs/second' }
  );

  expect(screen).toHavePathname('/sign-in');
  expect(screen.getByText('Sign In')).toBeVisible();
  expect(screen.queryByText('Second', { includeHiddenElements: true })).toBeNull();
  // Only the deprecation warning of the link `redirectTo`. No other test in this file uses this
  // link, so the warning, which prints once for each layout and link, always prints here.
  expect(warnSpy).toHaveBeenCalledTimes(1);
  expect(warnSpy).toHaveBeenCalledWith(
    'The `redirectTo` "/sign-in" of a `Protected` component in "app/tabs/_layout" is a link. A link in `redirectTo` is deprecated and will be removed in the future. ' +
      'Use the name of a route in the same layout, or remove `redirectTo` to block the route.'
  );
});

it('warns that no tab is visible when every declared tab is blocked', async () => {
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack />,
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Protected guard={false}>
          <Tabs.Screen name="index" />
        </Tabs.Protected>
      </Tabs>
    ),
    '(tabs)/index': () => <Text testID="home">Home</Text>,
    '(tabs)/settings': () => <Text testID="settings">Settings</Text>,
  });

  expect(screen.queryByTestId('home', { includeHiddenElements: true })).toBeNull();
  expect(warnSpy).toHaveBeenCalledWith(
    'No screen is visible in ./(tabs)/_layout.js, so the navigator renders nothing. ' +
      '`Protected` guards block screens of this layout, and the fallback route "settings" has no visible screen. ' +
      'Add a visible screen for "settings", for example <Tabs.Screen name="settings" />, or make a guard true.'
  );
});

it('warns that no tab is visible when every declared tab of a root tab navigator is blocked', async () => {
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Protected guard={false}>
          <Tabs.Screen name="index" />
        </Tabs.Protected>
      </Tabs>
    ),
    index: () => <Text testID="home">Home</Text>,
    settings: () => <Text testID="settings">Settings</Text>,
  });

  expect(screen.queryByTestId('home', { includeHiddenElements: true })).toBeNull();
  expect(warnSpy).toHaveBeenCalledWith(
    'No screen is visible in ./_layout.js, so the navigator renders nothing. ' +
      '`Protected` guards block screens of this layout, and the fallback route "settings" has no visible screen. ' +
      'Add a visible screen for "settings", for example <Tabs.Screen name="settings" />, or make a guard true.'
  );
});
