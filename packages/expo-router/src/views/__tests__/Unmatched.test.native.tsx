import { act, fireEvent, screen } from '@testing-library/react-native';
import Constants from 'expo-constants';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';

import { Unmatched, router, useLocalSearchParams, useUnstableGlobalHref } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { Tabs } from '../../layouts/Tabs';
import { Link } from '../../link/Link';
import { renderRouter } from '../../testing-library';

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

it('shows the default screen for an unknown launch URL', async () => {
  await renderRouter({ index: () => <Text>Home</Text> }, { initialUrl: '/404' });

  expect(screen.getByText('Unmatched Route')).toBeVisible();
  expect(screen.getByText('Page could not be found.')).toBeVisible();
  expect(screen.getByText('yourscheme:///404')).toBeVisible();
});

it('hides the sitemap link and separator when sitemap generation is disabled and no app sitemap exists', async () => {
  jest.spyOn(Constants, 'expoConfig', 'get').mockReturnValue({
    name: 'Test',
    slug: 'test',
    extra: { router: { sitemap: false } },
  });

  await renderRouter({ index: () => <Text>Home</Text> }, { initialUrl: '/missing' });

  expect(screen.getByText('Unmatched Route')).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Sitemap' })).toBeNull();
  expect(screen.queryByText('•')).toBeNull();
});

it('keeps the requested URL after pressing it on the cold-start 404 and replaces it on Back', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
    },
    { initialUrl: '/missing/leaf' }
  );

  expect(screen.getByText('Unmatched Route')).toBeVisible();
  await act(async () => {
    await fireEvent.press(screen.getByRole('link', { name: 'yourscheme:///missing/leaf' }));
  });
  expect(screen.getByRole('link', { name: 'yourscheme:///missing/leaf' })).toBeVisible();
  await act(async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it.skip('returns from the generated 404 to the same previous visit', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: function Details() {
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>{draft}</Text>
          <Pressable role="button" onPress={() => setDraft('Saved draft')}>
            <Text>Save draft</Text>
          </Pressable>
          <Link href="/missing/leaf" push>
            Open missing page
          </Link>
        </>
      );
    },
  });

  await act(() => router.push('/details'));
  await fireEvent.press(screen.getByRole('button', { name: 'Save draft' }));
  expect(screen.getByText('Saved draft')).toBeVisible();

  await act(async () => {
    await fireEvent.press(screen.getByText('Open missing page'));
  });
  expect(screen.getByText('Unmatched Route')).toBeVisible();
  await act(async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
  });

  expect(screen.getByText('Saved draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('shows the requested URL after pushing the generated 404', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.push('/missing/leaf'));

  expect(screen.getByText('Unmatched Route')).toBeVisible();
  expect(screen.getByText('yourscheme:///missing/leaf')).toBeVisible();
});

it('replaces the app Stack 404 when its requested URL link is pressed', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
    '+not-found': Unmatched,
  });

  await act(() => router.push('/details'));
  await act(() => router.push('/missing/leaf'));
  expect(screen.getByText('Unmatched Route')).toBeVisible();
  await act(async () => {
    await fireEvent.press(screen.getByRole('link', { name: 'yourscheme:///missing/leaf' }));
  });

  expect(screen.getByText('Unmatched Route')).toBeVisible();
  await act(async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
  });
  expect(screen.getByText('Details')).toBeVisible();
});

it('returns from an app Stack 404 to the same previous visit', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: function Details() {
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>{draft}</Text>
          <Pressable role="button" onPress={() => setDraft('Saved draft')}>
            <Text>Save draft</Text>
          </Pressable>
          <Link href="/missing/leaf" push>
            Open missing page
          </Link>
        </>
      );
    },
    '+not-found': Unmatched,
  });

  await act(() => router.push('/details'));
  await fireEvent.press(screen.getByRole('button', { name: 'Save draft' }));
  expect(screen.getByText('Saved draft')).toBeVisible();

  await act(async () => {
    await fireEvent.press(screen.getByText('Open missing page'));
  });
  expect(screen.getByText('Unmatched Route')).toBeVisible();
  await act(async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
  });

  expect(screen.getByText('Saved draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('sets the app Stack title when the public Unmatched export is the custom fallback', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Stack screenOptions={{ header: ({ options }) => <Text>{options.title}</Text> }}>
          <Stack.Screen name="index" options={{ title: 'Home title' }} />
        </Stack>
      ),
      index: () => <Text>Home</Text>,
      '+not-found': Unmatched,
    },
    { initialUrl: '/missing' }
  );

  expect(screen.getByText('Not Found')).toBeVisible();
  expect(screen.getByText('Unmatched Route')).toBeVisible();
  expect(screen.getByText('Page could not be found.')).toBeVisible();
  await act(async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
  });

  expect(screen.getByText('Home title')).toBeVisible();
  expect(screen.getByText('Home')).toBeVisible();
});

it('replaces the app Stack 404 with Sitemap', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
    '+not-found': Unmatched,
    _sitemap: () => <Text>App sitemap</Text>,
  });

  await act(() => router.push('/details'));
  await act(() => router.push('/missing/leaf'));
  expect(screen.getByText('Unmatched Route')).toBeVisible();
  await act(async () => {
    await fireEvent.press(screen.getByText('Sitemap'));
  });

  expect(screen.getByText('App sitemap')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Details')).toBeVisible();
});

it('chooses the deepest matching nested fallback and gives precedence to a matching static page', async () => {
  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      '+not-found': () => <Text>Root fallback</Text>,
      'docs/+not-found': () => <Text>Docs fallback</Text>,
      'docs/sdk/+not-found': () => <Text>SDK fallback</Text>,
      'docs/sdk/overview': () => <Text>SDK overview</Text>,
    },
    { initialUrl: '/docs/sdk/missing/leaf' }
  );

  expect(screen.getByText('SDK fallback')).toBeVisible();
  await act(() => router.push('/docs/sdk/overview'));
  expect(screen.getByText('SDK overview')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('SDK fallback')).toBeVisible();
});

it('chooses ancestor and root fallbacks at URL segment boundaries', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    '+not-found': () => <Text>Root fallback</Text>,
    'docs/+not-found': () => <Text>Docs fallback</Text>,
    'docs/sdk/+not-found': () => <Text>SDK fallback</Text>,
  });

  await act(() => router.push('/docs/sdk-tools/missing'));
  expect(screen.getByText('Docs fallback')).toBeVisible();
  await act(() => router.push('/docs-extra/sdk/missing'));
  expect(screen.getByText('Root fallback')).toBeVisible();
});

it('keeps the generated root fallback when the app has only a nested fallback', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    'docs/+not-found': () => <Text>Docs fallback</Text>,
  });

  await act(() => router.push('/docs/missing'));
  expect(screen.getByText('Docs fallback')).toBeVisible();
  await act(() => router.push('/docs-extra/missing'));
  expect(screen.getByText('Unmatched Route')).toBeVisible();
});

it('passes the unmatched suffix and query to the selected fallback', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    '+not-found': function RootFallback() {
      const { 'not-found': suffix, test } = useLocalSearchParams();
      const href = useUnstableGlobalHref();
      return (
        <>
          <Text>
            Root suffix: {JSON.stringify(suffix)}. Query: {test ?? 'none'}
          </Text>
          <Text>{href}</Text>
        </>
      );
    },
    'docs/+not-found': function DocsFallback() {
      const { 'not-found': suffix, test } = useLocalSearchParams();
      const href = useUnstableGlobalHref();
      return (
        <>
          <Text>
            Docs suffix: {JSON.stringify(suffix)}. Query: {test}
          </Text>
          <Text>{href}</Text>
        </>
      );
    },
  });

  await act(() => router.push('/missing'));
  expect(screen.getByText('Root suffix: ["missing"]. Query: none')).toBeVisible();
  expect(screen.getByText('/missing')).toBeVisible();

  await act(() => router.push('/missing/leaf?test=true'));
  expect(screen.getByText('Root suffix: ["missing","leaf"]. Query: true')).toBeVisible();
  expect(screen.getByText('/missing/leaf?test=true')).toBeVisible();

  await act(() => router.push('/docs/missing?test=true'));
  expect(screen.getByText('Docs suffix: ["missing"]. Query: true')).toBeVisible();
  expect(screen.getByText('/docs/missing?test=true')).toBeVisible();

  await act(() => router.push('/docs/missing/leaf?test=true'));
  expect(screen.getByText('Docs suffix: ["missing","leaf"]. Query: true')).toBeVisible();
  expect(screen.getByText('/docs/missing/leaf?test=true')).toBeVisible();
});

it('passes the dynamic parent and unmatched suffix as separate params', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    'org/[team]/+not-found': function TeamFallback() {
      const { team, 'not-found': suffix } = useLocalSearchParams();
      return (
        <Text>
          Team: {team}. Suffix: {JSON.stringify(suffix)}
        </Text>
      );
    },
  });

  await act(() => router.push('/org/blue/x/y'));
  expect(screen.getByText('Team: blue. Suffix: ["x","y"]')).toBeVisible();
});

it('prefers a matching dynamic route to the fallback', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    '[slug]': () => <Text>Manual</Text>,
    '+not-found': () => <Text>Root fallback</Text>,
  });

  await act(() => router.push('/manual'));
  expect(screen.getByText('Manual')).toBeVisible();
  await act(() => router.push('/manual/missing'));
  expect(screen.getByText('Root fallback')).toBeVisible();
});

it('prefers a matching catch-all to the fallback in the same scope', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    '[...slug]': () => <Text>Manual pages</Text>,
    '+not-found': () => <Text>Root fallback</Text>,
  });

  await act(() => router.push('/manual'));
  expect(screen.getByText('Manual pages')).toBeVisible();
  expect(screen.queryByText('Root fallback')).toBeNull();
  await act(() => router.push('/manual/install'));
  expect(screen.getByText('Manual pages')).toBeVisible();
  expect(screen.queryByText('Root fallback')).toBeNull();
});

it('uses Stack screen configuration on a nested 404', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => <Text>Home</Text>,
      'docs/_layout': () => (
        <Stack>
          <Stack.Screen
            name="+not-found"
            options={{
              title: 'Docs page missing',
              header: ({ options }) => <Text>{options.title}</Text>,
            }}
          />
        </Stack>
      ),
      'docs/index': () => <Text>Docs index</Text>,
      'docs/+not-found': () => <Text>Docs fallback</Text>,
    },
    { initialUrl: '/docs' }
  );

  await act(() => router.push('/docs/missing'));
  expect(screen.getByText('Docs fallback')).toBeVisible();
  expect(screen.getByText('Docs page missing')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Docs index')).toBeVisible();
});

it('renders an undeclared Tabs 404 without tab controls and restores them on recovery', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
        <Tabs.Screen name="settings" options={{ tabBarButtonTestID: 'settings-tab' }} />
      </Tabs>
    ),
    index: () => <Text>Home page</Text>,
    settings: () => <Text>Settings page</Text>,
    '+not-found': () => <Link href="/">Return home</Link>,
  });

  expect(screen.getByTestId('home-tab')).toBeSelected();
  await act(() => router.push('/missing'));
  expect(screen.getByText('Return home')).toBeVisible();
  expect(screen.queryByTestId('home-tab')).toBeNull();
  expect(screen.queryByTestId('settings-tab')).toBeNull();

  await act(async () => {
    await fireEvent.press(screen.getByText('Return home'));
  });
  expect(screen.getByText('Home page')).toBeVisible();
  expect(screen.getByTestId('home-tab')).toBeSelected();
  await act(async () => {
    await fireEvent.press(screen.getByTestId('settings-tab'));
  });
  expect(screen.getByText('Settings page')).toBeVisible();
});

it('selects the configured tab control for an explicitly declared Tabs 404', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
        <Tabs.Screen name="+not-found" options={{ tabBarButtonTestID: 'not-found-tab' }} />
      </Tabs>
    ),
    index: () => <Text>Home page</Text>,
    '+not-found': () => <Text>Missing page</Text>,
  });

  await act(() => router.push('/missing'));
  expect(screen.getByText('Missing page')).toBeVisible();
  expect(screen.getByTestId('not-found-tab')).toBeSelected();
  await act(async () => {
    await fireEvent.press(screen.getByTestId('home-tab'));
  });
  expect(screen.getByText('Home page')).toBeVisible();
  expect(screen.getByTestId('home-tab')).toBeSelected();
});

it('keeps a prefetched 404 mounted and hidden until link activation', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/missing" prefetch>
          Open missing page
        </Link>
      </>
    ),
    '+not-found': Unmatched,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Unmatched Route', { includeHiddenElements: true })).not.toBeVisible();
  await act(async () => {
    await fireEvent.press(screen.getByText('Open missing page'));
  });

  expect(screen.getByText('Unmatched Route')).toBeVisible();
  expect(screen.getByText('yourscheme:///missing')).toBeVisible();
  await act(async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
  });
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Open missing page')).toBeVisible();
});

it('shows the requested URL after activating a prefetched link to the generated 404', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/missing/leaf" prefetch>
        Open missing page
      </Link>
    ),
  });

  expect(screen.getByText('Open missing page')).toBeVisible();
  await act(async () => {
    await fireEvent.press(screen.getByText('Open missing page'));
  });

  expect(screen.getByText('Unmatched Route')).toBeVisible();
  expect(screen.getByText('yourscheme:///missing/leaf')).toBeVisible();
});
