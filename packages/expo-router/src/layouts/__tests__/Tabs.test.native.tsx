import { createContext, use, useState } from 'react';
import { Button, Text, TextInput } from 'react-native';

import { useLocalSearchParams } from '../../hooks';
import { router } from '../../imperative-api';
import { Link } from '../../link/Link';
import { act, fireEvent, renderRouter, screen, within } from '../../testing-library';
import { useNavigation } from '../../useNavigation';
import { Stack } from '../Stack';
import { Tabs } from '../Tabs';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('orders tabs by their declarations and keeps the selected tab when they reorder', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [tabs, setTabs] = useState([
        <Tabs.Screen
          key="settings"
          name="settings"
          options={{ tabBarButtonTestID: 'settings-tab' }}
        />,
        <Tabs.Screen key="index" name="index" options={{ tabBarButtonTestID: 'home-tab' }} />,
      ]);

      return (
        <>
          <Button
            title="Reverse tabs"
            accessibilityLabel="Reverse tabs"
            onPress={() => setTabs([...tabs].reverse())}
          />
          <Tabs>{tabs}</Tabs>
        </>
      );
    },
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  expect(screen.getAllByTestId(/-tab$/).map((tab) => tab.props.testID)).toEqual([
    'settings-tab',
    'home-tab',
  ]);
  expect(screen.getByTestId('home-tab')).toBeSelected();

  await fireEvent.press(screen.getByTestId('settings-tab'));
  expect(screen.getByText('Settings screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Reverse tabs'));

  expect(screen.getAllByTestId(/-tab$/).map((tab) => tab.props.testID)).toEqual([
    'home-tab',
    'settings-tab',
  ]);
  expect(screen.getByTestId('settings-tab')).toBeSelected();
  expect(screen.getByTestId('home-tab')).not.toBeSelected();
  expect(screen.getByText('Settings screen')).toBeVisible();

  await fireEvent.press(screen.getByTestId('home-tab'));
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.getByTestId('home-tab')).toBeSelected();
});

it('shows tab buttons only for screens declared in the layout', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen
            name="index"
            options={{ tabBarLabel: 'Home', tabBarButtonTestID: 'home-tab' }}
          />
          <Tabs.Screen
            name="second"
            options={{ tabBarLabel: 'Second', tabBarButtonTestID: 'second-tab' }}
          />
        </Tabs>
      ),
      index: () => <Text>Home screen</Text>,
      second: () => <Text>Second screen</Text>,
      undeclared: () => <Text>Undeclared screen</Text>,
    },
    { initialUrl: '/undeclared' }
  );

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.queryByText('Undeclared screen')).toBeNull();
  expect(screen).toHavePathname('/');
  expect(
    screen
      .queryAllByRole('tab')
      .concat(screen.queryAllByRole('button'))
      .map((tab) => tab.props.testID)
  ).toEqual(['home-tab', 'second-tab']);

  await fireEvent.press(screen.getByTestId('second-tab'));
  expect(screen.getByText('Second screen')).toBeVisible();
  expect(
    screen
      .queryAllByRole('tab')
      .concat(screen.queryAllByRole('button'))
      .map((tab) => tab.props.testID)
  ).toEqual(['home-tab', 'second-tab']);
});

it('warns and renders no tab UI when the layout declares no screens', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Tabs />,
    index: () => <Text>Home screen</Text>,
  });

  expect(screen.queryByText('Home screen')).toBeNull();
  expect(screen.queryAllByRole('tab')).toHaveLength(0);
  expect(screen.queryAllByRole('button')).toHaveLength(0);
  expect(warn).toHaveBeenCalledWith(
    'No screens are declared in ./_layout.js, so the navigator renders nothing. Only screens declared in the layout become visible. Declare each screen you want to show, for example <Tabs.Screen name="index" /> or <NativeTabs.Trigger name="index" />. Undeclared routes: index.'
  );
});

it('selects a tab from the initial URL and switches screens on tab presses', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
          <Tabs.Screen name="explore" options={{ tabBarButtonTestID: 'explore-tab' }} />
        </Tabs>
      ),
      index: () => <Text>Home screen</Text>,
      explore: () => <Text>Explore screen</Text>,
    },
    { initialUrl: '/explore' }
  );

  expect(screen.getByText('Explore screen')).toBeVisible();
  expect(screen.getByTestId('explore-tab')).toBeSelected();

  await fireEvent.press(screen.getByTestId('home-tab'));
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.getByText('Explore screen', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByTestId('home-tab')).toBeSelected();
  expect(screen).toHavePathname('/');

  await fireEvent.press(screen.getByTestId('explore-tab'));
  expect(screen.getByText('Explore screen')).toBeVisible();
  expect(screen.getByTestId('explore-tab')).toBeSelected();
  expect(screen).toHavePathname('/explore');
});

it('keeps each tab’s draft when switching between tabs', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
        <Tabs.Screen name="settings" options={{ tabBarButtonTestID: 'settings-tab' }} />
      </Tabs>
    ),
    index: function Home() {
      const [draft, setDraft] = useState('');
      return <TextInput accessibilityLabel="Home draft" value={draft} onChangeText={setDraft} />;
    },
    settings: function Settings() {
      const [draft, setDraft] = useState('');
      return (
        <TextInput accessibilityLabel="Settings draft" value={draft} onChangeText={setDraft} />
      );
    },
  });

  await fireEvent.changeText(screen.getByLabelText('Home draft'), 'Home note');
  await fireEvent.press(screen.getByTestId('settings-tab'));

  expect(screen.getByLabelText('Settings draft')).toBeVisible();
  expect(screen.getByLabelText('Settings draft')).toHaveProp('value', '');

  await fireEvent.changeText(screen.getByLabelText('Settings draft'), 'Settings note');
  await fireEvent.press(screen.getByTestId('home-tab'));

  expect(screen.getByLabelText('Home draft')).toBeVisible();
  expect(screen.getByLabelText('Home draft')).toHaveDisplayValue('Home note');

  await fireEvent.press(screen.getByTestId('settings-tab'));

  expect(screen.getByLabelText('Settings draft')).toBeVisible();
  expect(screen.getByLabelText('Settings draft')).toHaveDisplayValue('Settings note');
});

it('restores a nested tab’s dynamic segment and query when selected again', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(tabs)/_layout': () => (
        <Tabs>
          <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
          <Tabs.Screen name="users/[id]" options={{ tabBarButtonTestID: 'users-tab' }} />
        </Tabs>
      ),
      '(tabs)/index': () => <Text>Home screen</Text>,
      '(tabs)/users/[id]': function User() {
        const { id, mode } = useLocalSearchParams();
        return (
          <>
            <Text>User {id}</Text>
            <Text>Mode {mode}</Text>
          </>
        );
      },
    },
    { initialUrl: '/users/42?mode=read' }
  );

  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Mode read')).toBeVisible();

  await fireEvent.press(screen.getByTestId('home-tab'));
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen).toHavePathname('/');

  await fireEvent.press(screen.getByTestId('users-tab'));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Mode read')).toBeVisible();
  expect(screen).toHavePathnameWithParams('/users/42?mode=read');
});

it('keeps independent stack history in each tab', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="a" options={{ tabBarButtonTestID: 'a-tab' }} />
          <Tabs.Screen name="b" options={{ tabBarButtonTestID: 'b-tab' }} />
        </Tabs>
      ),
      'a/_layout': () => <Stack />,
      'a/index': () => (
        <>
          <Text>A list</Text>
          <Link href="/a/detail">Open A detail</Link>
        </>
      ),
      'a/detail': () => <Text>A detail</Text>,
      'b/_layout': () => <Stack />,
      'b/index': () => (
        <>
          <Text>B list</Text>
          <Link href="/b/detail">Open B detail</Link>
        </>
      ),
      'b/detail': function BDetail() {
        const navigation = useNavigation();
        return (
          <>
            <Text>B detail</Text>
            <Button
              title="Back to B list"
              accessibilityLabel="Back to B list"
              onPress={() => navigation.goBack()}
            />
          </>
        );
      },
    },
    { initialUrl: '/a' }
  );

  await fireEvent.press(screen.getByText('Open A detail'));
  expect(screen.getByText('A detail')).toBeVisible();

  await fireEvent.press(screen.getByTestId('b-tab'));
  expect(screen.getByText('B list')).toBeVisible();
  await fireEvent.press(screen.getByText('Open B detail'));
  expect(screen.getByText('B detail')).toBeVisible();

  await fireEvent.press(screen.getByTestId('a-tab'));
  expect(screen.getByText('A detail')).toBeVisible();

  await fireEvent.press(screen.getByTestId('b-tab'));
  expect(screen.getByText('B detail')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Back to B list'));
  expect(screen.getByText('B list')).toBeVisible();

  await fireEvent.press(screen.getByTestId('a-tab'));
  expect(screen.getByText('A detail')).toBeVisible();
});

it('opens a tab with href null from an in-app link without a tab button', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
        <Tabs.Screen name="hidden" options={{ href: null, tabBarButtonTestID: 'hidden-tab' }} />
        <Tabs.Screen name="settings" options={{ tabBarButtonTestID: 'settings-tab' }} />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    hidden: function Hidden() {
      const navigation = useNavigation();
      return (
        <>
          <Text>Hidden screen</Text>
          <Button
            title="Go back"
            accessibilityLabel="Go back"
            onPress={() => navigation.goBack()}
          />
        </>
      );
    },
    settings: () => (
      <>
        <Text>Settings screen</Text>
        <Link href="/hidden">Open hidden screen</Link>
      </>
    ),
  });

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.queryByTestId('hidden-tab')).toBeNull();

  await fireEvent.press(screen.getByTestId('settings-tab'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen.queryByTestId('hidden-tab')).toBeNull();

  await fireEvent.press(screen.getByText('Open hidden screen'));
  expect(screen.getByText('Hidden screen')).toBeVisible();
  expect(screen.getByTestId('settings-tab')).toBeVisible();
  expect(screen.queryByTestId('hidden-tab')).toBeNull();
  expect(screen).toHavePathname('/hidden');

  await fireEvent.press(screen.getByLabelText('Go back'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen).toHavePathname('/settings');
});

it('keeps the focused tab open when its layout changes its href to null', async () => {
  const SetSecondHref = createContext<(href: string | null) => void>(() => {});

  await renderRouter(
    {
      _layout: function Layout() {
        const [href, setHref] = useState<string | null>('/second');
        return (
          <SetSecondHref.Provider value={setHref}>
            <Tabs>
              <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
              <Tabs.Screen name="second" options={{ href, tabBarButtonTestID: 'second-tab' }} />
            </Tabs>
          </SetSecondHref.Provider>
        );
      },
      index: () => <Text>Home screen</Text>,
      second: function Second() {
        const setHref = use(SetSecondHref);
        return (
          <>
            <Text>Second screen</Text>
            <Button
              title="Hide Second tab"
              accessibilityLabel="Hide Second tab"
              onPress={() => setHref(null)}
            />
            <Button
              title="Show Second tab"
              accessibilityLabel="Show Second tab"
              onPress={() => setHref('/second')}
            />
          </>
        );
      },
    },
    { initialUrl: '/second' }
  );

  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.getByTestId('second-tab')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Hide Second tab'));
  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.queryByTestId('second-tab')).toBeNull();
  expect(screen).toHavePathname('/second');

  await fireEvent.press(screen.getByLabelText('Show Second tab'));
  expect(screen.getByTestId('second-tab')).toBeSelected();
});

it('opens a tab with href null from an initial URL', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
          <Tabs.Screen name="second" options={{ href: null, tabBarButtonTestID: 'second-tab' }} />
        </Tabs>
      ),
      index: () => <Text>Home screen</Text>,
      second: () => <Text>Second screen</Text>,
    },
    { initialUrl: '/second' }
  );

  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.getByTestId('home-tab')).toBeVisible();
  expect(screen.queryByTestId('second-tab')).toBeNull();
  expect(screen).toHavePathname('/second');
});

it('opens a tab with href null with router.push', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="hidden" options={{ href: null }} />
      </Tabs>
    ),
    index: () => (
      <Button
        title="Open hidden screen"
        accessibilityLabel="Open hidden screen"
        onPress={() => router.push('/hidden')}
      />
    ),
    hidden: () => <Text>Hidden screen</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Open hidden screen'));
  expect(screen.getByText('Hidden screen')).toBeVisible();
  expect(screen).toHavePathname('/hidden');
});

it('omits a tab declared hidden and redirects when an in-app link opens it', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
        <Tabs.Screen name="second" options={{ hidden: true, tabBarButtonTestID: 'second-tab' }} />
        <Tabs.Screen name="settings" options={{ tabBarButtonTestID: 'settings-tab' }} />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    second: () => <Text>Second screen</Text>,
    settings: () => (
      <>
        <Text>Settings screen</Text>
        <Link href="/second">Open Second screen</Link>
      </>
    ),
  });

  expect(screen.queryByTestId('second-tab')).toBeNull();
  await fireEvent.press(screen.getByTestId('settings-tab'));
  expect(screen.getByText('Settings screen')).toBeVisible();

  await fireEvent.press(screen.getByText('Open Second screen'));
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.getByTestId('home-tab')).toBeSelected();
  expect(screen.queryByTestId('second-tab')).toBeNull();
  expect(screen.queryByText('Second screen')).toBeNull();
  expect(screen).toHavePathname('/');
});

it('opens the configured href for a dynamic tab after a different ID was loaded', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
          <Tabs.Screen name="[id]" options={{ href: '/1234', tabBarButtonTestID: 'id-tab' }} />
        </Tabs>
      ),
      index: () => <Text>Home screen</Text>,
      '[id]': function Details() {
        const { id } = useLocalSearchParams();
        return <Text>ID {id}</Text>;
      },
    },
    { initialUrl: '/9876' }
  );

  expect(screen.getByText('ID 9876')).toBeVisible();

  await fireEvent.press(screen.getByTestId('home-tab'));
  expect(screen.getByText('Home screen')).toBeVisible();

  await fireEvent.press(screen.getByTestId('id-tab'));
  expect(screen.getByText('ID 1234')).toBeVisible();
  expect(screen).toHavePathname('/1234');
});

it('opens separate dynamic leaves with string and object hrefs', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
        <Tabs.Screen
          name="[id]/index"
          options={{ href: '/1234', tabBarButtonTestID: 'details-tab' }}
        />
        <Tabs.Screen
          name="[id]/second"
          options={{
            href: { pathname: '/[id]/second', params: { id: '2345', mode: 'read' } },
            tabBarButtonTestID: 'second-tab',
          }}
        />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    '[id]/index': function Details() {
      const { id } = useLocalSearchParams();
      return <Text>First ID {id}</Text>;
    },
    '[id]/second': function Second() {
      const { id, mode } = useLocalSearchParams();
      return (
        <>
          <Text>Second ID {id}</Text>
          <Text>Mode {mode}</Text>
        </>
      );
    },
  });

  await fireEvent.press(screen.getByTestId('details-tab'));
  expect(screen.getByText('First ID 1234')).toBeVisible();
  expect(screen).toHavePathname('/1234');

  await fireEvent.press(screen.getByTestId('second-tab'));
  expect(screen.getByText('Second ID 2345')).toBeVisible();
  expect(screen.getByText('Mode read')).toBeVisible();
  expect(screen).toHavePathnameWithParams('/2345/second?mode=read');

  await fireEvent.press(screen.getByTestId('details-tab'));
  expect(screen.getByText('First ID 1234')).toBeVisible();

  await fireEvent.press(screen.getByTestId('second-tab'));
  expect(screen.getByText('Second ID 2345')).toBeVisible();
  expect(screen.getByText('Mode read')).toBeVisible();
  expect(screen).toHavePathnameWithParams('/2345/second?mode=read');
});

it('opens a nested stack’s index with the tab’s configured dynamic href', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
        <Tabs.Screen name="[id]" options={{ href: '/1234', tabBarButtonTestID: 'details-tab' }} />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    '[id]/_layout': () => <Stack />,
    '[id]/index': function Details() {
      const { id } = useLocalSearchParams();
      return <Text>Details ID {id}</Text>;
    },
  });

  await fireEvent.press(screen.getByTestId('details-tab'));
  expect(screen.getByText('Details ID 1234')).toBeVisible();
  expect(screen).toHavePathname('/1234');

  await fireEvent.press(screen.getByTestId('home-tab'));
  expect(screen.getByText('Home screen')).toBeVisible();

  await fireEvent.press(screen.getByTestId('details-tab'));
  expect(screen.getByText('Details ID 1234')).toBeVisible();
  expect(screen).toHavePathname('/1234');
});

it('preserves the parent route parameter when opening a sibling tab', async () => {
  await renderRouter(
    {
      '[id]/_layout': () => (
        <Tabs>
          <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'index-tab' }} />
          <Tabs.Screen name="other" options={{ tabBarButtonTestID: 'other-tab' }} />
        </Tabs>
      ),
      '[id]/index': function Index() {
        const { id } = useLocalSearchParams();
        return <Text testID="index-id">{id}</Text>;
      },
      '[id]/other': function Other() {
        const { id } = useLocalSearchParams();
        return <Text testID="other-id">{id}</Text>;
      },
    },
    { initialUrl: '/1' }
  );

  expect(screen.getByTestId('index-id')).toHaveTextContent('1');
  await act(() => router.navigate('/2'));
  expect(screen.getByTestId('index-id')).toHaveTextContent('2');
  await fireEvent.press(screen.getByTestId('other-tab'));
  expect(screen).toHavePathname('/2/other');
  expect(screen.getByTestId('other-id')).toHaveTextContent('2');
});

it('applies shared screen options and honors a screen’s header override', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen
          name="index"
          options={{ title: 'Home heading', tabBarLabel: 'Home', tabBarButtonTestID: 'home-tab' }}
        />
        <Tabs.Screen
          name="search"
          options={{
            title: 'Search heading',
            tabBarLabel: 'Search',
            tabBarButtonTestID: 'search-tab',
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            headerShown: true,
            title: 'Settings heading',
            tabBarLabel: 'Settings',
            tabBarButtonTestID: 'settings-tab',
          }}
        />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    search: () => <Text>Search screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Home heading' })).toBeNull();

  await fireEvent.press(screen.getByTestId('search-tab'));
  expect(screen.getByText('Search screen')).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Search heading' })).toBeNull();

  await fireEvent.press(screen.getByTestId('settings-tab'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Settings heading' })).toBeVisible();

  await fireEvent.press(screen.getByTestId('home-tab'));
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Home heading' })).toBeNull();
});

it('uses the screen title as the default tab label', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
        <Tabs.Screen
          name="settings"
          options={{ title: 'Preferences', tabBarButtonTestID: 'settings-tab' }}
        />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  expect(within(screen.getByTestId('settings-tab')).getByText('Preferences')).toBeVisible();

  await fireEvent.press(screen.getByTestId('settings-tab'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Preferences' })).toBeVisible();
});

it('uses an explicit tab label while keeping the title in the header', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
        <Tabs.Screen
          name="settings"
          options={{
            title: 'Account settings',
            tabBarLabel: 'Account',
            tabBarButtonTestID: 'settings-tab',
          }}
        />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  expect(within(screen.getByTestId('settings-tab')).getByText('Account')).toBeVisible();

  await fireEvent.press(screen.getByTestId('settings-tab'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Account settings' })).toBeVisible();
  expect(within(screen.getByTestId('settings-tab')).getByText('Account')).toBeVisible();
});

it('updates the current tab’s title and label from an unnamed Tabs.Screen', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
        <Tabs.Screen
          name="profile"
          options={{ title: 'Profile', tabBarButtonTestID: 'profile-tab' }}
        />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    profile: function Profile() {
      const [title, setTitle] = useState('Personal profile');
      return (
        <>
          <Tabs.Screen options={{ title }} />
          <Text>Profile screen</Text>
          <Button
            title="Switch to work profile"
            accessibilityLabel="Switch to work profile"
            onPress={() => setTitle('Work profile')}
          />
        </>
      );
    },
  });

  expect(within(screen.getByTestId('profile-tab')).getByText('Profile')).toBeVisible();

  await fireEvent.press(screen.getByTestId('profile-tab'));
  expect(screen.getByText('Profile screen')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Personal profile' })).toBeVisible();
  expect(within(screen.getByTestId('profile-tab')).getByText('Personal profile')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Switch to work profile'));
  expect(screen.getByRole('heading', { name: 'Work profile' })).toBeVisible();
  expect(within(screen.getByTestId('profile-tab')).getByText('Work profile')).toBeVisible();
  expect(within(screen.getByTestId('profile-tab')).queryByText('Personal profile')).toBeNull();

  await fireEvent.press(screen.getByTestId('home-tab'));
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(within(screen.getByTestId('profile-tab')).getByText('Work profile')).toBeVisible();
});

it('redirects when an unnamed Tabs.Screen hides the current tab', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
        <Tabs.Screen name="profile" options={{ tabBarButtonTestID: 'profile-tab' }} />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    profile: function Profile() {
      const [hidden, setHidden] = useState(false);
      return (
        <>
          <Tabs.Screen options={{ hidden }} />
          <Text>Profile screen</Text>
          <Button
            title="Hide Profile tab"
            accessibilityLabel="Hide Profile tab"
            onPress={() => setHidden(true)}
          />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByTestId('profile-tab'));
  expect(screen.getByText('Profile screen')).toBeVisible();
  expect(screen.getByTestId('profile-tab')).toBeSelected();

  await fireEvent.press(screen.getByLabelText('Hide Profile tab'));
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.getByTestId('home-tab')).toBeSelected();
  expect(screen.queryByText('Profile screen')).toBeNull();
  expect(screen).toHavePathname('/');
});

it('redirects an undeclared screen to the layout anchor', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'second' },
        default: () => (
          <Tabs backBehavior="initialRoute">
            <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
            <Tabs.Screen name="second" options={{ tabBarButtonTestID: 'second-tab' }} />
          </Tabs>
        ),
      },
      index: () => (
        <>
          <Text>Home screen</Text>
          <Link href="/undeclared">Open undeclared screen</Link>
        </>
      ),
      second: () => <Text>Second screen</Text>,
      undeclared: () => <Text>Undeclared screen</Text>,
    },
    { initialUrl: '/undeclared' }
  );

  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.getByTestId('second-tab')).toBeSelected();
  expect(screen).toHavePathname('/second');
  expect(screen.getAllByTestId(/-tab$/).map((tab) => tab.props.testID)).toEqual([
    'home-tab',
    'second-tab',
  ]);

  await fireEvent.press(screen.getByTestId('home-tab'));
  expect(screen.getByText('Home screen')).toBeVisible();

  await fireEvent.press(screen.getByText('Open undeclared screen'));
  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.queryByText('Undeclared screen')).toBeNull();
  expect(screen).toHavePathname('/second');
});

it('goes back to the first declared tab by default', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="first" options={{ tabBarButtonTestID: 'first-tab' }} />
          <Tabs.Screen name="middle" options={{ tabBarButtonTestID: 'middle-tab' }} />
          <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'index-tab' }} />
        </Tabs>
      ),
      first: () => <Text>First screen</Text>,
      middle: function Middle() {
        const navigation = useNavigation();
        return (
          <>
            <Text>Middle screen</Text>
            <Button
              title="Back from Middle"
              accessibilityLabel="Back from Middle"
              onPress={() => navigation.goBack()}
            />
          </>
        );
      },
      index: function Index() {
        const navigation = useNavigation();
        return (
          <>
            <Text>Index screen</Text>
            <Button
              title="Back from Index"
              accessibilityLabel="Back from Index"
              onPress={() => navigation.goBack()}
            />
          </>
        );
      },
    },
    { initialUrl: '/middle' }
  );

  expect(screen.getByText('Middle screen')).toBeVisible();
  await fireEvent.press(screen.getByTestId('index-tab'));
  expect(screen.getByText('Index screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Back from Index'));
  expect(screen.getByText('First screen')).toBeVisible();

  await fireEvent.press(screen.getByTestId('middle-tab'));
  expect(screen.getByText('Middle screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Back from Middle'));
  expect(screen.getByText('First screen')).toBeVisible();
});

it('goes back through distinct recent tabs with history', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'a-tab' }} />
        <Tabs.Screen name="b" options={{ tabBarButtonTestID: 'b-tab' }} />
        <Tabs.Screen name="c" options={{ tabBarButtonTestID: 'c-tab' }} />
      </Tabs>
    ),
    index: () => <Text>A screen</Text>,
    b: function B() {
      const navigation = useNavigation();
      return (
        <>
          <Text>B screen</Text>
          <Button
            title="Back from B"
            accessibilityLabel="Back from B"
            onPress={() => navigation.goBack()}
          />
        </>
      );
    },
    c: function C() {
      const navigation = useNavigation();
      return (
        <>
          <Text>C screen</Text>
          <Button
            title="Back from C"
            accessibilityLabel="Back from C"
            onPress={() => navigation.goBack()}
          />
        </>
      );
    },
  });

  expect(screen.getByText('A screen')).toBeVisible();
  await fireEvent.press(screen.getByTestId('b-tab'));
  await fireEvent.press(screen.getByTestId('c-tab'));
  await fireEvent.press(screen.getByTestId('b-tab'));
  expect(screen.getByText('B screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Back from B'));
  expect(screen.getByText('C screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Back from C'));
  expect(screen.getByText('A screen')).toBeVisible();
});

it('goes back through repeated tab visits with fullHistory', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="fullHistory">
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'a-tab' }} />
        <Tabs.Screen name="b" options={{ tabBarButtonTestID: 'b-tab' }} />
        <Tabs.Screen name="c" options={{ tabBarButtonTestID: 'c-tab' }} />
      </Tabs>
    ),
    index: () => <Text>A screen</Text>,
    b: function B() {
      const navigation = useNavigation();
      return (
        <>
          <Text>B screen</Text>
          <Button
            title="Back from B"
            accessibilityLabel="Back from B"
            onPress={() => navigation.goBack()}
          />
        </>
      );
    },
    c: function C() {
      const navigation = useNavigation();
      return (
        <>
          <Text>C screen</Text>
          <Button
            title="Back from C"
            accessibilityLabel="Back from C"
            onPress={() => navigation.goBack()}
          />
        </>
      );
    },
  });

  expect(screen.getByText('A screen')).toBeVisible();
  await fireEvent.press(screen.getByTestId('b-tab'));
  await fireEvent.press(screen.getByTestId('c-tab'));
  await fireEvent.press(screen.getByTestId('b-tab'));
  expect(screen.getByText('B screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Back from B'));
  expect(screen.getByText('C screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Back from C'));
  expect(screen.getByText('B screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Back from B'));
  expect(screen.getByText('A screen')).toBeVisible();
});

it('goes back by declaration order, including unvisited tabs', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="order">
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'first-tab' }} />
        <Tabs.Screen name="middle" options={{ tabBarButtonTestID: 'middle-tab' }} />
        <Tabs.Screen name="last" options={{ tabBarButtonTestID: 'last-tab' }} />
      </Tabs>
    ),
    index: () => <Text>First screen</Text>,
    middle: function Middle() {
      const navigation = useNavigation();
      return (
        <>
          <Text>Middle screen</Text>
          <Button
            title="Back from Middle"
            accessibilityLabel="Back from Middle"
            onPress={() => navigation.goBack()}
          />
        </>
      );
    },
    last: function Last() {
      const navigation = useNavigation();
      return (
        <>
          <Text>Last screen</Text>
          <Button
            title="Back from Last"
            accessibilityLabel="Back from Last"
            onPress={() => navigation.goBack()}
          />
        </>
      );
    },
  });

  expect(screen.getByText('First screen')).toBeVisible();
  await fireEvent.press(screen.getByTestId('last-tab'));
  expect(screen.getByText('Last screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Back from Last'));
  expect(screen.getByText('Middle screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Back from Middle'));
  expect(screen.getByText('First screen')).toBeVisible();
});

it('lets the parent stack handle Back with backBehavior none', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Landing screen</Text>
        <Link href="/tabs">Open tabs</Link>
      </>
    ),
    'tabs/_layout': () => (
      <Tabs backBehavior="none">
        <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'a-tab' }} />
        <Tabs.Screen name="b" options={{ tabBarButtonTestID: 'b-tab' }} />
      </Tabs>
    ),
    'tabs/index': () => <Text>A screen</Text>,
    'tabs/b': function B() {
      const navigation = useNavigation();
      return (
        <>
          <Text>B screen</Text>
          <Button
            title="Back from B"
            accessibilityLabel="Back from B"
            onPress={() => navigation.goBack()}
          />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByText('Open tabs'));
  expect(screen.getByText('A screen')).toBeVisible();
  await fireEvent.press(screen.getByTestId('b-tab'));
  expect(screen.getByText('B screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Back from B'));
  expect(screen.getByText('Landing screen')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('goes back to the layout anchor with backBehavior initialRoute', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'middle' },
        default: () => (
          <Tabs backBehavior="initialRoute">
            <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'first-tab' }} />
            <Tabs.Screen name="middle" options={{ tabBarButtonTestID: 'middle-tab' }} />
            <Tabs.Screen name="last" options={{ tabBarButtonTestID: 'last-tab' }} />
          </Tabs>
        ),
      },
      index: function First() {
        const navigation = useNavigation();
        return (
          <>
            <Text>First screen</Text>
            <Button
              title="Back from First"
              accessibilityLabel="Back from First"
              onPress={() => navigation.goBack()}
            />
          </>
        );
      },
      middle: () => <Text>Middle screen</Text>,
      last: function Last() {
        const navigation = useNavigation();
        return (
          <>
            <Text>Last screen</Text>
            <Button
              title="Back from Last"
              accessibilityLabel="Back from Last"
              onPress={() => navigation.goBack()}
            />
          </>
        );
      },
    },
    { initialUrl: '/last' }
  );

  expect(screen.getByText('Last screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Back from Last'));
  expect(screen.getByText('Middle screen')).toBeVisible();

  await fireEvent.press(screen.getByTestId('first-tab'));
  expect(screen.getByText('First screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Back from First'));
  expect(screen.getByText('Middle screen')).toBeVisible();
});

it('rejects href and tabBarButton on the same screen', async () => {
  await expect(
    renderRouter({
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="index" options={{ href: '/', tabBarButton: () => null }} />
        </Tabs>
      ),
      index: () => <Text>Home screen</Text>,
    })
  ).rejects.toThrow(new Error('Cannot use `href` and `tabBarButton` together.'));
});

it('redirects an undeclared root route to the first screen in a group tab', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="(feed)" options={{ tabBarButtonTestID: 'feed-tab' }} />
        <Tabs.Screen name="settings" options={{ tabBarButtonTestID: 'settings-tab' }} />
      </Tabs>
    ),
    index: () => <Text>Undeclared root screen</Text>,
    '(feed)/_layout': () => <Stack />,
    '(feed)/feed': () => <Text>Feed screen</Text>,
    settings: () => (
      <>
        <Text>Settings screen</Text>
        <Link href="/">Open root route</Link>
      </>
    ),
  });

  expect(screen.getByText('Feed screen')).toBeVisible();
  expect(screen.getByTestId('feed-tab')).toBeSelected();
  expect(screen.queryByText('Undeclared root screen')).toBeNull();
  expect(screen).toHavePathname('/feed');

  await fireEvent.press(screen.getByTestId('settings-tab'));
  expect(screen.getByText('Settings screen')).toBeVisible();

  await fireEvent.press(screen.getByText('Open root route'));
  expect(screen.getByText('Feed screen')).toBeVisible();
  expect(screen).toHavePathname('/feed');
});
