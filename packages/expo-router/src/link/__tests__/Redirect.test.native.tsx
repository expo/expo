import { act, fireEvent, screen } from '@testing-library/react-native';
import * as ExpoLinking from 'expo-linking';
import { createContext, StrictMode, use, useState } from 'react';
import { Button, Linking, Text } from 'react-native';

import * as routerHook from '../../hooks/useRouter';
import {
  type Href,
  Redirect,
  type RedirectProps,
  Stack,
  router,
  useLocalSearchParams,
  usePathname,
  useRouter,
} from '../../index';
import { Tabs } from '../../layouts/Tabs';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

export function _checkRedirectProps(accept: (props: RedirectProps) => void) {
  accept({ href: '/page' });
  accept({ href: '/page', relativeToDirectory: false, withAnchor: false });
  // @ts-expect-error Redirect requires an href.
  accept({});
  // @ts-expect-error relativeToDirectory only accepts a boolean.
  accept({ href: '/page', relativeToDirectory: 'yes' });
  // @ts-expect-error withAnchor only accepts a boolean.
  accept({ href: '/page', withAnchor: 'yes' });
}

it('replaces the first screen as soon as it renders', async () => {
  await renderRouter({
    '(app)/index': () => <Redirect href="/other" />,
    '(app)/other': () => <Text>Other</Text>,
  });

  expect(screen.getByText('Other')).toBeVisible();
  expect(screen).toHavePathname('/other');
  expect(router.canGoBack()).toBe(false);
});

it('replaces a focused screen when it begins rendering Redirect', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Button
          title="Open draft"
          accessibilityLabel="Open draft"
          onPress={() => router.push('/draft')}
        />
      </>
    ),
    draft: function Draft() {
      const router = useRouter();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button
            title="Save draft"
            accessibilityLabel="Save draft"
            onPress={() => setDraft('Saved draft')}
          />
          <Button
            title="Open gate"
            accessibilityLabel="Open gate"
            onPress={() => router.push('/gate')}
          />
        </>
      );
    },
    gate: function Gate() {
      const [redirect, setRedirect] = useState(false);
      return (
        <>
          <Text>Gate</Text>
          <Button
            title="Open login"
            accessibilityLabel="Open login"
            onPress={() => setRedirect(true)}
          />
          {redirect && <Redirect href="/login" />}
        </>
      );
    },
    login: function Login() {
      const router = useRouter();
      return (
        <>
          <Text>Login</Text>
          <Button title="Go back" accessibilityLabel="Go back" onPress={() => router.back()} />
        </>
      );
    },
  });

  await act(() => fireEvent.press(screen.getByLabelText('Open draft')));
  await act(() => fireEvent.press(screen.getByLabelText('Save draft')));
  expect(screen.getByText('Saved draft')).toBeVisible();

  await act(() => fireEvent.press(screen.getByLabelText('Open gate')));
  expect(screen.getByText('Gate')).toBeVisible();

  await act(() => fireEvent.press(screen.getByLabelText('Open login')));
  expect(screen.getByText('Login')).toBeVisible();
  expect(screen.queryByText('Gate', { includeHiddenElements: true })).toBeNull();

  await act(() => fireEvent.press(screen.getByLabelText('Go back')));
  expect(screen.getByText('Saved draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('waits to redirect until its prefetched screen receives focus', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    gate: () => (
      <>
        <Text>Gate</Text>
        <Redirect href="/login" />
      </>
    ),
    login: () => <Text>Login</Text>,
  });

  await act(() => router.prefetch('/gate'));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Gate', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('Login', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/gate'));
  expect(screen.getByText('Login')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('redirects from the root layout on startup', async () => {
  await renderRouter({
    '+not-found': () => <Text>Unmatched route</Text>,
    _layout: function Layout() {
      switch (usePathname()) {
        case '/':
          return <Redirect href="/test" />;
        default:
          return <Stack />;
      }
    },
    'test/_layout': () => <Stack />,
    'test/index': () => <Text>Test</Text>,
  });

  expect(screen.getByText('Test')).toBeVisible();
  expect(screen).toHavePathname('/test');
  expect(router.canGoBack()).toBe(false);
});

it('redirects from a pathless group layout', async () => {
  await renderRouter({
    '(group)/_layout': function GroupLayout() {
      switch (usePathname()) {
        case '/':
          return <Redirect href="/page" />;
        default:
          return <Stack />;
      }
    },
    '(group)/index': () => <Text>Group index</Text>,
    '(group)/page': () => <Text>Group page</Text>,
  });

  expect(screen.getByText('Group page')).toBeVisible();
  expect(screen).toHavePathname('/page');
  expect(screen.queryByText('Group index', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(false);
});

it('delivers dynamic and query params from an href object', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    gate: () => (
      <Redirect href={{ pathname: '/users/[id]', params: { id: '42', tab: 'activity & notes' } }} />
    ),
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      return (
        <>
          <Text>User {id}</Text>
          <Text>Tab {tab}</Text>
        </>
      );
    },
  });

  await act(() => router.push('/gate'));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Tab activity & notes')).toBeVisible();
  expect(screen).toHavePathname('/users/42');
});

it('redirects to the index screen with an undefined dynamic path param', async () => {
  await renderRouter({
    index: () => <Redirect href={{ pathname: '/user/[id]', params: { id: undefined } }} />,
    'user/index': () => <Text>User index</Text>,
    'user/[id]': () => <Text>User details</Text>,
  });

  expect(screen.getByText('User index')).toBeVisible();
});

it('redirects to the index screen with a null dynamic path param', async () => {
  await renderRouter({
    index: () => <Redirect href={{ pathname: '/user/[id]', params: { id: null } }} />,
    'user/index': () => <Text>User index</Text>,
    'user/[id]': () => <Text>User details</Text>,
  });

  expect(screen.getByText('User index')).toBeVisible();
});

it('resolves a relative string from the current document by default', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'docs/[section]/entry': () => <Redirect href="./next" />,
      'docs/[section]/next': function DocumentNext() {
        const { section } = useLocalSearchParams();
        return <Text>Document next in {section}</Text>;
      },
      'docs/[section]/entry/next': () => <Text>Directory next</Text>,
    },
    { initialUrl: '/docs/policies/entry' }
  );

  expect(screen.getByText('Document next in policies')).toBeVisible();
  expect(screen).toHavePathname('/docs/policies/next');
});

it('resolves a relative object from the directory when requested', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'docs/[section]/entry': () => (
        <Redirect relativeToDirectory href={{ pathname: './next', params: { tab: 'activity' } }} />
      ),
      'docs/[section]/next': () => <Text>Document next</Text>,
      'docs/[section]/entry/next': function DirectoryNext() {
        const { tab } = useLocalSearchParams();
        return <Text>Directory next with tab {tab}</Text>;
      },
    },
    { initialUrl: '/docs/policies/entry' }
  );

  expect(screen.getByText('Directory next with tab activity')).toBeVisible();
  expect(screen).toHavePathname('/docs/policies/entry/next');
});

it('keeps the target stack anchor behind a directory-relative destination', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/entry': () => <Redirect href="./fruit/banana" relativeToDirectory withAnchor />,
    'catalog/fruit/banana': () => <Text>Document banana</Text>,
    'catalog/entry/fruit/_layout': {
      default: () => <Stack />,
      unstable_settings: { anchor: 'apple' },
    },
    'catalog/entry/fruit/apple': () => <Text>Apple</Text>,
    'catalog/entry/fruit/banana': () => <Text>Directory banana</Text>,
  });

  await act(() => router.push('/catalog/entry'));
  expect(screen.getByText('Directory banana')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Apple')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps the target stack anchor behind an absolute destination when requested', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    gate: () => <Redirect href="/fruit/banana" withAnchor />,
    'fruit/_layout': {
      default: () => <Stack />,
      unstable_settings: { anchor: 'apple' },
    },
    'fruit/apple': () => <Text>Apple</Text>,
    'fruit/banana': () => <Text>Banana</Text>,
  });

  await act(() => router.push('/gate'));
  expect(screen.getByText('Banana')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Apple')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('skips the target stack anchor by default', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    gate: () => <Redirect href="/fruit/banana" />,
    'fruit/_layout': {
      default: () => <Stack />,
      unstable_settings: { anchor: 'apple' },
    },
    'fruit/apple': () => <Text>Apple</Text>,
    'fruit/banana': () => <Text>Banana</Text>,
  });

  await act(() => router.push('/gate'));
  expect(screen.getByText('Banana')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('removes a redirecting tab from tab history', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="index" />
        <Tabs.Screen name="second" options={{ tabBarAccessibilityLabel: 'Second tab' }} />
        <Tabs.Screen name="third" options={{ tabBarAccessibilityLabel: 'Third tab' }} />
        <Tabs.Screen name="redirected" options={{ tabBarAccessibilityLabel: 'Redirected tab' }} />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    second: () => <Text>Second screen</Text>,
    third: () => <Text>Third screen</Text>,
    redirected: () => <Redirect href="/" />,
  });

  await act(() => fireEvent.press(screen.getByLabelText('Second tab')));
  await act(() => fireEvent.press(screen.getByLabelText('Third tab')));
  expect(screen.getByText('Third screen')).toBeVisible();
  await act(() => fireEvent.press(screen.getByLabelText('Redirected tab')));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen).toHavePathname('/');

  await act(() => router.back());
  expect(screen.getByText('Third screen')).toBeVisible();
  expect(screen).toHavePathname('/third');
  await act(() => router.back());
  expect(screen.getByText('Second screen')).toBeVisible();
});

it('opens an external href and redirects when href changes while focused', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    external: function External() {
      const [href, setHref] = useState<Href>('https://example.com/help?from=app');
      return (
        <>
          <Text>External</Text>
          <Button
            title="Open done"
            accessibilityLabel="Open done"
            onPress={() => setHref('/done')}
          />
          <Redirect href={href} />
        </>
      );
    },
    done: () => <Text>Done</Text>,
    '+not-found': () => <Text>Unmatched route</Text>,
  });

  await act(() => router.push('/external'));
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('https://example.com/help?from=app');
  expect(screen.getByText('External')).toBeVisible();
  expect(screen.queryByText('Unmatched route', { includeHiddenElements: true })).toBeNull();

  await act(() => fireEvent.press(screen.getByRole('button', { name: 'Open done' })));
  expect(screen.getByText('Done')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('replaces the source when the destination also exists earlier in history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    draft: function Draft() {
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button
            title="Save draft"
            accessibilityLabel="Save draft"
            onPress={() => setDraft('Saved draft')}
          />
        </>
      );
    },
    review: () => <Text>Review</Text>,
    gate: () => <Redirect href="/draft" />,
  });

  await act(() => router.push('/draft'));
  await act(() => fireEvent.press(screen.getByLabelText('Save draft')));
  expect(screen.getByText('Saved draft')).toBeVisible();
  await act(() => router.push('/review'));
  await act(() => router.push('/gate'));
  expect(screen.getByText('Empty draft')).toBeVisible();
  expect(screen.getByText('Saved draft', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Review')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Saved draft')).toBeVisible();
});

it('replaces the query on the currently focused pathname', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    reports: function Reports() {
      const { view } = useLocalSearchParams();
      return (
        <>
          {view === 'legacy' && <Redirect href="/reports?view=summary" />}
          <Text>Report view: {view}</Text>
        </>
      );
    },
  });

  await act(() => router.push('/reports?view=legacy'));
  expect(screen.getByText('Report view: summary')).toBeVisible();
  expect(screen).toHavePathnameWithParams('/reports?view=summary');
  expect(screen.queryByText('Report view: legacy', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('redirects again when its mounted tab regains focus', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="other" options={{ tabBarAccessibilityLabel: 'Other tab' }} />
        <Tabs.Screen name="redirected" options={{ tabBarAccessibilityLabel: 'Redirected tab' }} />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    other: () => <Text>Other screen</Text>,
    redirected: () => (
      <>
        <Text>Redirecting screen</Text>
        <Redirect href="/" />
      </>
    ),
  });

  await act(() => fireEvent.press(screen.getByLabelText('Redirected tab')));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Redirecting screen', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => fireEvent.press(screen.getByLabelText('Other tab')));
  expect(screen.getByText('Other screen')).toBeVisible();
  await act(() => fireEvent.press(screen.getByLabelText('Redirected tab')));
  expect(screen.getByText('Home')).toBeVisible();
});

it('uses the latest href when the redirecting tab regains focus', async () => {
  const TargetContext = createContext<{ href: Href; selectOther: () => void }>({
    href: '/',
    selectOther: () => {},
  });

  await renderRouter({
    _layout: function Layout() {
      const [href, setHref] = useState<Href>('/');
      return (
        <TargetContext value={{ href, selectOther: () => setHref('/other') }}>
          <Tabs>
            <Tabs.Screen name="index" />
            <Tabs.Screen name="other" />
            <Tabs.Screen
              name="redirected"
              options={{ tabBarAccessibilityLabel: 'Redirected tab' }}
            />
          </Tabs>
        </TargetContext>
      );
    },
    index: function Home() {
      const { selectOther } = use(TargetContext);
      return (
        <>
          <Text>Home</Text>
          <Button title="Use other" accessibilityLabel="Use other" onPress={selectOther} />
        </>
      );
    },
    other: () => <Text>Other screen</Text>,
    redirected: function Redirected() {
      const { href } = use(TargetContext);
      return <Redirect href={href} />;
    },
  });

  await act(() => fireEvent.press(screen.getByLabelText('Redirected tab')));
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => fireEvent.press(screen.getByLabelText('Use other')));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Other screen')).toBeNull();
  await act(() => fireEvent.press(screen.getByLabelText('Redirected tab')));
  expect(screen.getByText('Other screen')).toBeVisible();
});

it('logs a replacement error and leaves the screen usable', async () => {
  const error = new Error('Replacement failed');
  const logError = jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(routerHook, 'useRouter').mockReturnValue({
    ...router,
    replace() {
      throw error;
    },
  });

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    gate: () => (
      <>
        <Text>Gate</Text>
        <Redirect href="/login" />
      </>
    ),
    login: () => <Text>Login</Text>,
  });

  await act(() => router.push('/gate'));
  expect(screen.getByText('Gate')).toBeVisible();
  expect(logError).toHaveBeenCalledTimes(1);
  expect(logError).toHaveBeenCalledWith(error);

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('does not redirect after Redirect is removed from an unfocused screen', async () => {
  const SessionContext = createContext({ signedIn: false, signIn: () => {} });

  await renderRouter({
    _layout: function Layout() {
      const [signedIn, setSignedIn] = useState(false);
      return (
        <SessionContext value={{ signedIn, signIn: () => setSignedIn(true) }}>
          <Stack />
        </SessionContext>
      );
    },
    index: function Home() {
      const { signIn } = use(SessionContext);
      return <Button title="Sign in" accessibilityLabel="Sign in" onPress={signIn} />;
    },
    gate: function Gate() {
      const { signedIn } = use(SessionContext);
      return (
        <>
          {signedIn && <Text>Open</Text>}
          {!signedIn && (
            <>
              <Text>Locked</Text>
              <Redirect href="/login" />
            </>
          )}
        </>
      );
    },
    login: () => <Text>Login</Text>,
  });

  await act(() => router.prefetch('/gate'));
  expect(screen.getByText('Locked', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('Login', { includeHiddenElements: true })).toBeNull();

  await act(() => fireEvent.press(screen.getByLabelText('Sign in')));
  expect(screen.getByText('Open', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.push('/gate'));
  expect(screen.getByText('Open')).toBeVisible();
  expect(screen).toHavePathname('/gate');
  expect(screen.queryByText('Login', { includeHiddenElements: true })).toBeNull();
});
it('skips the same external href on rerender and opens it again after refocus', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

  await renderRouter({
    _layout: () => <Stack activityEnabled={1} />,
    index: function Home() {
      const [count, setCount] = useState(0);
      return (
        <>
          <Button
            title="Increment"
            accessibilityLabel="Increment"
            onPress={() => setCount(count + 1)}
          />
          <Text>Count: {count}</Text>
          <Redirect href="https://example.com/help" />
        </>
      );
    },
    away: () => <Text>Away</Text>,
  });

  expect(openURL.mock.calls).toEqual([['https://example.com/help']]);

  await act(() => fireEvent.press(screen.getByRole('button', { name: 'Increment' })));

  expect(screen.getByText('Count: 1')).toBeVisible();
  expect(openURL.mock.calls).toEqual([['https://example.com/help']]);

  await act(() => router.push('/away'));
  expect(screen.getByText('Count: 1', { includeHiddenElements: true })).not.toBeVisible();
  await act(() => router.back());

  expect(screen.getByText('Count: 1')).toBeVisible();
  expect(openURL.mock.calls).toEqual([['https://example.com/help'], ['https://example.com/help']]);
});

it('retries a rejected external open on a later render and deduplicates pending and successful opens', async () => {
  const { promise, reject } = Promise.withResolvers<true>();
  const openURL = jest.spyOn(ExpoLinking, 'openURL').mockReturnValueOnce(promise);
  openURL.mockResolvedValue(true);
  const rejected = jest.fn();
  const catchOpening = promise.catch.bind(promise);
  // Observe the propagated rejection without leaving an unhandled promise in Jest.
  jest.spyOn(promise, 'catch').mockImplementation((onRejected) => {
    const result = catchOpening(onRejected);
    void result.catch(rejected);
    return result;
  });

  await renderRouter(
    {
      index: function Home() {
        const [count, setCount] = useState(0);
        return (
          <>
            <Button
              title="Increment"
              accessibilityLabel="Increment"
              onPress={() => setCount(count + 1)}
            />
            <Redirect href="https://example.com/help" />
          </>
        );
      },
    },
    { wrapper: StrictMode }
  );

  const increment = screen.getByRole('button', { name: 'Increment' });
  const url = 'https://example.com/help';
  expect(openURL.mock.calls).toEqual([[url]]);
  await fireEvent.press(increment);
  expect(openURL.mock.calls).toEqual([[url]]);

  const error = new Error('No app can open this URL');
  await act(async () => {
    reject(error);
    await promise.catch(() => {});
  });
  expect(openURL.mock.calls).toEqual([[url]]);

  await fireEvent.press(increment);
  expect(openURL.mock.calls).toEqual([[url], [url]]);
  expect(rejected).toHaveBeenCalledWith(error);

  await fireEvent.press(increment);
  expect(openURL.mock.calls).toEqual([[url], [url]]);
});
