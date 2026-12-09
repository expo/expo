import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { router, useLocalSearchParams, usePathname, useRouter } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { Tabs } from '../../layouts/Tabs';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('omits route group names from the pathname', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(staff)/reports': function Reports() {
        return <Text>Reports path {usePathname()}</Text>;
      },
      '(staff)/overview': function Overview() {
        return <Text>Overview path {usePathname()}</Text>;
      },
    },
    { initialUrl: '/reports' }
  );

  expect(screen.getByText('Reports path /reports')).toBeVisible();

  await act(() => router.push('/(staff)/overview'));
  expect(screen.getByText('Overview path /overview')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Reports path /reports')).toBeVisible();
});

it('uses the directory pathname for an explicitly selected nested index', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="inner" />
      </Tabs>
    ),
    index: function Home() {
      return <Text>Home path {usePathname()}</Text>;
    },
    'inner/_layout': {
      unstable_settings: { initialRouteName: 'a' },
      default: () => <Stack />,
    },
    'inner/index': function InnerIndex() {
      return <Text>Inner index path {usePathname()}</Text>;
    },
    'inner/a': function InnerA() {
      return <Text>Inner A path {usePathname()}</Text>;
    },
  });

  expect(screen.getByText('Home path /')).toBeVisible();

  await act(() => router.push('/inner'));
  expect(screen.getByText('Inner index path /inner')).toBeVisible();

  await act(() => router.push('/inner/a'));
  expect(screen.getByText('Inner A path /inner/a')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Inner index path /inner')).toBeVisible();
});

it('substitutes a dynamic route segment', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      'users/[id]': function User() {
        return <Text>User path {usePathname()}</Text>;
      },
    },
    { initialUrl: '/users/42' }
  );

  expect(screen.getByText('User path /users/42')).toBeVisible();

  await act(() => router.push('/users/7'));
  expect(screen.getByText('User path /users/7')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('User path /users/42')).toBeVisible();
});

it('omits an absent optional catch-all', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '[fruit]/[shape]/[...veg?]': function Produce() {
        return <Text>Path {usePathname()}</Text>;
      },
    },
    { initialUrl: '/apple/square' }
  );

  expect(screen.getByText('Path /apple/square')).toBeVisible();

  await act(() => router.push('/apple/square/carrot'));
  expect(screen.getByText('Path /apple/square/carrot')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Path /apple/square')).toBeVisible();
});

it('keeps the order of every catch-all segment', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'docs/[...parts]': function Docs() {
        return <Text>Path {usePathname()}</Text>;
      },
    },
    { initialUrl: '/docs/guide' }
  );

  expect(screen.getByText('Path /docs/guide')).toBeVisible();

  await act(() => router.push('/docs/guide/install'));
  expect(screen.getByText('Path /docs/guide/install')).toBeVisible();

  await act(() => router.push('/docs/guide/install/linux'));
  expect(screen.getByText('Path /docs/guide/install/linux')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Path /docs/guide/install')).toBeVisible();
});

it('excludes search parameters from the pathname', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      return <Text>Home path {usePathname()}</Text>;
    },
    search: function Search() {
      const { q } = useLocalSearchParams();
      const router = useRouter();
      return (
        <>
          <Text>Path {usePathname()}</Text>
          <Text>Query {q}</Text>
          <Button title="Search for maps" onPress={() => router.setParams({ q: 'maps' })} />
        </>
      );
    },
  });

  await act(() => router.push('/search?q=books&sort=title'));
  expect(screen.getByText('Path /search')).toBeVisible();
  expect(screen.getByText('Query books')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Search for maps$/i }));
  expect(screen.getByText('Query maps')).toBeVisible();
  expect(screen.getByText('Path /search')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home path /')).toBeVisible();
});

it('excludes a fragment from the pathname', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      return <Text>Home path {usePathname()}</Text>;
    },
    guide: function Guide() {
      const { '#': section } = useLocalSearchParams();
      const router = useRouter();
      return (
        <>
          <Text>Path {usePathname()}</Text>
          <Text>Section {section}</Text>
          <Button title="Show examples" onPress={() => router.setParams({ '#': 'examples' })} />
        </>
      );
    },
  });

  await act(() => router.push('/guide#install'));
  expect(screen.getByText('Path /guide')).toBeVisible();
  expect(screen.getByText('Section install')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Show examples$/i }));
  expect(screen.getByText('Section examples')).toBeVisible();
  expect(screen.getByText('Path /guide')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home path /')).toBeVisible();
});

it('updates the pathname in a mounted root layout', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [marker, setMarker] = useState('Draft empty');
      return (
        <>
          <Text>Layout path {usePathname()}</Text>
          <Text>{marker}</Text>
          <Button title="Save draft" onPress={() => setMarker('Draft saved')} />
          <Stack />
        </>
      );
    },
    index: () => <Text>Home</Text>,
    about: () => <Text>About</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Layout path /')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Save draft$/i }));
  expect(screen.getByText('Draft saved')).toBeVisible();

  await act(() => router.push('/about'));
  expect(screen.getByText('About')).toBeVisible();
  expect(screen.getByText('Layout path /about')).toBeVisible();
  expect(screen.getByText('Draft saved')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Layout path /')).toBeVisible();
  expect(screen.getByText('Draft saved')).toBeVisible();
});

it('gives a covered screen the selected pathname', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      return <Text>Home observer {usePathname()}</Text>;
    },
    details: () => <Text>Details</Text>,
    other: () => <Text>Other</Text>,
  });

  expect(screen.getByText('Home observer /')).toBeVisible();

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  expect(
    screen.getByText('Home observer /details', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.push('/other'));
  expect(screen.getByText('Other')).toBeVisible();
  expect(
    screen.getByText('Home observer /other', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Details')).toBeVisible();
  expect(
    screen.getByText('Home observer /details', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home observer /')).toBeVisible();
});

it('reads the selected child on the first press of a nested tab', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
        <Tabs.Screen name="inner" options={{ tabBarButtonTestID: 'inner-tab' }} />
      </Tabs>
    ),
    index: function Home() {
      return <Text>Home path {usePathname()}</Text>;
    },
    'inner/_layout': {
      unstable_settings: { initialRouteName: 'a' },
      default: () => <Stack />,
    },
    'inner/index': function InnerIndex() {
      return <Text>Inner index path {usePathname()}</Text>;
    },
    'inner/a': function InnerA() {
      return <Text>Inner A path {usePathname()}</Text>;
    },
  });

  expect(screen.getByText('Home path /')).toBeVisible();

  await fireEvent.press(screen.getByTestId('inner-tab'));
  expect(screen.getByText('Inner A path /inner/a')).toBeVisible();

  await fireEvent.press(screen.getByTestId('home-tab'));
  expect(screen.getByText('Home path /')).toBeVisible();

  await fireEvent.press(screen.getByTestId('inner-tab'));
  expect(screen.getByText('Inner A path /inner/a')).toBeVisible();
});

it('keeps the hosted base prefix out of the app pathname', async () => {
  jest.replaceProperty(process, 'env', { ...process.env, EXPO_BASE_URL: '/one/two' });

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: function Home() {
        return <Text>Home path {usePathname()}</Text>;
      },
      profile: function Profile() {
        return <Text>Profile path {usePathname()}</Text>;
      },
    },
    { initialUrl: '/one/two/profile' }
  );

  expect(screen.getByText('Profile path /profile')).toBeVisible();

  await act(() => router.push('/'));
  expect(screen.getByText('Home path /')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Profile path /profile')).toBeVisible();
});

it('decodes characters in a dynamic segment', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      'users/[id]': function User() {
        return <Text>Path {usePathname()}</Text>;
      },
    },
    { initialUrl: '/users/Jane%20Doe' }
  );

  expect(screen.getByText('Path /users/Jane Doe')).toBeVisible();

  await act(() => router.push('/users/start%23end?tab=one#bio'));
  expect(screen.getByText('Path /users/start#end')).toBeVisible();

  await act(() => router.push('/users/start%3Fend?tab=one#bio'));
  expect(screen.getByText('Path /users/start?end')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Path /users/start#end')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Path /users/Jane Doe')).toBeVisible();
});

// TODO: `usePathname()` excludes the search and the fragment on the generated 404 screen.
it.skip('excludes search and fragment from the built-in unmatched pathname', async () => {
  await renderRouter(
    {
      index: function Home() {
        return <Text>Home path {usePathname()}</Text>;
      },
    },
    { initialUrl: '/missing/leaf?q=books#install' }
  );

  const unmatched = screen.getByTestId('expo-router-unmatched');
  expect(unmatched).toBeVisible();
  const url = within(unmatched).getByText(/^yourscheme:\/\//);
  expect(url).toBeVisible();
  expect(url).toHaveTextContent('yourscheme:///missing/leaf');

  await fireEvent.press(within(unmatched).getByRole('button', { name: 'Go back' }));
  expect(screen.getByText('Home path /')).toBeVisible();
});

it('excludes search and fragment from an app-defined nested unmatched pathname', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: function Home() {
        return <Text>Home path {usePathname()}</Text>;
      },
      'missing/+not-found': function NotFound() {
        return <Text>Not found path {usePathname()}</Text>;
      },
    },
    { initialUrl: '/missing/leaf?q=books#install' }
  );

  expect(screen.getByText('Not found path /missing/leaf')).toBeVisible();

  await act(() => router.push('/'));
  expect(screen.getByText('Home path /')).toBeVisible();
});

it('substitutes the path parameter from an object href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    '[id]': function User() {
      return <Text>Path {usePathname()}</Text>;
    },
  });

  await act(() => router.push({ pathname: '/[id]', params: { id: 'normal' } }));
  expect(screen.getByText('Path /normal')).toBeVisible();

  await act(() => router.push({ pathname: '/[id]', params: { id: 'other' } }));
  expect(screen.getByText('Path /other')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Path /normal')).toBeVisible();
});

it('updates the pathname when setParams changes a path parameter', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      return <Text>Home path {usePathname()}</Text>;
    },
    'users/[id]': function User() {
      const router = useRouter();
      return (
        <>
          <Text>User path {usePathname()}</Text>
          <Button title="Show user 7" onPress={() => router.setParams({ id: '7' })} />
        </>
      );
    },
  });

  await act(() => router.push('/users/42'));
  expect(screen.getByText('User path /users/42')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Show user 7$/i }));
  expect(screen.getByText('User path /users/7')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home path /')).toBeVisible();
});
