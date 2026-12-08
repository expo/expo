import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import { _emitGlobalEvent } from 'expo/dom/global';
import { Suspense, use, useCallback, useState } from 'react';
import { Button, Text } from 'react-native';

import { useLocalSearchParams, usePathname, useRouter } from '../hooks';
import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import { Tabs } from '../layouts/Tabs';
import { usePreventRemove } from '../react-navigation/native';
import { renderRouter } from '../testing-library';
import { TabList, TabSlot, TabTrigger, Tabs as HeadlessTabs } from '../ui';
import { useFocusEffect } from '../useFocusEffect';
import { Slot } from '../views/Navigator';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('replaces the top stack screen with fresh local state and keeps the previous screen', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [draft, setDraft] = useState('Home clean');
      return (
        <Button accessibilityLabel={draft} title={draft} onPress={() => setDraft('Home draft')} />
      );
    },
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      const [draft, setDraft] = useState('User clean');
      return (
        <>
          <Text>
            User {id}: {tab}
          </Text>
          <Button accessibilityLabel={draft} title={draft} onPress={() => setDraft('User draft')} />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByLabelText('Home clean'));
  await act(() => router.push('/users/42?tab=overview'));
  expect(screen.getByText('User 42: overview')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('User clean'));

  await act(() => router.replace('/users/7?tab=activity'));
  expect(screen.getByText('User 7: activity')).toBeVisible();
  expect(screen.getByLabelText('User clean')).toBeVisible();
  expect(screen.queryByLabelText('User draft', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByLabelText('Home draft')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('mounts a fresh stack screen when replacing with the exact current href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [draft, setDraft] = useState('Clean');
      return (
        <>
          <Text>User {id}</Text>
          <Button accessibilityLabel={draft} title={draft} onPress={() => setDraft('Draft')} />
        </>
      );
    },
  });

  await act(() => router.push('/users/7'));
  await fireEvent.press(screen.getByLabelText('Clean'));
  expect(screen.getByLabelText('Draft')).toBeVisible();

  await act(() => router.replace('/users/7'));
  expect(screen.getByText('User 7')).toBeVisible();
  expect(screen.getByLabelText('Clean')).toBeVisible();
  expect(screen.queryByLabelText('Draft', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('replaces through useRouter with encoded object href params', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const router = useRouter();
      return (
        <Button
          accessibilityLabel="Open user"
          title="Open user"
          onPress={() =>
            router.replace({
              pathname: '/users/[id]',
              params: { id: 'a/b', tab: 'activity & notes' },
            })
          }
        />
      );
    },
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      return (
        <Text>
          User {id}: {tab}
        </Text>
      );
    },
  });

  await act(() => router.push('/edit'));
  await fireEvent.press(screen.getByLabelText('Open user'));
  expect(screen.getByText('User a/b: activity & notes')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('replaces the edit screen with the user index with an undefined dynamic path param', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const router = useRouter();
      return (
        <Button
          title="Open user"
          accessibilityLabel="Open user"
          onPress={() => router.replace({ pathname: '/user/[id]', params: { id: undefined } })}
        />
      );
    },
    'user/index': () => <Text>User index</Text>,
    'user/[id]': () => <Text>User details</Text>,
  });

  await act(() => router.push('/edit'));
  await fireEvent.press(screen.getByLabelText('Open user'));
  expect(screen.getByText('User index')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('replaces the edit screen with the user index with a null dynamic path param', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const router = useRouter();
      return (
        <Button
          title="Open user"
          accessibilityLabel="Open user"
          onPress={() => router.replace({ pathname: '/user/[id]', params: { id: null } })}
        />
      );
    },
    'user/index': () => <Text>User index</Text>,
    'user/[id]': () => <Text>User details</Text>,
  });

  await act(() => router.push('/edit'));
  await fireEvent.press(screen.getByLabelText('Open user'));
  expect(screen.getByText('User index')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('replaces a screen from its focus effect and skips that screen on Back', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    protected: function Protected() {
      const router = useRouter();
      useFocusEffect(useCallback(() => router.replace('/permissions'), [router]));
      return <Text>Protected</Text>;
    },
    permissions: () => <Text>Permissions</Text>,
  });

  await act(() => router.push('/protected'));
  expect(screen.getByText('Permissions')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('replaces the outgoing visit and its params when an earlier visit has the same href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Page() {
      const { a, b } = useLocalSearchParams();
      const [draft, setDraft] = useState('Clean');
      return (
        <>
          <Text>
            Page a: {a ?? 'unset'}, b: {b ?? 'unset'}
          </Text>
          <Button
            accessibilityLabel="Save A draft"
            title="Save A draft"
            onPress={() => setDraft('A draft')}
          />
          <Button
            accessibilityLabel="Save B draft"
            title="Save B draft"
            onPress={() => setDraft('B draft')}
          />
          <Text>{draft}</Text>
        </>
      );
    },
  });

  await act(() => router.push('/?a=true'));
  await fireEvent.press(screen.getByLabelText('Save A draft'));
  await act(() => router.push('/?b=true'));
  await fireEvent.press(screen.getByLabelText('Save B draft'));
  expect(screen.getByText('B draft')).toBeVisible();

  await act(() => router.replace('/?a=true'));
  expect(screen).toHavePathnameWithParams('/?a=true');
  expect(screen.getByText('Page a: true, b: unset')).toBeVisible();
  expect(screen.getByText('Clean')).toBeVisible();
  expect(screen.getByText('A draft', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('B draft', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/?c=true'));
  expect(screen).toHavePathnameWithParams('/?c=true');
  await act(() => router.back());
  expect(screen).toHavePathnameWithParams('/?a=true');
  expect(screen.getByText('Clean')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Page a: true, b: unset')).toBeVisible();
  expect(screen.getByText('A draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Page a: unset, b: unset')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('replaces the initial stack entry with the initial route of a nested Slot', async () => {
  await renderRouter({
    _layout: {
      unstable_settings: { anchor: 'index' },
      default: () => <Stack />,
    },
    index: () => <Text>Home</Text>,
    'settings/_layout': () => <Slot />,
    'settings/index': () => <Text>Settings</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  await act(() => router.replace('/settings'));
  expect(screen.getByText('Settings')).toBeVisible();
  expect(screen.queryByText('Home', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(false);
});

it('replaces the leaf of the focused child stack and keeps its earlier visit', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'account/_layout': () => <Stack />,
    'account/index': function Account() {
      const [draft, setDraft] = useState('Account clean');
      return (
        <Button
          accessibilityLabel={draft}
          title={draft}
          onPress={() => setDraft('Account draft')}
        />
      );
    },
    'account/edit': () => <Text>Edit</Text>,
    'account/review': () => <Text>Review</Text>,
  });

  await act(() => router.push('/account'));
  await fireEvent.press(screen.getByLabelText('Account clean'));
  await act(() => router.push('/account/edit'));

  await act(() => router.replace('/account/review'));
  expect(screen.getByText('Review')).toBeVisible();
  expect(screen.queryByText('Edit', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByLabelText('Account draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('replaces the whole child stack when the dynamic parent changes', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    '[team]/_layout': function TeamLayout() {
      const { team } = useLocalSearchParams();
      return (
        <>
          <Text>Team layout: {team}</Text>
          <Stack />
        </>
      );
    },
    '[team]/index': function TeamHome() {
      const { team } = useLocalSearchParams();
      return <Text>Team home: {team}</Text>;
    },
    '[team]/members': function Members() {
      const { team } = useLocalSearchParams();
      return <Text>Members: {team}</Text>;
    },
  });

  await act(() => router.push('/alpha'));
  await act(() => router.push('/alpha/members'));
  expect(screen.getByText('Members: alpha')).toBeVisible();

  await act(() => router.replace('/beta/members'));
  expect(screen.getByText('Team layout: beta')).toBeVisible();
  expect(screen.getByText('Members: beta')).toBeVisible();
  expect(screen.queryByText('Team layout: alpha', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Team home: alpha', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('replaces a root catch-all modal with a fresh visit to the initial tab', async () => {
  await renderRouter({
    _layout: {
      unstable_settings: { anchor: '(tabs)' },
      default: () => (
        <Stack>
          <Stack.Screen name="[...missing]" options={{ presentation: 'modal' }} />
        </Stack>
      ),
    },
    '[...missing]': () => <Text>Missing screen</Text>,
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="index" />
      </Tabs>
    ),
    '(tabs)/index': function Home() {
      const [draft, setDraft] = useState('Home clean');
      return (
        <Button accessibilityLabel={draft} title={draft} onPress={() => setDraft('Home draft')} />
      );
    },
  });

  await fireEvent.press(screen.getByLabelText('Home clean'));
  await act(() => router.push('/missing-screen'));
  expect(screen.getByText('Missing screen')).toBeVisible();

  await act(() => router.replace('/'));
  expect(screen.getByLabelText('Home clean')).toBeVisible();
  expect(screen.queryByText('Missing screen', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByLabelText('Home draft')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('replaces across nested Slots without creating a Back entry', async () => {
  await renderRouter({
    _layout: () => <Slot />,
    index: () => <Text>Home</Text>,
    'one/_layout': () => <Slot />,
    'one/index': () => <Text>One</Text>,
  });

  await act(() => router.replace('/one'));
  expect(screen.getByText('One')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await act(() => router.replace('/'));
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('replaces across tab groups when no index route matches the initial URL', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="one" />
        <Tabs.Screen name="two" />
      </Tabs>
    ),
    'one/_layout': () => <Stack />,
    'one/screen': () => <Text>One screen</Text>,
    'two/_layout': () => <Stack />,
    'two/screen': () => <Text>Two screen</Text>,
  });

  expect(screen).toHaveSegments(['+not-found']);
  await act(() => router.replace('/one/screen'));
  expect(screen.getByText('One screen')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await act(() => router.push('/two/screen'));
  expect(screen.getByText('Two screen')).toBeVisible();
  expect(router.canGoBack()).toBe(true);

  await act(() => router.replace('/one/screen'));
  expect(screen.getByText('One screen')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('replaces with the explicitly named group at the same public pathname', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(personal)/_layout': () => <Stack />,
      '(personal)/settings': () => <Text>Personal settings</Text>,
      '(work)/_layout': () => <Stack />,
      '(work)/settings': () => <Text>Work settings</Text>,
    },
    { initialUrl: '/(personal)/settings' }
  );

  expect(screen.getByText('Personal settings')).toBeVisible();
  await act(() => router.replace('/(work)/settings'));
  expect(screen.getByText('Work settings')).toBeVisible();
  expect(screen).toHavePathname('/settings');
  expect(router.canGoBack()).toBe(false);
});

it('respects removal prevention before replacing a screen with an unsaved draft', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const [dirty, setDirty] = useState(true);
      const [prompt, setPrompt] = useState('');
      usePreventRemove(dirty, () => setPrompt('Discard draft?'));
      return (
        <>
          <Text>Edit</Text>
          <Text>{prompt}</Text>
          <Button
            accessibilityLabel="Save draft"
            title="Save draft"
            onPress={() => setDirty(false)}
          />
        </>
      );
    },
    done: () => <Text>Done</Text>,
  });

  await act(() => router.push('/edit'));
  await act(() => router.replace('/done'));
  expect(screen.getByText('Edit')).toBeVisible();
  expect(screen.getByText('Discard draft?')).toBeVisible();
  expect(screen.queryByText('Done', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByLabelText('Save draft'));
  await act(() => router.replace('/done'));
  expect(screen.getByText('Done')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('replaces the focused entry when a covered screen calls useRouter', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const router = useRouter();
      const [draft, setDraft] = useState('Home clean');
      return (
        <>
          <Button accessibilityLabel={draft} title={draft} onPress={() => setDraft('Home draft')} />
          <Button
            accessibilityLabel="Replace later"
            title="Replace later"
            onPress={() => setTimeout(() => router.replace('/other'), 1000)}
          />
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
    other: () => <Text>Other</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Home clean'));
  await fireEvent.press(screen.getByLabelText('Replace later'));
  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail')).toBeVisible();

  await act(() => jest.advanceTimersByTime(1000));
  expect(screen.getByText('Other')).toBeVisible();
  expect(screen.queryByText('Detail', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByLabelText('Home draft')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('selects the destination tab and removes the initial visit under default Back behavior', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="two" options={{ tabBarAccessibilityLabel: 'Two tab' }} />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    two: () => <Text>Two</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  await act(() => router.replace('/two'));
  expect(screen.getByText('Two')).toBeVisible();
  expect(screen.getByLabelText('Two tab')).toHaveProp('accessibilityState', { selected: true });
  expect(router.canGoBack()).toBe(false);
});

it('replaces a visit with an unvisited tab and skips the outgoing tab on Back', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="index" />
        <Tabs.Screen name="two" />
        <Tabs.Screen name="three" />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    two: () => <Text>Two</Text>,
    three: () => <Text>Three</Text>,
  });

  await act(() => router.push('/two'));
  await act(() => router.replace('/three'));
  expect(screen.getByText('Three')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('removes the outgoing tab visit when replacing with an earlier tab', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="index" />
        <Tabs.Screen name="second" />
        <Tabs.Screen name="third" />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    second: () => <Text>Second</Text>,
    third: () => <Text>Third</Text>,
  });

  await act(() => router.push('/second'));
  await act(() => router.push('/third'));
  await act(() => router.replace('/'));
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Second')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the existing child stack and its draft when replacing with a previously visited tab', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="index" />
        <Tabs.Screen name="books" />
        <Tabs.Screen name="tools" />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    'books/_layout': () => <Stack />,
    'books/index': () => <Text>Book list</Text>,
    'books/detail': function Detail() {
      const [draft, setDraft] = useState('Book clean');
      return (
        <Button accessibilityLabel={draft} title={draft} onPress={() => setDraft('Book draft')} />
      );
    },
    tools: () => <Text>Tools</Text>,
  });

  await act(() => router.push('/books'));
  await act(() => router.push('/books/detail'));
  await fireEvent.press(screen.getByLabelText('Book clean'));
  await act(() => router.push('/tools'));
  expect(screen.getByText('Tools')).toBeVisible();

  await act(() => router.replace('/books/detail'));
  expect(screen.getByLabelText('Book draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Book list')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('updates the focused tab params and keeps its local draft and Back history', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="index" />
        <Tabs.Screen name="second" />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    second: function Second() {
      const { view } = useLocalSearchParams();
      const [draft, setDraft] = useState('Second clean');
      return (
        <>
          <Text>Second {view}</Text>
          <Button
            accessibilityLabel={draft}
            title={draft}
            onPress={() => setDraft('Second draft')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/second?view=a'));
  await fireEvent.press(screen.getByLabelText('Second clean'));

  await act(() => router.replace('/second?view=b'));
  expect(screen.getByText('Second b')).toBeVisible();
  expect(screen.getByLabelText('Second draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('updates only the current visit when replacing the focused tab under full history', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="fullHistory">
          <Tabs.Screen name="index" />
          <Tabs.Screen name="other" />
        </Tabs>
      ),
      index: function Home() {
        const { visit } = useLocalSearchParams();
        return <Text>Home {visit}</Text>;
      },
      other: () => <Text>Other</Text>,
    },
    { initialUrl: '/?visit=old' }
  );

  await act(() => router.push('/other'));
  await act(() => router.push('/?visit=draft'));
  expect(screen.getByText('Home draft')).toBeVisible();

  await act(() => router.replace('/?visit=new'));
  expect(screen.getByText('Home new')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Other')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home old')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('replaces the only headless tab visit', async () => {
  await renderRouter({
    _layout: () => (
      <HeadlessTabs>
        <TabList>
          <TabTrigger name="index" href="/" />
          <TabTrigger name="second" href="/second" />
        </TabList>
        <TabSlot />
      </HeadlessTabs>
    ),
    index: () => <Text>Home</Text>,
    second: () => <Text>Second</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  await act(() => router.replace('/second'));
  expect(screen.getByText('Second')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('removes only the outgoing headless tab visit under full history', async () => {
  await renderRouter({
    _layout: () => (
      <HeadlessTabs options={{ backBehavior: 'fullHistory' }}>
        <TabList>
          <TabTrigger name="index" href="/" />
          <TabTrigger name="second" href="/second" testID="open-second" />
          <TabTrigger name="third" href="/third" />
        </TabList>
        <TabSlot />
      </HeadlessTabs>
    ),
    index: () => <Text>Home</Text>,
    second: () => <Text>Second</Text>,
    third: () => <Text>Third</Text>,
  });

  await fireEvent.press(screen.getByTestId('open-second'));
  await act(() => router.push('/'));
  await act(() => router.replace('/third'));
  expect(screen.getByText('Third')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Second')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('resolves a relative replacement from the current document by default', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'folder/current': () => <Text>Current</Text>,
    'folder/next': () => <Text>Sibling next</Text>,
    'folder/current/next': () => <Text>Child next</Text>,
  });

  await act(() => router.push('/folder/current'));
  await act(() => router.replace('./next'));
  expect(screen.getByText('Sibling next')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('resolves a relative replacement from the current directory when requested', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'folder/current': () => <Text>Current</Text>,
    'folder/next': () => <Text>Sibling next</Text>,
    'folder/current/next': () => <Text>Child next</Text>,
  });

  await act(() => router.push('/folder/current'));
  await act(() => router.replace('./next', { relativeToDirectory: true }));
  expect(screen.getByText('Child next')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps the fragment on a relative replacement href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'docs/edit': () => <Text>Edit</Text>,
    'docs/read': function Read() {
      const { '#': section } = useLocalSearchParams();
      return <Text>Section {section ?? 'missing'}</Text>;
    },
  });

  await act(() => router.push('/docs/edit'));
  await act(() => router.replace('./read#examples'));

  expect(screen.getByText(/^Section /)).toHaveTextContent('Section examples');
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('resolves a queued relative replacement against the screen pushed in the same event', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Button
        accessibilityLabel="Open the next folder screen"
        title="Open the next folder screen"
        onPress={() => {
          router.push('/folder/edit');
          router.replace('./next');
        }}
      />
    ),
    'folder/edit': () => <Text>Folder edit</Text>,
    'folder/next': () => <Text>Folder next</Text>,
    next: () => <Text>Root next</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Open the next folder screen'));
  expect(screen.getByText('Folder next')).toBeVisible();
  expect(screen.queryByText('Folder edit', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByLabelText('Open the next folder screen')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('goes Back for a bare parent href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    sibling: () => <Text>Sibling</Text>,
    'folder/index': () => <Text>Folder index</Text>,
    'folder/current': () => <Text>Current</Text>,
  });

  await act(() => router.push('/sibling'));
  await act(() => router.push('/folder/current'));
  await act(() => router.replace('..'));
  expect(screen.getByText('Sibling')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('adds the destination stack anchor when withAnchor is requested', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    gate: () => <Text>Gate</Text>,
    'fruit/_layout': {
      unstable_settings: { anchor: 'apple' },
      default: () => <Stack />,
    },
    'fruit/apple': () => <Text>Apple</Text>,
    'fruit/banana': () => <Text>Banana</Text>,
  });

  await act(() => router.push('/gate'));
  await act(() => router.replace('/fruit/banana', { withAnchor: true }));
  expect(screen.getByText('Banana')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Apple')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('skips the configured destination anchor by default', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    gate: () => <Text>Gate</Text>,
    'fruit/_layout': {
      unstable_settings: { anchor: 'apple' },
      default: () => <Stack />,
    },
    'fruit/apple': () => <Text>Apple</Text>,
    'fruit/banana': () => <Text>Banana</Text>,
  });

  await act(() => router.push('/gate'));
  await act(() => router.replace('/fruit/banana'));
  expect(screen.getByText('Banana')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it.skip('removes every earlier visit matching the replacement href when dangerouslySingular is true', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: () => <Text>Edit</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text>User {id}</Text>;
    },
  });

  await act(() => router.push('/users/42'));
  await act(() => router.push('/users/7'));
  await act(() => router.push('/users/42'));
  await act(() => router.push('/edit'));
  await act(() => router.replace('/users/42', { dangerouslySingular: true }));
  expect(screen.getByText('User 42')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText(/^User /)).toHaveTextContent('User 7');
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it.skip('removes earlier visits that share the replacement custom singular key', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: () => <Text>Edit</Text>,
    'card/[id]': function Card() {
      const { id, group } = useLocalSearchParams();
      return (
        <Text>
          Card {id} in group {group}
        </Text>
      );
    },
  });

  await act(() => router.push('/card/6?group=x'));
  await act(() => router.push('/card/7?group=y'));
  await act(() => router.push('/card/8?group=x'));
  await act(() => router.push('/edit'));
  await act(() =>
    router.replace('/card/9?group=x', {
      dangerouslySingular: (_name, params) => String(params.group),
    })
  );
  expect(screen.getByText('Card 9 in group x')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText(/^Card /)).toHaveTextContent('Card 7 in group y');
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('shows the prefetched screen instance when replacing with the same href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: () => <Text>Edit</Text>,
    details: function Details() {
      const [mountedAt] = useState(usePathname());
      return <Text>Details mounted at {mountedAt}</Text>;
    },
  });

  await act(() => router.push('/edit'));
  await act(() => router.prefetch('/details'));
  expect(
    screen.getByText('Details mounted at /edit', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.replace('/details'));
  expect(screen.getByText('Details mounted at /edit')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it.skip('shows the replacement query when a matching screen was prepared with another query', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: () => <Text>Edit</Text>,
    details: function Details() {
      const { tab } = useLocalSearchParams();
      return <Text>Details: {tab}</Text>;
    },
  });

  await act(() => router.push('/edit'));
  await act(() => router.prefetch('/details?tab=overview'));
  expect(screen.getByText('Details: overview', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.replace('/details?tab=activity'));
  const details = screen.getByText(/^Details: /);
  expect(details).toBeVisible();

  expect(details).toHaveTextContent('Details: activity');

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('leaves a prepared screen intact when replacing with a different configured screen ID', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="users/[id]" dangerouslySingular />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    edit: () => <Text>Edit</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [mountedId] = useState(id);
      return (
        <Text>
          User {id} mounted for {mountedId}
        </Text>
      );
    },
  });

  await act(() => router.push('/edit'));
  await act(() => router.prefetch('/users/42'));
  expect(
    screen.getByText('User 42 mounted for 42', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.replace('/users/7'));
  expect(screen.getByText('User 7 mounted for 7')).toBeVisible();
  expect(
    screen.getByText('User 42 mounted for 42', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps the outgoing screen visible while an opted-in replacement suspends', async () => {
  const slow = Promise.withResolvers<string>();
  await renderRouter({
    _layout: () => (
      <Suspense fallback={<Text>Loading replacement</Text>}>
        <Stack />
        <PendingScreen />
      </Suspense>
    ),
    index: () => <Text>Home</Text>,
    edit: () => <Text>Edit</Text>,
    slow: () => <Text>Slow screen</Text>,
  });

  function PendingScreen() {
    const pathname = usePathname();
    return pathname === '/slow' && <SlowContent />;
  }

  function SlowContent() {
    return <Text>{use(slow.promise)}</Text>;
  }

  await act(() => router.push('/edit'));
  try {
    await act(() => router.replace('/slow', { inTransition: true }));
    expect(screen.getByText('Edit')).toBeVisible();
    expect(screen.queryByText('Loading replacement', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => slow.resolve('Slow content'));
  }

  expect(screen.getByText('Slow screen')).toBeVisible();
  expect(screen.getByText('Slow content')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('shows the fallback when a replacement opts out under always mode', async () => {
  const slow = Promise.withResolvers<string>();
  await renderRouter({
    _layout: () => (
      <Suspense fallback={<Text>Loading replacement</Text>}>
        <Stack />
        <PendingScreen />
      </Suspense>
    ),
    index: () => <Text>Home</Text>,
    edit: () => <Text>Edit</Text>,
    slow: () => <Text>Slow screen</Text>,
  });

  function PendingScreen() {
    const pathname = usePathname();
    return pathname === '/slow' && <SlowContent />;
  }

  function SlowContent() {
    return <Text>{use(slow.promise)}</Text>;
  }

  await act(() => router.setTransitionMode('always'));
  try {
    await act(() => router.push('/edit'));
    expect(screen.getByText('Edit')).toBeVisible();

    await act(() => router.replace('/slow', { inTransition: false }));
    expect(screen.getByText('Loading replacement')).toBeVisible();
    expect(screen.getByText('Edit', { includeHiddenElements: true })).not.toBeVisible();
  } finally {
    await act(() => slow.resolve('Slow content'));
    await act(() => router.setTransitionMode('preload-only'));
  }

  expect(screen.getByText('Slow screen')).toBeVisible();
  expect(screen.getByText('Slow content')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('opens an external replacement href without changing the app stack', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: () => <Text>Edit</Text>,
  });

  await act(() => router.push('/edit'));
  await act(() => router.replace('https://example.com/help'));
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('https://example.com/help');
  expect(screen.getByText('Edit')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('throws when the singleton replaces before mount or after unmount', async () => {
  expect(() => router.replace('/other')).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );

  const app = await renderRouter({
    index: () => <Text>Home</Text>,
    other: () => <Text>Other</Text>,
  });

  await act(() => router.replace('/other'));
  expect(screen.getByText('Other')).toBeVisible();
  await app.unmount();

  expect(() => router.replace('/')).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );
});

it('posts a replacement and its relative option from a DOM component using useRouter', async () => {
  const postMessage = jest.fn<void, [string]>();
  Object.defineProperties(globalThis, {
    $$EXPO_INITIAL_PROPS: { configurable: true, value: {} },
    ReactNativeWebView: { configurable: true, value: { postMessage } },
  });

  try {
    const { result } = await renderHook(() => useRouter());
    await act(() => result.current.replace('./next', { relativeToDirectory: true }));
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(JSON.parse(postMessage.mock.lastCall?.[0] ?? '')).toEqual({
      type: '$$router_link',
      data: { href: './next', options: { relativeToDirectory: true, event: 'REPLACE' } },
    });
  } finally {
    Reflect.deleteProperty(globalThis, '$$EXPO_INITIAL_PROPS');
    Reflect.deleteProperty(globalThis, 'ReactNativeWebView');
  }
});

it('applies a DOM replacement and its relative option to the host stack', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'folder/edit': () => <Text>Edit</Text>,
    'folder/next': () => <Text>Sibling next</Text>,
    'folder/edit/next': () => <Text>Child next</Text>,
  });

  await act(() => router.push('/folder/edit'));
  await act(() =>
    _emitGlobalEvent({
      type: '$$router_link',
      data: { href: './next', options: { relativeToDirectory: true, event: 'REPLACE' } },
    })
  );
  expect(screen.getByText('Child next')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});
