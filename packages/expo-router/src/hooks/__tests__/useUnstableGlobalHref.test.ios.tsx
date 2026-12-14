import { act, fireEvent, screen } from '@testing-library/react-native';
import { Button, Text } from 'react-native';

import { router, useLocalSearchParams, useRouter, useUnstableGlobalHref } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  delete process.env.EXPO_BASE_URL;
  jest.useRealTimers();
});

it('resolves ancestor and leaf parameters into the href pathname', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'teams/[team]/_layout': () => <Stack />,
      'teams/[team]/members/[id]': function Member() {
        return <Text>{useUnstableGlobalHref()}</Text>;
      },
    },
    { initialUrl: '/teams/red/members/42?tab=activity' }
  );

  expect(screen.getByText('/teams/red/members/42?tab=activity')).toBeVisible();

  await act(() => router.push('/teams/red/members/7?tab=history'));
  expect(screen.getByText('/teams/red/members/7?tab=history')).toBeVisible();
});

it('uses the public href of a grouped index route', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(main)/library/index': function Library() {
        return <Text>{useUnstableGlobalHref()}</Text>;
      },
      '(main)/library/info': function Info() {
        return <Text>{useUnstableGlobalHref()}</Text>;
      },
    },
    { initialUrl: '/library?view=grid' }
  );

  expect(screen.getByText('/library?view=grid')).toBeVisible();

  await act(() => router.push('/library/info'));
  expect(screen.getByText('/library/info')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('/library?view=grid')).toBeVisible();
});

it('gives a covered screen the focused screen href', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: function Home() {
        return <Text>Home href {useUnstableGlobalHref()}</Text>;
      },
      details: function Details() {
        return <Text>Details href {useUnstableGlobalHref()}</Text>;
      },
    },
    { initialUrl: '/?mode=read' }
  );

  expect(screen.getByText('Home href /?mode=read')).toBeVisible();

  await act(() => router.push('/details?mode=read'));
  expect(screen.getByText('Details href /details?mode=read')).toBeVisible();
  expect(
    screen.getByText('Home href /details?mode=read', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home href /?mode=read')).toBeVisible();
});

it('updates the href in a persistent layout when only the query changes', async () => {
  await renderRouter(
    {
      _layout: function Layout() {
        return (
          <>
            <Text>{useUnstableGlobalHref()}</Text>
            <Stack />
          </>
        );
      },
      index: () => <Text>Home</Text>,
      search: function Search() {
        const router = useRouter();
        return <Button title="Update search" onPress={() => router.setParams({ q: 'next' })} />;
      },
    },
    { initialUrl: '/search?q=first' }
  );

  expect(screen.getByText('/search?q=first')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Update search' }));
  expect(screen.getByRole('button', { name: 'Update search' })).toBeVisible();
  expect(screen.getByText('/search?q=next')).toBeVisible();
});

it('uses the current fragment and restores the previous fragment on back', async () => {
  await renderRouter(
    {
      _layout: function Layout() {
        return (
          <>
            <Text>{useUnstableGlobalHref()}</Text>
            <Stack />
          </>
        );
      },
      guide: () => <Text>Guide</Text>,
      about: () => <Text>About</Text>,
    },
    { initialUrl: '/guide?mode=compact#examples' }
  );

  expect(screen.getByText('Guide')).toBeVisible();
  expect(screen.getByText('/guide?mode=compact#examples')).toBeVisible();

  await act(() => router.push('/about#intro'));
  expect(screen.getByText('About')).toBeVisible();
  expect(screen.getByText('/about#intro')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Guide')).toBeVisible();
  expect(screen.getByText('/guide?mode=compact#examples')).toBeVisible();
});

it('includes the configured hosting prefix once after load and navigation', async () => {
  process.env.EXPO_BASE_URL = '/portal';

  await renderRouter(
    {
      _layout: () => <Stack />,
      profile: function Profile() {
        return <Text>{useUnstableGlobalHref()}</Text>;
      },
      settings: function Settings() {
        return <Text>{useUnstableGlobalHref()}</Text>;
      },
    },
    { initialUrl: 'https://example.test/portal/profile?tab=activity' }
  );

  expect(screen.getByText('/portal/profile?tab=activity')).toBeVisible();

  await act(() => router.push('/settings?tab=privacy'));
  expect(screen.getByText('/portal/settings?tab=privacy')).toBeVisible();
});

// TODO: Keep `%2F` encoded inside one dynamic segment.
it.skip('preserves an escaped slash inside one dynamic href segment', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'users/[id]': function User() {
        const { id } = useLocalSearchParams();
        const href = useUnstableGlobalHref();
        const router = useRouter();
        return (
          <>
            <Text>User {id}</Text>
            <Text>{href}</Text>
            <Button title="Open again" onPress={() => router.push(href)} />
          </>
        );
      },
      'users/a/b': () => <Text>Split path</Text>,
    },
    { initialUrl: '/users/a%2Fb?tab=activity' }
  );

  expect(screen.getByText('User a/b')).toBeVisible();
  expect(screen.getByText('/users/a%2Fb?tab=activity')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Open again' }));
  expect(screen.getByText('User a/b')).toBeVisible();
});

it('keeps the requested path and query on an unmatched screen', async () => {
  await renderRouter(
    {
      _layout: function Layout() {
        return (
          <>
            <Text>{useUnstableGlobalHref()}</Text>
            <Stack />
          </>
        );
      },
      index: () => <Text>Home</Text>,
      '+not-found': () => <Text>Page not found</Text>,
    },
    { initialUrl: '/missing/page?x=1' }
  );

  expect(screen.getByText('Page not found')).toBeVisible();
  expect(screen.getByText('/missing/page?x=1')).toBeVisible();

  await act(() => router.push('/'));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('/')).toBeVisible();
});
