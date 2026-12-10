import { act, fireEvent, screen } from '@testing-library/react-native';
import { createContext, useContext, useState } from 'react';
import { Button, Text } from 'react-native';

import { router, Slot, useLocalSearchParams, useRouter } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { Tabs } from '../../layouts/Tabs';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it('reads ancestor path params and the leaf query together', async () => {
  await renderRouter(
    {
      'org/[org]/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
      'org/[org]/index': () => <Text>Organization home</Text>,
      'org/[org]/members/[member]': function Member() {
        const { org, member, tab } = useLocalSearchParams();
        return (
          <Text>
            Org {org}, member {member}, tab {tab ?? 'missing'}
          </Text>
        );
      },
    },
    { initialUrl: '/org/acme' }
  );

  expect(screen.getByText('Organization home')).toBeVisible();

  await act(() => router.push('/org/acme/members/ada?tab=notes'));
  expect(screen.getByText('Org acme, member ada, tab notes')).toBeVisible();

  await act(() => router.push('/org/acme/members/bea'));
  expect(screen.getByText('Org acme, member bea, tab missing')).toBeVisible();
  expect(
    screen.getByText('Org acme, member ada, tab notes', { includeHiddenElements: true })
  ).not.toBeVisible();
});

it('keeps the query local when a retained leaf rereads the hook', async () => {
  const RefreshContext = createContext('Before refresh');

  await renderRouter(
    {
      _layout: function Layout() {
        const [refresh, setRefresh] = useState('Before refresh');
        return (
          <RefreshContext.Provider value={refresh}>
            <Button title="Refresh visits" onPress={() => setRefresh('After refresh')} />
            <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />
          </RefreshContext.Provider>
        );
      },
      'items/[id]': function Item() {
        const { id, tab } = useLocalSearchParams();
        const refresh = useContext(RefreshContext);
        return (
          <Text>
            {refresh}: item {id}, tab {tab}
          </Text>
        );
      },
    },
    { initialUrl: '/items/42?tab=read' }
  );

  expect(screen.getByText('Before refresh: item 42, tab read')).toBeVisible();

  await act(() => router.push('/items/42?tab=edit'));
  expect(screen.getByText('Before refresh: item 42, tab edit')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Refresh visits$/i }));
  expect(screen.getByText('After refresh: item 42, tab edit')).toBeVisible();
  expect(
    screen.getByText('After refresh: item 42, tab read', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('After refresh: item 42, tab read')).toBeVisible();
});

it('keeps catch-all, repeated query, and fragment values local to their visit', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      '[fruit]/[shape]/[...veg?]': function Produce() {
        const { fruit, shape, veg, tag, '#': section } = useLocalSearchParams();
        return (
          <Text>
            {fruit} {shape}, vegetables {JSON.stringify(veg) ?? 'missing'}, tags{' '}
            {JSON.stringify(tag) ?? 'missing'}, section {section ?? 'missing'}
          </Text>
        );
      },
    },
    { initialUrl: '/apple/square' }
  );

  expect(
    screen.getByText('apple square, vegetables missing, tags missing, section missing')
  ).toBeVisible();

  await act(() => router.push('/pear/round/beet/root?tag=z&tag=a&tag=z#recipes'));
  expect(
    screen.getByText('pear round, vegetables ["beet","root"], tags ["z","a","z"], section recipes')
  ).toBeVisible();

  await act(() => router.push('/banana/circle/carrot?tag=z'));
  expect(
    screen.getByText('banana circle, vegetables ["carrot"], tags "z", section missing')
  ).toBeVisible();
  expect(
    screen.getByText(
      'pear round, vegetables ["beet","root"], tags ["z","a","z"], section recipes',
      {
        includeHiddenElements: true,
      }
    )
  ).not.toBeVisible();

  await act(() => router.back());
  expect(
    screen.getByText('pear round, vegetables ["beet","root"], tags ["z","a","z"], section recipes')
  ).toBeVisible();
});

it('reads the focused leaf through multiple nested layouts', async () => {
  await renderRouter(
    {
      'org/[org]/_layout': function OrgLayout() {
        const { org, project, tag } = useLocalSearchParams();
        return (
          <>
            <Text>
              Org layout: {org}, project {project ?? 'missing'}, tags{' '}
              {JSON.stringify(tag) ?? 'missing'}
            </Text>
            <Slot />
          </>
        );
      },
      'org/[org]/projects/_layout': function ProjectsLayout() {
        const { org, project, tag } = useLocalSearchParams();
        return (
          <>
            <Text>
              Projects layout: {org}, project {project ?? 'missing'}, tags{' '}
              {JSON.stringify(tag) ?? 'missing'}
            </Text>
            <Stack screenOptions={{ headerShown: false }} />
          </>
        );
      },
      'org/[org]/projects/[project]': function Project() {
        const { org, project, tag } = useLocalSearchParams();
        return (
          <Text>
            Project page: {org}, project {project}, tags {JSON.stringify(tag) ?? 'missing'}
          </Text>
        );
      },
    },
    { initialUrl: '/org/acme/projects/atlas?tag=a&tag=b' }
  );

  expect(screen.getByText('Org layout: acme, project atlas, tags ["a","b"]')).toBeVisible();
  expect(screen.getByText('Projects layout: acme, project atlas, tags ["a","b"]')).toBeVisible();
  expect(screen.getByText('Project page: acme, project atlas, tags ["a","b"]')).toBeVisible();

  await act(() => router.push('/org/acme/projects/orion'));
  expect(screen.getByText('Org layout: acme, project orion, tags missing')).toBeVisible();
  expect(screen.getByText('Projects layout: acme, project orion, tags missing')).toBeVisible();
  expect(screen.getByText('Project page: acme, project orion, tags missing')).toBeVisible();
  expect(
    screen.getByText('Project page: acme, project atlas, tags ["a","b"]', {
      includeHiddenElements: true,
    })
  ).not.toBeVisible();
});

// TODO: A layout gets its own path params and the params of its focused child, with no stale params.
it.skip('does not keep a path param in ancestor layouts when the focused leaf does not have it', async () => {
  await renderRouter(
    {
      'org/[org]/_layout': function OrgLayout() {
        const { org, project, tag } = useLocalSearchParams();
        return (
          <>
            <Text>
              Org layout: {org}, project {project ?? 'missing'}, tags{' '}
              {JSON.stringify(tag) ?? 'missing'}
            </Text>
            <Slot />
          </>
        );
      },
      'org/[org]/projects/_layout': function ProjectsLayout() {
        const { org, project, tag } = useLocalSearchParams();
        return (
          <>
            <Text>
              Projects layout: {org}, project {project ?? 'missing'}, tags{' '}
              {JSON.stringify(tag) ?? 'missing'}
            </Text>
            <Stack screenOptions={{ headerShown: false }} />
          </>
        );
      },
      'org/[org]/projects/index': () => <Text>Projects index</Text>,
      'org/[org]/projects/[project]': () => <Text>Project page</Text>,
    },
    { initialUrl: '/org/acme/projects/atlas?tag=a&tag=b' }
  );

  expect(screen.getByText('Org layout: acme, project atlas, tags ["a","b"]')).toBeVisible();
  expect(screen.getByText('Projects layout: acme, project atlas, tags ["a","b"]')).toBeVisible();

  await act(() => router.push('/org/acme/projects'));
  expect(screen.getByText('Projects index')).toBeVisible();
  expect(screen.getByText('Org layout: acme, project missing, tags missing')).toBeVisible();
  expect(screen.getByText('Projects layout: acme, project missing, tags missing')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Org layout: acme, project atlas, tags ["a","b"]')).toBeVisible();
  expect(screen.getByText('Projects layout: acme, project atlas, tags ["a","b"]')).toBeVisible();
});

it('tracks the focused query after replacement into a layout', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    'play/flag/[region]/_layout': function Layout() {
      const { region, onboarding, tag } = useLocalSearchParams();
      return (
        <>
          <Text>
            Layout {region}, onboarding {onboarding ?? 'missing'}, tags{' '}
            {JSON.stringify(tag) ?? 'missing'}
          </Text>
          <Slot />
        </>
      );
    },
    'play/flag/[region]/index': function Flag() {
      const { region, onboarding, tag } = useLocalSearchParams();
      return (
        <Text>
          Flag {region}, onboarding {onboarding ?? 'missing'}, tags{' '}
          {JSON.stringify(tag) ?? 'missing'}
        </Text>
      );
    },
  });

  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.replace('/play/flag/150?onboarding=1&tag=a&tag=b'));
  expect(screen.getByText('Layout 150, onboarding 1, tags ["a","b"]')).toBeVisible();
  expect(screen.getByText('Flag 150, onboarding 1, tags ["a","b"]')).toBeVisible();

  await act(() => router.setParams({ onboarding: 'step%202', tag: undefined }));
  expect(screen.getByText('Layout 150, onboarding step 2, tags missing')).toBeVisible();
  expect(screen.getByText('Flag 150, onboarding step 2, tags missing')).toBeVisible();

  await act(() => router.replace('/play/flag/150'));
  expect(screen.getByText('Layout 150, onboarding missing, tags missing')).toBeVisible();
  expect(screen.getByText('Flag 150, onboarding missing, tags missing')).toBeVisible();
});

it('keeps the query local to each retained layout instance', async () => {
  await renderRouter(
    {
      _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
      '[region]/_layout': function Layout() {
        const { region, onboarding } = useLocalSearchParams();
        return (
          <>
            <Text>
              Region {region}, onboarding {onboarding}
            </Text>
            <Slot />
          </>
        );
      },
      '[region]/index': function Flag() {
        const router = useRouter();
        return <Button title="Continue" onPress={() => router.setParams({ onboarding: '3' })} />;
      },
    },
    { initialUrl: '/150?onboarding=1' }
  );

  expect(screen.getByText('Region 150, onboarding 1')).toBeVisible();

  await act(() => router.push('/200?onboarding=2'));
  expect(screen.getByText('Region 200, onboarding 2')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Continue$/i }));
  expect(screen.getByText('Region 200, onboarding 3')).toBeVisible();
  expect(
    screen.getByText('Region 150, onboarding 1', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Region 150, onboarding 1')).toBeVisible();
});

it('reads the local query in a prepared layout before it opens', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      '[region]/_layout': function Layout() {
        const { region, onboarding } = useLocalSearchParams();
        return (
          <>
            <Text>
              Region {region}, onboarding {onboarding}
            </Text>
            <Slot />
          </>
        );
      },
      '[region]/index': () => <Text>Flag</Text>,
    },
    { initialUrl: '/150?onboarding=1' }
  );

  expect(screen.getByText('Region 150, onboarding 1')).toBeVisible();

  await act(() => router.prefetch('/200?onboarding=2'));
  expect(screen.getByText('Region 150, onboarding 1')).toBeVisible();
  expect(
    screen.getByText('Region 200, onboarding 2', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.push('/200?onboarding=2'));
  expect(screen.getByText('Region 200, onboarding 2')).toBeVisible();
  expect(
    screen.getByText('Region 150, onboarding 1', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Region 150, onboarding 1')).toBeVisible();
});

it('reads the query of the selected tab in its layout', async () => {
  await renderRouter(
    {
      '(tabs)/_layout': function Layout() {
        const { view } = useLocalSearchParams();
        return (
          <>
            <Text>Tabs layout: {view}</Text>
            <Tabs screenOptions={{ headerShown: false }}>
              <Tabs.Screen name="albums" />
              <Tabs.Screen name="songs" />
            </Tabs>
          </>
        );
      },
      '(tabs)/albums': function Albums() {
        return <Text>Albums: {useLocalSearchParams().view}</Text>;
      },
      '(tabs)/songs': function Songs() {
        return <Text>Songs: {useLocalSearchParams().view}</Text>;
      },
    },
    { initialUrl: '/albums?view=grid' }
  );

  expect(screen.getByText('Tabs layout: grid')).toBeVisible();
  expect(screen.getByText('Albums: grid')).toBeVisible();

  await act(() => router.navigate('/songs?view=list'));
  expect(screen.getByText('Tabs layout: list')).toBeVisible();
  expect(screen.getByText('Songs: list')).toBeVisible();
  expect(screen.getByText('Albums: grid', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.navigate('/albums?view=cover'));
  expect(screen.getByText('Tabs layout: cover')).toBeVisible();
  expect(screen.getByText('Albums: cover')).toBeVisible();
  expect(screen.getByText('Songs: list', { includeHiddenElements: true })).not.toBeVisible();
});

it('returns decoded scalar query values from a URL, a setter, and an object href', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: function Home() {
        return <Text>Query: {useLocalSearchParams().q}</Text>;
      },
    },
    { initialUrl: '/?q=%2Fhello%2Fworld%2F' }
  );

  expect(screen.getByText('Query: /hello/world/')).toBeVisible();

  await act(() => router.setParams({ q: '%2Fhello%2Fworld%2Fagain' }));
  expect(screen.getByText('Query: /hello/world/again')).toBeVisible();

  await act(() => router.push({ pathname: '/', params: { q: '%2Ffoo%2Fbar%2F' } }));
  expect(screen.getByText('Query: /foo/bar/')).toBeVisible();
  expect(
    screen.getByText('Query: /hello/world/again', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Query: /hello/world/again')).toBeVisible();
});

it('decodes repeated values individually and preserves an undecodable item', async () => {
  await renderRouter(
    {
      search: function Search() {
        return <Text>Tags: {JSON.stringify(useLocalSearchParams().tag)}</Text>;
      },
    },
    { initialUrl: '/search?tag=old' }
  );

  expect(screen.getByText('Tags: "old"')).toBeVisible();

  await act(() => router.setParams({ tag: ['a%20b', '%ZZ', 'c%2Fd'] }));
  expect(screen.getByText('Tags: ["a b","%ZZ","c/d"]')).toBeVisible();

  await act(() => router.setParams({ tag: ['%25'] }));
  expect(screen.getByText('Tags: ["%"]')).toBeVisible();
});

it('preserves an undecodable scalar query value', async () => {
  await renderRouter(
    {
      search: function Search() {
        return <Text>Query: {useLocalSearchParams().q}</Text>;
      },
    },
    { initialUrl: '/search?q=old' }
  );

  expect(screen.getByText('Query: old')).toBeVisible();

  await act(() => router.setParams({ q: '%ZZ' }));
  expect(screen.getByText('Query: %ZZ')).toBeVisible();

  await act(() => router.setParams({ q: 'a%20b' }));
  expect(screen.getByText('Query: a b')).toBeVisible();
});

it('returns numeric and boolean query updates as strings', async () => {
  await renderRouter(
    {
      search: function Search() {
        return <Text>Params: {JSON.stringify(useLocalSearchParams())}</Text>;
      },
    },
    { initialUrl: '/search' }
  );

  expect(screen.getByText('Params: {}')).toBeVisible();

  // JavaScript callers can supply booleans even though the setter type excludes them.
  await act(() => router.setParams({ q: 7, n: true as unknown as string }));
  expect(screen.getByText('Params: {"q":"7","n":"true"}')).toBeVisible();
});

// TODO(SDK 59): `setParams({ key: undefined })` removes the key from `useLocalSearchParams`.
it.skip('omits a cleared key from the returned object', async () => {
  await renderRouter(
    {
      search: function Search() {
        const params = useLocalSearchParams();
        return (
          <>
            <Text>Keys: {Object.keys(params).sort().join(', ')}</Text>
            <Text>Tags: {JSON.stringify(params.tag) ?? 'missing'}</Text>
          </>
        );
      },
    },
    { initialUrl: '/search?tag=b&tag=a&sort=name' }
  );

  expect(screen.getByText('Keys: sort, tag')).toBeVisible();
  expect(screen.getByText('Tags: ["b","a"]')).toBeVisible();

  await act(() => router.setParams({ tag: undefined }));
  expect(screen.getByText('Tags: missing')).toBeVisible();
  expect(screen.getByText('Keys: sort')).toBeVisible();

  await act(() => router.setParams({ tag: 'c' }));
  expect(screen.getByText('Keys: sort, tag')).toBeVisible();
  expect(screen.getByText('Tags: "c"')).toBeVisible();
});

it('passes null query values through without stringifying them', async () => {
  await renderRouter(
    {
      search: function Search() {
        return <Text>Query: {JSON.stringify(useLocalSearchParams().q)}</Text>;
      },
    },
    { initialUrl: '/search?q=old' }
  );

  expect(screen.getByText('Query: "old"')).toBeVisible();

  await act(() => router.setParams({ q: null }));
  expect(screen.getByText('Query: null')).toBeVisible();

  await act(() => router.setParams({ q: 'null' }));
  expect(screen.getByText('Query: "null"')).toBeVisible();

  await act(() => router.setParams({ q: 'new' }));
  expect(screen.getByText('Query: "new"')).toBeVisible();
});
