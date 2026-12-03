import { act, fireEvent, screen } from '@testing-library/react-native';
import { expectTypeOf } from 'expect-type';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { router, useLocalSearchParams, usePathname, useRouter, useSegments } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { Tabs } from '../../layouts/Tabs';
import { renderRouter } from '../../testing-library';
import { renderHookOnce } from './renderHook';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('returns an empty list for the root index', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      return <Text>Home segments {JSON.stringify(useSegments())}</Text>;
    },
    settings: function Settings() {
      return <Text>Settings segments {JSON.stringify(useSegments())}</Text>;
    },
  });

  expect(screen.getByText('Home segments []')).toBeVisible();

  await act(() => router.push('/settings'));
  expect(screen.getByText('Settings segments ["settings"]')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home segments []')).toBeVisible();
});

it('omits a terminal index and preserves an index directory', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'account/_layout': () => <Stack />,
    'account/index': function Account() {
      return <Text>Account segments {JSON.stringify(useSegments())}</Text>;
    },
    'account/index/preferences': function Preferences() {
      return <Text>Preferences segments {JSON.stringify(useSegments())}</Text>;
    },
  });

  await act(() => router.push('/account'));
  expect(screen.getByText('Account segments ["account"]')).toBeVisible();

  await act(() => router.push('/account/preferences'));
  expect(screen.getByText('Preferences segments ["account","index","preferences"]')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Account segments ["account"]')).toBeVisible();
});

it('keeps the dynamic file token as path values change', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'profile/[user]': function Profile() {
      const { user } = useLocalSearchParams();
      return (
        <>
          <Text>User {user}</Text>
          <Text>Profile segments {JSON.stringify(useSegments())}</Text>
        </>
      );
    },
  });

  await act(() => router.push('/profile/alice?user=bob'));
  expect(warn).toHaveBeenCalledWith(
    "Route '/profile/[user]' with param 'user' was specified both in the path and as a param, removing from path"
  );
  expect(screen.getByText('User alice')).toBeVisible();
  expect(screen.getByText('Profile segments ["profile","[user]"]')).toBeVisible();

  await act(() => router.push('/profile/bob'));
  expect(screen.getByText('User bob')).toBeVisible();
  expect(screen.getByText('Profile segments ["profile","[user]"]')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('User alice')).toBeVisible();
  expect(screen.getByText('Profile segments ["profile","[user]"]')).toBeVisible();
});

it('represents a catch-all file with one segment', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'docs/[...rest]': function Docs() {
      const { rest } = useLocalSearchParams<{ rest: string[] }>();
      return (
        <>
          <Text>Docs page {rest.join('/')}</Text>
          <Text>Docs segments {JSON.stringify(useSegments())}</Text>
        </>
      );
    },
  });

  await act(() => router.push('/docs/start/install'));
  expect(screen.getByText('Docs page start/install')).toBeVisible();
  expect(screen.getByText('Docs segments ["docs","[...rest]"]')).toBeVisible();

  await act(() => router.push('/docs/intro'));
  expect(screen.getByText('Docs page intro')).toBeVisible();
  expect(screen.getByText('Docs segments ["docs","[...rest]"]')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Docs page start/install')).toBeVisible();
  expect(screen.getByText('Docs segments ["docs","[...rest]"]')).toBeVisible();
});

it('keeps the selected group when two routes share a pathname', async () => {
  await renderRouter({
    _layout: function Layout() {
      return (
        <>
          <Text>Layout path {usePathname()}</Text>
          <Text>Layout segments {JSON.stringify(useSegments())}</Text>
          <Stack />
        </>
      );
    },
    index: () => <Text>Home</Text>,
    '(feed,search)/profile': () => <Text>Profile</Text>,
  });

  await act(() => router.push('/(feed)/profile'));
  expect(screen.getByText('Profile')).toBeVisible();
  expect(screen.getByText('Layout path /profile')).toBeVisible();
  expect(screen.getByText('Layout segments ["(feed)","profile"]')).toBeVisible();

  await act(() => router.push('/(search)/profile'));
  expect(screen.getByText('Profile')).toBeVisible();
  expect(screen.getByText('Layout path /profile')).toBeVisible();
  expect(screen.getByText('Layout segments ["(search)","profile"]')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Profile')).toBeVisible();
  expect(screen.getByText('Layout path /profile')).toBeVisible();
  expect(screen.getByText('Layout segments ["(feed)","profile"]')).toBeVisible();
});

it('ignores query updates on the selected file route', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    search: function Search() {
      const { tab } = useLocalSearchParams();
      const router = useRouter();
      return (
        <>
          <Text>Tab {tab}</Text>
          <Text>Search segments {JSON.stringify(useSegments())}</Text>
          <Button title="Show activity" onPress={() => router.setParams({ tab: 'activity' })} />
        </>
      );
    },
  });

  await act(() => router.push('/search?tab=overview'));
  expect(screen.getByText('Tab overview')).toBeVisible();
  expect(screen.getByText('Search segments ["search"]')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Show activity$/i }));
  expect(screen.getByText('Tab activity')).toBeVisible();
  expect(screen.getByText('Search segments ["search"]')).toBeVisible();
});

it('ignores fragment updates on the selected file route', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    guide: function Guide() {
      const { '#': section } = useLocalSearchParams();
      return (
        <>
          <Text>Section {section}</Text>
          <Text>Guide segments {JSON.stringify(useSegments())}</Text>
        </>
      );
    },
  });

  await act(() => router.push('/guide#install'));
  expect(screen.getByText('Section install')).toBeVisible();
  expect(screen.getByText('Guide segments ["guide"]')).toBeVisible();

  await act(() => router.replace('/guide#configure'));
  expect(screen.getByText('Section configure')).toBeVisible();
  expect(screen.getByText('Guide segments ["guide"]')).toBeVisible();
});

it('updates a persistent layout observer when going back to a nested index', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [draft, setDraft] = useState('Draft empty');
      return (
        <>
          <Text>Layout segments {JSON.stringify(useSegments())}</Text>
          <Text>{draft}</Text>
          <Button title="Save draft" onPress={() => setDraft('Draft saved')} />
          <Stack />
        </>
      );
    },
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="index" />
      </Tabs>
    ),
    '(tabs)/index': function Index() {
      return <Text>Tab segments {JSON.stringify(useSegments())}</Text>;
    },
    second: function Second() {
      return <Text>Second segments {JSON.stringify(useSegments())}</Text>;
    },
  });

  expect(screen.getByText('Tab segments ["(tabs)"]')).toBeVisible();
  expect(screen.getByText('Layout segments ["(tabs)"]')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Save draft$/i }));
  expect(screen.getByText('Draft saved')).toBeVisible();

  await act(() => router.push('/second'));
  expect(screen.getByText('Second segments ["second"]')).toBeVisible();
  expect(screen.getByText('Layout segments ["second"]')).toBeVisible();
  expect(screen.getByText('Draft saved')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Tab segments ["(tabs)"]')).toBeVisible();
  expect(screen.getByText('Layout segments ["(tabs)"]')).toBeVisible();
  expect(screen.getByText('Draft saved')).toBeVisible();

  await act(() => router.push('/second'));
  expect(screen.getByText('Second segments ["second"]')).toBeVisible();
  expect(screen.getByText('Layout segments ["second"]')).toBeVisible();
  expect(screen.getByText('Draft saved')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Tab segments ["(tabs)"]')).toBeVisible();
  expect(screen.getByText('Layout segments ["(tabs)"]')).toBeVisible();
  expect(screen.getByText('Draft saved')).toBeVisible();
});

it('reports the selected not-found file for an unmatched URL', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: function Home() {
        return <Text>Home segments {JSON.stringify(useSegments())}</Text>;
      },
      '+not-found': function NotFound() {
        return (
          <>
            <Text>Not found path {usePathname()}</Text>
            <Text>Not found segments {JSON.stringify(useSegments())}</Text>
          </>
        );
      },
    },
    { initialUrl: '/missing/first' }
  );

  expect(screen.getByText('Not found path /missing/first')).toBeVisible();
  expect(screen.getByText('Not found segments ["+not-found"]')).toBeVisible();

  await act(() => router.replace('/absent/second'));
  expect(screen.getByText('Not found path /absent/second')).toBeVisible();
  expect(screen.getByText('Not found segments ["+not-found"]')).toBeVisible();

  await act(() => router.replace('/'));
  expect(screen.getByText('Home segments []')).toBeVisible();
});

it('allows the default segments to be used as a string array', async () => {
  const segments = await renderHookOnce(() => useSegments());
  expectTypeOf(segments[0]).toEqualTypeOf<string>();
  expectTypeOf(segments).toExtend<string[]>();
});

it('accepts an explicit single-segment tuple', async () => {
  const segments = await renderHookOnce(() => useSegments<['alpha']>(), ['index', 'alpha'], {
    initialUrl: '/alpha',
  });
  expectTypeOf(segments[0]).toEqualTypeOf<'alpha'>();
});

it('maps a union of absolute route literals to the corresponding tuple union', async () => {
  const segments = await renderHookOnce(
    () => useSegments<'/a' | '/b' | '/b/c'>(),
    ['index', 'a', 'b', 'b/c'],
    { initialUrl: '/b/c' }
  );
  expectTypeOf(segments).toEqualTypeOf<['a'] | ['b'] | ['b', 'c']>();
});

it('preserves the group in a typed absolute route', async () => {
  const segments = await renderHookOnce(
    () => useSegments<'/(search)/profile'>(),
    ['index', '(search)/profile'],
    { initialUrl: '/(search)/profile' }
  );
  expectTypeOf(segments).toEqualTypeOf<['(search)', 'profile']>();
});

it('strips a query from a typed absolute route', async () => {
  const segments = await renderHookOnce(() => useSegments<'/a?tab=x'>(), ['index', 'a'], {
    initialUrl: '/a?tab=x',
  });
  expectTypeOf(segments).toEqualTypeOf<['a']>();
});

it('strips a fragment from a typed absolute route', async () => {
  const segments = await renderHookOnce(() => useSegments<'/b/c#part'>(), ['index', 'b/c'], {
    initialUrl: '/b/c#part',
  });
  expectTypeOf(segments).toEqualTypeOf<['b', 'c']>();
});
