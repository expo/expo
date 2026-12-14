import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import {
  router,
  Slot,
  useGlobalSearchParams,
  useLocalSearchParams,
  useRouter,
} from '../../exports';
import { Stack } from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it('reads path and query parameters together for the selected route', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const params = useGlobalSearchParams();
      return (
        <>
          <Text>Home params: {JSON.stringify(params)}</Text>
          <Text>Home keys: [{Object.keys(params).sort().join(',')}]</Text>
        </>
      );
    },
    'profile/[user]': function Profile() {
      return <Text>Profile params: {JSON.stringify(useGlobalSearchParams())}</Text>;
    },
  });

  expect(screen.getByText('Home params: {}')).toBeVisible();
  expect(screen.getByText('Home keys: []')).toBeVisible();

  await act(() => router.push('/profile/ada?tab=overview'));
  expect(screen.getByText('Profile params: {"user":"ada","tab":"overview"}')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home params: {}')).toBeVisible();
  expect(screen.getByText('Home keys: []')).toBeVisible();
});

it('includes dynamic parameters owned by enclosing layouts', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => <Text>Home</Text>,
      '[id]/_layout': () => <Slot />,
      '[id]/index': function Item() {
        const params = useGlobalSearchParams();
        return (
          <Text>
            Item {params.id}, keys [{Object.keys(params).sort().join(',')}]
          </Text>
        );
      },
      '[id]/[fruit]/_layout': () => <Slot />,
      '[id]/[fruit]/index': function Fruit() {
        const { id, fruit, sort } = useGlobalSearchParams();
        return (
          <Text>
            Item {id}, fruit {fruit}, sort {sort}
          </Text>
        );
      },
    },
    { initialUrl: '/1' }
  );

  expect(screen.getByText('Item 1, keys [id]')).toBeVisible();

  await act(() => router.push('/2'));
  expect(screen.getByText('Item 2, keys [id]')).toBeVisible();

  await act(() => router.push('/3/apple?sort=name'));
  expect(screen.getByText('Item 3, fruit apple, sort name')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Item 2, keys [id]')).toBeVisible();
});

it('returns optional catch-all values as ordered arrays', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      '[fruit]/[shape]/[...veg?]': function Produce() {
        const params = useGlobalSearchParams();
        return (
          <>
            <Text>
              Produce {params.fruit}, shape {params.shape}
            </Text>
            <Text>Vegetables: {JSON.stringify(params.veg)}</Text>
            <Text>Keys: [{Object.keys(params).sort().join(',')}]</Text>
          </>
        );
      },
    },
    { initialUrl: '/apple/square' }
  );

  expect(screen.getByText('Produce apple, shape square')).toBeVisible();
  expect(screen.getByText('Keys: [fruit,shape]')).toBeVisible();

  await act(() => router.push('/banana/circle/carrot'));
  expect(screen.getByText('Produce banana, shape circle')).toBeVisible();
  expect(screen.getByText('Vegetables: ["carrot"]')).toBeVisible();

  await act(() => router.push('/plum/triangle/beetroot/carrot'));
  expect(screen.getByText('Produce plum, shape triangle')).toBeVisible();
  expect(screen.getByText('Vegetables: ["beetroot","carrot"]')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Vegetables: ["carrot"]')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Produce apple, shape square')).toBeVisible();
  expect(screen.getByText('Keys: [fruit,shape]')).toBeVisible();
});

it('updates a mounted background screen with the selected path parameters', async () => {
  await renderRouter(
    {
      _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
      'people/[name]': function Person() {
        const { name } = useLocalSearchParams();
        const params = useGlobalSearchParams();
        const [draft, setDraft] = useState('Draft empty');
        return (
          <>
            <Text>Person {name}</Text>
            <Text>Person observes {JSON.stringify(params)}</Text>
            <Text>{draft}</Text>
            <Button title="Save draft" onPress={() => setDraft('Draft saved')} />
          </>
        );
      },
      'teams/[team]': function Team() {
        return <Text>Team {useGlobalSearchParams().team}</Text>;
      },
    },
    { initialUrl: '/people/ada' }
  );

  expect(screen.getByText('Person ada')).toBeVisible();
  expect(screen.getByText('Person observes {"name":"ada"}')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Save draft$/i }));
  expect(screen.getByText('Draft saved')).toBeVisible();

  await act(() => router.push('/teams/blue'));
  expect(screen.getByText('Team blue')).toBeVisible();
  expect(screen.getByText('Person ada', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByText('Draft saved', { includeHiddenElements: true })).not.toBeVisible();
  expect(
    screen.getByText('Person observes {"team":"blue"}', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Person ada')).toBeVisible();
  expect(screen.getByText('Person observes {"name":"ada"}')).toBeVisible();
  expect(screen.getByText('Draft saved')).toBeVisible();
});

it('updates a background subscriber when only the active query changes', async () => {
  await renderRouter(
    {
      _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
      index: function Home() {
        return <Text>Home observes {useGlobalSearchParams().tab}</Text>;
      },
      search: function Search() {
        const { tab } = useGlobalSearchParams();
        const router = useRouter();
        return (
          <>
            <Text>Search tab {tab}</Text>
            <Button title="Show activity" onPress={() => router.setParams({ tab: 'activity' })} />
            <Button title="Show projects" onPress={() => router.setParams({ tab: 'projects' })} />
          </>
        );
      },
    },
    { initialUrl: '/?tab=home' }
  );

  expect(screen.getByText('Home observes home')).toBeVisible();

  await act(() => router.push('/search?tab=overview'));
  expect(screen.getByText('Search tab overview')).toBeVisible();
  expect(
    screen.getByText('Home observes overview', { includeHiddenElements: true })
  ).not.toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Show activity$/i }));
  expect(screen.getByText('Search tab activity')).toBeVisible();
  expect(
    screen.getByText('Home observes activity', { includeHiddenElements: true })
  ).not.toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Show projects$/i }));
  expect(screen.getByText('Search tab projects')).toBeVisible();
  expect(
    screen.getByText('Home observes projects', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home observes home')).toBeVisible();
});

it('exposes parameters from the selected descendant to the root layout', async () => {
  await renderRouter(
    {
      _layout: function Layout() {
        const { id, tab } = useGlobalSearchParams();
        return (
          <>
            <Text>
              Layout observes team {id}, tab {tab}
            </Text>
            <Stack screenOptions={{ headerShown: false }} />
          </>
        );
      },
      'team/[id]/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
      'team/[id]/index': () => <Text>Team summary</Text>,
      'team/[id]/reports': () => <Text>Team reports</Text>,
    },
    { initialUrl: '/team/42?tab=summary' }
  );

  expect(screen.getByText('Team summary')).toBeVisible();
  expect(screen.getByText('Layout observes team 42, tab summary')).toBeVisible();

  await act(() => router.push('/team/42/reports?tab=weekly'));
  expect(screen.getByText('Team reports')).toBeVisible();
  expect(screen.getByText('Layout observes team 42, tab weekly')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Team summary')).toBeVisible();
  expect(screen.getByText('Layout observes team 42, tab summary')).toBeVisible();
});

it('preserves the order and shape of repeated query values', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    search: function Search() {
      return <Text>Search tags: {JSON.stringify(useGlobalSearchParams().tag)}</Text>;
    },
  });

  await act(() => router.push('/search?tag=z&tag=z&tag=a'));
  expect(screen.getByText('Search tags: ["z","z","a"]')).toBeVisible();

  await act(() => router.push('/search?tag=one'));
  expect(screen.getByText('Search tags: "one"')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Search tags: ["z","z","a"]')).toBeVisible();
});

it('preserves an explicitly empty query value', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      search: function Search() {
        const params = useGlobalSearchParams();
        return (
          <>
            <Text>Search params: {JSON.stringify(params)}</Text>
            <Text>Search keys: [{Object.keys(params).sort().join(',')}]</Text>
          </>
        );
      },
    },
    { initialUrl: '/search?q=' }
  );

  expect(screen.getByText('Search params: {"q":""}')).toBeVisible();

  await act(() => router.push('/search'));
  expect(screen.getByText('Search params: {}')).toBeVisible();
  expect(screen.getByText('Search keys: []')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Search params: {"q":""}')).toBeVisible();
});

it('reports the active fragment under the hash key', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      guide: function Guide() {
        const { mode, '#': section } = useGlobalSearchParams();
        const router = useRouter();
        return (
          <>
            <Text>
              Guide mode {mode}, section {section}
            </Text>
            <Button title="Show details" onPress={() => router.setParams({ '#': 'details' })} />
          </>
        );
      },
      other: function Other() {
        const params = useGlobalSearchParams();
        return (
          <>
            <Text>Other params: {JSON.stringify(params)}</Text>
            <Text>Other keys: [{Object.keys(params).sort().join(',')}]</Text>
          </>
        );
      },
    },
    { initialUrl: '/guide?mode=read#intro' }
  );

  expect(screen.getByText('Guide mode read, section intro')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Show details$/i }));
  expect(screen.getByText('Guide mode read, section details')).toBeVisible();

  await act(() => router.push('/other?mode=read'));
  expect(screen.getByText('Other params: {"mode":"read"}')).toBeVisible();
  expect(screen.getByText('Other keys: [mode]')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Guide mode read, section details')).toBeVisible();
});

it('decodes encoded setter and object href values once', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: function Home() {
        const { test, tag } = useGlobalSearchParams();
        return (
          <>
            <Text>Home value: {test}</Text>
            <Text>Home tags: {JSON.stringify(tag)}</Text>
          </>
        );
      },
      other: function Other() {
        return <Text>Other value: {useGlobalSearchParams().test}</Text>;
      },
    },
    { initialUrl: '/?test=%2Fhello%2Fworld%2F' }
  );

  expect(screen.getByText('Home value: /hello/world/')).toBeVisible();

  await act(() => router.setParams({ test: '%2Fhello%2Fworld%2Fagain%252F' }));
  expect(screen.getByText('Home value: /hello/world/again%2F')).toBeVisible();

  await act(() => router.setParams({ tag: ['%2Fink', 'z'] }));
  expect(screen.getByText('Home tags: ["/ink","z"]')).toBeVisible();

  await act(() => router.push({ pathname: '/other', params: { test: '%2Ffoo%2Fbar%252F' } }));
  expect(screen.getByText('Other value: /foo/bar%2F')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home value: /hello/world/again%2F')).toBeVisible();
});

// TODO(SDK 59): `useGlobalSearchParams` returns numeric query values as strings, like `useLocalSearchParams`.
it.skip('exposes a numeric query update as a string', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    search: function Search() {
      return <Text>Search params: {JSON.stringify(useGlobalSearchParams())}</Text>;
    },
  });

  await act(() => router.push('/search?limit=5'));
  expect(screen.getByText('Search params: {"limit":"5"}')).toBeVisible();

  await act(() => router.setParams({ limit: 7 }));
  expect(screen.getByText('Search params: {"limit":"7"}')).toBeVisible();

  await act(() => router.push('/search?limit=7'));
  expect(screen.getByText('Search params: {"limit":"7"}')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Search params: {"limit":"7"}')).toBeVisible();
});

// TODO(SDK 59): `useGlobalSearchParams` returns numeric query values as strings, like `useLocalSearchParams`.
it.skip('exposes numeric entries in a repeated query update as strings', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    search: function Search() {
      return <Text>Search params: {JSON.stringify(useGlobalSearchParams())}</Text>;
    },
  });

  await act(() => router.push('/search?tag=ink&tag=2'));
  expect(screen.getByText('Search params: {"tag":["ink","2"]}')).toBeVisible();

  await act(() => router.setParams({ tag: ['ink', 7] }));
  expect(screen.getByText('Search params: {"tag":["ink","7"]}')).toBeVisible();

  await act(() => router.push('/search?tag=ink&tag=7'));
  expect(screen.getByText('Search params: {"tag":["ink","7"]}')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Search params: {"tag":["ink","7"]}')).toBeVisible();
});

// TODO(SDK 59): `setParams({ key: undefined })` removes the key from `useGlobalSearchParams`.
it.skip('removes a cleared query parameter from the result', async () => {
  await renderRouter(
    {
      search: function Search() {
        const params = useGlobalSearchParams();
        const router = useRouter();
        return (
          <>
            <Text>Search params: {JSON.stringify(params)}</Text>
            <Text>Search keys: [{Object.keys(params).sort().join(',')}]</Text>
            <Button title="Clear tag" onPress={() => router.setParams({ tag: undefined })} />
          </>
        );
      },
    },
    { initialUrl: '/search?q=books&tag=ink' }
  );

  expect(screen.getByText('Search keys: [q,tag]')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Clear tag$/i }));
  expect(screen.getByText('Search params: {"q":"books"}')).toBeVisible();
  expect(screen.getByText('Search keys: [q]')).toBeVisible();
});
