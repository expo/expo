import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { Button, Text, View, type ViewProps } from 'react-native';

import { useLocalSearchParams, useRouter, useSegments } from '../../hooks';
import { router } from '../../imperative-api';
import { Stack } from '../../layouts/Stack';
import { Link } from '../../link/Link';
import { renderRouter } from '../../testing-library';
import { useNavigation } from '../../useNavigation';
import { Pressable } from '../../views/Pressable';
import {
  TabList,
  TabSlot,
  TabTrigger,
  Tabs,
  type ExpoTabsScreenOptions,
  type TabTriggerSlotProps,
  useTabSlot,
  useTabTrigger,
  useTabsWithChildren,
  useTabsWithTriggers,
} from '../index';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('switches tabs using name-only triggers outside a hidden list', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList style={{ display: 'none' }}>
          <TabTrigger name="home" href="/" />
          <TabTrigger name="search" href="/search">
            <Text>Search declaration</Text>
          </TabTrigger>
        </TabList>
        <TabTrigger name="home">
          <Text>Open Home</Text>
        </TabTrigger>
        <TabTrigger name="search">
          <Text>Open Search</Text>
        </TabTrigger>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    search: () => <Text>Search screen</Text>,
  });

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.getByText('Search declaration', { includeHiddenElements: true })).not.toBeVisible();
  await fireEvent.press(screen.getByText('Open Search'));
  expect(screen.getByText('Search screen')).toBeVisible();
  expect(screen).toHavePathname('/search');

  await fireEvent.press(screen.getByText('Open Home'));
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('opens an object href with its path and query parameters on every switch', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/">
            <Text>Open Home</Text>
          </TabTrigger>
          <TabTrigger
            name="users"
            href={{ pathname: '/users/[id]', params: { id: '42', mode: 'edit' } }}>
            <Text>Open Users</Text>
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    'users/[id]': function User() {
      const { id, mode } = useLocalSearchParams();
      return (
        <View>
          <Text>User {id}</Text>
          <Text>Mode {mode}</Text>
        </View>
      );
    },
  });

  await fireEvent.press(screen.getByText('Open Users'));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Mode edit')).toBeVisible();
  expect(screen).toHavePathnameWithParams('/users/42?mode=edit');

  await fireEvent.press(screen.getByText('Open Home'));
  expect(screen.getByText('Home screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Users'));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Mode edit')).toBeVisible();
  expect(screen).toHavePathnameWithParams('/users/42?mode=edit');
});

it('resolves a relative trigger href from the tabs layout when a nested leaf is active', async () => {
  await renderRouter(
    {
      'directory/_layout': () => (
        <Tabs>
          <TabList>
            <TabTrigger name="page" href="/directory/page">
              <Text>Open Page</Text>
            </TabTrigger>
            <TabTrigger name="profile" href="./profile">
              <Text>Open Profile</Text>
            </TabTrigger>
          </TabList>
          <TabSlot />
        </Tabs>
      ),
      'directory/page/_layout': () => <Stack />,
      'directory/page/index': () => <Text>Page index</Text>,
      'directory/page/detail': () => <Text>Page detail</Text>,
      'directory/page/profile': () => <Text>Page profile</Text>,
      'directory/profile': () => <Text>Directory profile</Text>,
    },
    { initialUrl: '/directory/page/detail' }
  );

  expect(screen.getByText('Page detail')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Profile'));
  expect(screen.getByText('Directory profile')).toBeVisible();
  expect(screen).toHavePathname('/directory/profile');

  await fireEvent.press(screen.getByText('Open Page'));
  expect(screen.getByText('Page detail')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Profile'));
  expect(screen.getByText('Directory profile')).toBeVisible();
});

it('opens the group and parameter specified by each shared-route trigger', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <TabList>
            <TabTrigger name="apple" href="/(one)/apple">
              <Text>Open Apple</Text>
            </TabTrigger>
            <TabTrigger name="orange" href="/(two)/orange">
              <Text>Open Orange</Text>
            </TabTrigger>
          </TabList>
          <TabSlot />
        </Tabs>
      ),
      '(one,two)/[fruit]': function Fruit() {
        const [group] = useSegments();
        const { fruit } = useLocalSearchParams();
        return (
          <View>
            <Text>Group {group}</Text>
            <Text>Fruit {fruit}</Text>
          </View>
        );
      },
    },
    { initialUrl: '/(one)/apple' }
  );

  await fireEvent.press(screen.getByText('Open Orange'));
  expect(screen.getByText('Group (two)')).toBeVisible();
  expect(screen.getByText('Fruit orange')).toBeVisible();

  await fireEvent.press(screen.getByText('Open Apple'));
  expect(screen.getByText('Group (one)')).toBeVisible();
  expect(screen.getByText('Fruit apple')).toBeVisible();
});

it('opens a deep trigger in the active tab and keeps the previous screen in Back history', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <TabList>
            <TabTrigger name="banana" href="/banana/details" />
          </TabList>
          <TabTrigger name="banana">
            <Text>Open Banana details</Text>
          </TabTrigger>
          <TabSlot />
        </Tabs>
      ),
      'banana/_layout': () => <Stack />,
      'banana/index': () => <Text>Banana index</Text>,
      'banana/details': () => <Text>Banana details</Text>,
    },
    { initialUrl: '/banana' }
  );

  expect(screen.getByText('Banana index')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Banana details'));
  expect(screen.getByText('Banana details')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Banana index')).toBeVisible();
});

it('opens an external trigger without changing the selected tab or Back destination', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/" />
          <TabTrigger name="settings" href="/settings">
            <Text>Open Settings</Text>
          </TabTrigger>
          <TabTrigger name="help" href="https://example.com/help?from=tabs">
            <Text>Open Help</Text>
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  await fireEvent.press(screen.getByText('Open Help'));
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('https://example.com/help?from=tabs');
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen).toHavePathname('/');

  await fireEvent.press(screen.getByText('Open Settings'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('reads inherited trigger focus and switches parent tabs from a custom trigger', async () => {
  function ParentControls() {
    const { trigger, triggerProps, getTrigger } = useTabTrigger({ name: 'home' });
    return (
      <View>
        <Text>Fruit focus {String(getTrigger('fruit')?.isFocused)}</Text>
        <Text>Home focus {String(trigger?.isFocused)}</Text>
        <Text>Home control focus {String(triggerProps.isFocused)}</Text>
        <Pressable onPress={triggerProps.onPress}>
          <Text>Open outer Home</Text>
        </Pressable>
      </View>
    );
  }

  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <TabList>
            <TabTrigger name="home" href="/" />
            <TabTrigger name="fruit" href="/fruit">
              <Text>Open Fruit</Text>
            </TabTrigger>
          </TabList>
          <TabSlot />
        </Tabs>
      ),
      index: () => <Text>Home screen</Text>,
      'fruit/_layout': () => (
        <Tabs>
          <TabList>
            <TabTrigger name="apple" href="/fruit" />
            <TabTrigger name="pear" href="/fruit/pear">
              <Text>Open Pear</Text>
            </TabTrigger>
          </TabList>
          <ParentControls />
          <TabSlot />
        </Tabs>
      ),
      'fruit/index': () => <Text>Apple screen</Text>,
      'fruit/pear': () => <Text>Pear screen</Text>,
    },
    { initialUrl: '/fruit' }
  );

  expect(screen.getByText('Apple screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Pear'));
  expect(screen.getByText('Pear screen')).toBeVisible();
  expect(screen.getByText('Fruit focus true')).toBeVisible();
  expect(screen.getByText('Home focus false')).toBeVisible();
  expect(screen.getByText('Home control focus false')).toBeVisible();

  await fireEvent.press(screen.getByText('Open outer Home'));
  expect(screen.getByText('Home screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Fruit'));
  expect(screen.getByText('Pear screen')).toBeVisible();
});

// TODO: Forward the props of `Tabs asChild` to the wrapper.
it.skip('forwards Tabs asChild props to the wrapper while retaining navigation', async () => {
  function CustomTabs({ accessibilityLabel, children, ...props }: ViewProps) {
    return (
      <View {...props} accessibilityLabel={accessibilityLabel}>
        <Text testID="wrapper-label">Wrapper label {String(accessibilityLabel)}</Text>
        {children}
      </View>
    );
  }

  await renderRouter({
    _layout: () => (
      <Tabs asChild accessibilityLabel="Main tabs" testID="main-tabs">
        <CustomTabs>
          <TabList>
            <TabTrigger name="home" href="/" />
            <TabTrigger name="settings" href="/settings">
              <Text>Open Settings</Text>
            </TabTrigger>
          </TabList>
          <TabSlot />
        </CustomTabs>
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  expect(screen.getByText('Home screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Settings'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen.getByTestId('wrapper-label')).toHaveTextContent('Wrapper label Main tabs');
  expect(screen.getByTestId('main-tabs')).toHaveProp('accessibilityLabel', 'Main tabs');
});

it('forwards TabList asChild props and registers the wrapper’s triggers', async () => {
  function CustomList({ accessibilityLabel, children, ...props }: ViewProps) {
    return (
      <View {...props}>
        <Text>List label {accessibilityLabel}</Text>
        {children}
      </View>
    );
  }

  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList asChild accessibilityLabel="Main destinations">
          <CustomList>
            <TabTrigger name="home" href="/">
              <Text>Open Home</Text>
            </TabTrigger>
            <TabTrigger name="settings" href="/settings">
              <Text>Open Settings</Text>
            </TabTrigger>
          </CustomList>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  expect(screen.getByText('List label Main destinations')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Settings'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Home'));
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('forwards href and focus to a custom trigger, merges its style, and runs its press handler', async () => {
  const onPress = jest.fn();

  function CustomTrigger({
    href,
    isFocused,
    accessibilityLabel,
    onPress,
    style,
  }: TabTriggerSlotProps) {
    return (
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="tab"
        accessibilityState={{ selected: isFocused }}
        onPress={onPress}
        style={style}>
        <Text>Open Settings</Text>
        <Text>Settings href {href}</Text>
      </Pressable>
    );
  }

  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/">
            <Text>Open Home</Text>
          </TabTrigger>
          <TabTrigger asChild name="settings" href="/settings">
            <CustomTrigger accessibilityLabel="Settings" onPress={onPress} style={{ padding: 4 }} />
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  expect(screen.getByText('Settings href /settings')).toBeVisible();
  const settings = screen.getByRole('tab', { name: 'Settings', selected: false });
  expect(settings).toHaveStyle({
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 4,
  });

  await fireEvent.press(settings);
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen.getByRole('tab', { name: 'Settings', selected: true })).toBeVisible();

  await fireEvent.press(screen.getByText('Open Home'));
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.getByRole('tab', { name: 'Settings', selected: false })).toBeVisible();
});

it('retains a marked stack screen when resetOnFocus is false', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/">
            <Text>Open Home</Text>
          </TabTrigger>
          <TabTrigger name="library" href="/library" resetOnFocus={false}>
            <Text>Open Library</Text>
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    'library/_layout': () => <Stack />,
    'library/index': () => (
      <Link href="/library/details" push>
        Open Details
      </Link>
    ),
    'library/details': function Details() {
      const [draft, setDraft] = useState('Empty draft');
      return (
        <View>
          <Text>{draft}</Text>
          <Button testID="edit-draft" title="Edit draft" onPress={() => setDraft('Marked draft')} />
        </View>
      );
    },
  });

  await fireEvent.press(screen.getByText('Open Library'));
  await fireEvent.press(screen.getByText('Open Details'));
  await fireEvent.press(screen.getByTestId('edit-draft'));
  expect(screen.getByText('Marked draft')).toBeVisible();

  await fireEvent.press(screen.getByText('Open Home'));
  expect(screen.getByText('Home screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Library'));
  expect(screen.getByText('Marked draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Open Details')).toBeVisible();
});

it('resets a shallow trigger to its stack index when switching back to the tab', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/">
            <Text>Open Home</Text>
          </TabTrigger>
          <TabTrigger name="library" href="/library" resetOnFocus>
            <Text>Open Library</Text>
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    'library/_layout': () => <Stack />,
    'library/index': () => (
      <Link href="/library/details" push>
        Open Details
      </Link>
    ),
    'library/details': () => <Text>Library details</Text>,
  });

  await fireEvent.press(screen.getByText('Open Library'));
  await fireEvent.press(screen.getByText('Open Details'));
  expect(screen.getByText('Library details')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Home'));
  expect(screen.getByText('Home screen')).toBeVisible();

  await fireEvent.press(screen.getByText('Open Library'));
  expect(screen.getByText('Open Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('resets the stack before opening a deep trigger on a tab switch', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/">
            <Text>Open Home</Text>
          </TabTrigger>
          <TabTrigger name="library" href="/library/details" resetOnFocus>
            <Text>Open Library</Text>
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    'library/_layout': () => <Stack />,
    'library/index': () => <Text>Library index</Text>,
    'library/details': () => (
      <Link href="/library/page" push>
        Open Library page
      </Link>
    ),
    'library/page': () => <Text>Library page</Text>,
  });

  await fireEvent.press(screen.getByText('Open Library'));
  await fireEvent.press(screen.getByText('Open Library page'));
  expect(screen.getByText('Library page')).toBeVisible();

  await fireEvent.press(screen.getByText('Open Home'));
  await fireEvent.press(screen.getByText('Open Library'));
  expect(screen.getByText('Open Library page')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('pops the active tab’s child stack to its index on a retap', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/" />
          <TabTrigger name="library" href="/library" testID="open-library" />
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    'library/_layout': () => <Stack />,
    'library/index': () => (
      <Link href="/library/one" push>
        Open Detail One
      </Link>
    ),
    'library/one': () => (
      <Link href="/library/two" push>
        Open Detail Two
      </Link>
    ),
    'library/two': () => <Text>Detail Two screen</Text>,
  });

  await userEvent.press(screen.getByTestId('open-library'));
  await fireEvent.press(screen.getByText('Open Detail One'));
  await fireEvent.press(screen.getByText('Open Detail Two'));
  expect(screen.getByText('Detail Two screen')).toBeVisible();

  await userEvent.press(screen.getByTestId('open-library'));
  await waitFor(() => expect(screen.getByText('Open Detail One')).toBeVisible());
  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('keeps the active child stack when the trigger press handler prevents default', async () => {
  let prevented = false;
  const event = {
    preventDefault: () => {
      prevented = true;
    },
    isDefaultPrevented: () => prevented,
  };

  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/" />
          <TabTrigger name="library" href="/library" testID="open-library" />
        </TabList>
        <TabTrigger name="library" testID="stay-in-library" onPress={(e) => e.preventDefault()} />
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    'library/_layout': () => <Stack />,
    'library/index': () => (
      <Link href="/library/details" push>
        Open Details
      </Link>
    ),
    'library/details': () => <Text>Library details</Text>,
  });

  await userEvent.press(screen.getByTestId('open-library'));
  await fireEvent.press(screen.getByText('Open Details'));
  expect(screen.getByText('Library details')).toBeVisible();

  await fireEvent.press(screen.getByTestId('stay-in-library'), event);
  await act(() => jest.advanceTimersToNextFrame());
  expect(prevented).toBe(true);
  expect(screen.getByText('Library details')).toBeVisible();

  await userEvent.press(screen.getByTestId('open-library'));
  await waitFor(() => expect(screen.getByText('Open Details')).toBeVisible());
});

it('resets an inactive tab on long press without running its press handler', async () => {
  const onPress = jest.fn();
  const onLongPress = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/" testID="open-home" />
          <TabTrigger
            name="library"
            href="/library"
            resetOnFocus
            testID="open-library"
            onPress={onPress}
            onLongPress={onLongPress}
          />
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    'library/_layout': () => <Stack />,
    'library/index': () => (
      <View>
        <Text>Library Index</Text>
        <Link href="/library/details" push>
          Open Details
        </Link>
      </View>
    ),
    'library/details': () => <Text>Library Details</Text>,
  });

  await userEvent.press(screen.getByTestId('open-library'));
  await fireEvent.press(screen.getByText('Open Details'));
  expect(screen.getByText('Library Details')).toBeVisible();
  await userEvent.press(screen.getByTestId('open-home'));
  expect(screen.getByText('Home screen')).toBeVisible();
  onPress.mockClear();

  await userEvent.longPress(screen.getByTestId('open-library'));
  expect(onLongPress).toHaveBeenCalledTimes(1);
  expect(onPress).not.toHaveBeenCalled();
  expect(screen.getByText('Library Index')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();
});

// TODO: A screen `tabPress` listener can prevent the tab change.
it.skip('keeps the current tab when a screen listener prevents tabPress', async () => {
  const onTabPress = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs
        options={{
          screenListeners: ({ route }) => ({
            tabPress: (event) => {
              event.preventDefault();
              onTabPress(route.name, event.defaultPrevented);
            },
          }),
        }}>
        <TabList>
          <TabTrigger name="home" href="/" />
          <TabTrigger name="settings" href="/settings" testID="open-settings" />
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => (
      <View>
        <Text>Home screen</Text>
        <Link href="/settings">Settings link</Link>
      </View>
    ),
    settings: () => <Text>Settings screen</Text>,
  });

  await fireEvent.press(screen.getByText('Settings link'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();

  await fireEvent.press(screen.getByTestId('open-settings'));
  expect(onTabPress).toHaveBeenCalledTimes(1);
  expect(onTabPress).toHaveBeenCalledWith('settings', true);
  expect(screen).toHavePathname('/');
  expect(screen.getByText('Home screen')).toBeVisible();
});

// TODO: The screen listener gets `tabPress` on the first press of an unvisited tab.
it.skip('delivers tabPress to the screen listener on the first press of an unvisited tab', async () => {
  const onTabPress = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs
        options={{ screenListeners: ({ route }) => ({ tabPress: () => onTabPress(route.name) }) }}>
        <TabList>
          <TabTrigger name="home" href="/" />
          <TabTrigger name="settings" href="/settings" testID="open-settings" />
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  expect(screen.getByText('Home screen')).toBeVisible();
  await userEvent.press(screen.getByTestId('open-settings'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(onTabPress).toHaveBeenCalledTimes(1);
  expect(onTabPress).toHaveBeenCalledWith('settings');
});

// TODO: The screen listener gets `tabLongPress` on the first long press of an unvisited tab.
it.skip('delivers tabLongPress to the screen listener on the first long press of an unvisited tab', async () => {
  const onTabLongPress = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs
        options={{
          screenListeners: ({ route }) => ({ tabLongPress: () => onTabLongPress(route.name) }),
        }}>
        <TabList>
          <TabTrigger name="home" href="/" />
          <TabTrigger name="settings" href="/settings" testID="open-settings" />
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  expect(screen.getByText('Home screen')).toBeVisible();
  await userEvent.longPress(screen.getByTestId('open-settings'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(onTabLongPress).toHaveBeenCalledTimes(1);
  expect(onTabLongPress).toHaveBeenCalledWith('settings');
});

it('delivers tabLongPress to the screen listener of a visited tab', async () => {
  const onTabLongPress = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs
        options={{
          screenListeners: ({ route }) => ({ tabLongPress: () => onTabLongPress(route.name) }),
        }}>
        <TabList>
          <TabTrigger name="home" href="/">
            <Text>Open Home</Text>
          </TabTrigger>
          <TabTrigger name="settings" href="/settings">
            <Text>Open Settings</Text>
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  await userEvent.press(screen.getByText('Open Settings'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  await userEvent.press(screen.getByText('Open Home'));
  expect(screen.getByText('Home screen')).toBeVisible();

  await userEvent.longPress(screen.getByText('Open Settings'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(onTabLongPress).toHaveBeenCalledTimes(1);
  expect(onTabLongPress).toHaveBeenCalledWith('settings');
});

it('passes focus, index, and the detach option to a custom slot renderer', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/">
            <Text>Open Home</Text>
          </TabTrigger>
          <TabTrigger name="settings" href="/settings">
            <Text>Open Settings</Text>
          </TabTrigger>
        </TabList>
        <TabSlot
          detachInactiveScreens={false}
          renderFn={(descriptor, { index, isFocused, detachInactiveScreens }) => (
            <View>
              <Text>
                {descriptor.route.name} index {index}, focused {String(isFocused)}, detach{' '}
                {String(detachInactiveScreens)}
              </Text>
              {isFocused && descriptor.render()}
            </View>
          )}
        />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  expect(screen.getByText('index index 0, focused true, detach false')).toBeVisible();
  expect(screen.getByText('Home screen')).toBeVisible();

  await fireEvent.press(screen.getByText('Open Settings'));
  expect(screen.getByText('settings index 1, focused true, detach false')).toBeVisible();
  expect(screen.getByText('index index 0, focused false, detach false')).toBeVisible();
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen.queryByText('Home screen', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByText('Open Home'));
  expect(screen.getByText('index index 0, focused true, detach false')).toBeVisible();
  expect(screen.getByText('settings index 1, focused false, detach false')).toBeVisible();
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.queryByText('Settings screen', { includeHiddenElements: true })).toBeNull();
});

it('passes the native detach default to a custom slot renderer', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/" />
        </TabList>
        <TabSlot
          renderFn={(_descriptor, { detachInactiveScreens }) => (
            <Text>detach {String(detachInactiveScreens)}</Text>
          )}
        />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
  });

  expect(screen.getByText('detach true')).toBeVisible();
});

// TODO: `loaded` is `false` until the tab first gets focus.
it.skip('reports an inactive anchored tab as unloaded until it first receives focus', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'index' },
        default: () => (
          <Tabs>
            <TabList>
              <TabTrigger name="home" href="/" />
              <TabTrigger name="settings" href="/settings">
                <Text>Open Settings</Text>
              </TabTrigger>
            </TabList>
            <TabSlot
              renderFn={(descriptor, { isFocused, loaded }) => (
                <View>
                  <Text testID={`${descriptor.route.name}-loaded`}>
                    {descriptor.route.name} loaded {String(loaded)}
                  </Text>
                  {isFocused && descriptor.render()}
                </View>
              )}
            />
          </Tabs>
        ),
      },
      index: () => <Text>Home screen</Text>,
      settings: () => <Text>Settings screen</Text>,
    },
    { initialUrl: '/settings' }
  );

  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen.getByTestId('index-loaded')).toHaveTextContent('index loaded false');

  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.getByTestId('index-loaded')).toHaveTextContent('index loaded true');

  await fireEvent.press(screen.getByText('Open Settings'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen.getByTestId('index-loaded')).toHaveTextContent('index loaded true');
});

it('leaves an unvisited anchored screen unmounted by default', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'index' },
        default: () => (
          <Tabs>
            <TabList>
              <TabTrigger name="home" href="/" />
              <TabTrigger name="settings" href="/settings" />
            </TabList>
            <TabSlot />
          </Tabs>
        ),
      },
      index: () => <Text>Home screen</Text>,
      settings: () => <Text>Settings screen</Text>,
    },
    { initialUrl: '/settings' }
  );

  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen.queryByText('Home screen', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('mounts an unvisited anchored screen with lazy disabled and hides it until focus', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'index' },
        default: () => (
          <Tabs
            options={{
              screenOptions: { lazy: false, title: 'Eager tab', action: { type: 'JUMP_TO' } },
            }}>
            <TabList>
              <TabTrigger name="home" href="/" />
              <TabTrigger name="settings" href="/settings" />
            </TabList>
            <TabSlot />
          </Tabs>
        ),
      },
      index: () => <Text>Home screen</Text>,
      settings: () => <Text>Settings screen</Text>,
    },
    { initialUrl: '/settings' }
  );

  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen.getByText('Home screen', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('discards local screen state with unmountOnBlur enabled', async () => {
  // The cast is needed because `unmountOnBlur` is read from screen options at runtime, but the
  // screen options type omits it.
  const screenOptions = { unmountOnBlur: true } as unknown as ExpoTabsScreenOptions;
  await renderRouter({
    _layout: () => (
      <Tabs options={{ screenOptions }}>
        <TabList>
          <TabTrigger name="home" href="/" />
          <TabTrigger name="settings" href="/settings">
            <Text>Open Settings</Text>
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: function Home() {
      const [draft, setDraft] = useState('Empty Home draft');
      return (
        <View>
          <Text>{draft}</Text>
          <Button title="Edit Home draft" onPress={() => setDraft('Saved Home draft')} />
        </View>
      );
    },
    settings: () => <Text>Settings screen</Text>,
  });

  await fireEvent.press(screen.getByRole('button', { name: /^edit home draft$/i }));
  expect(screen.getByText('Saved Home draft')).toBeVisible();

  await fireEvent.press(screen.getByText('Open Settings'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen.queryByText('Saved Home draft', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Empty Home draft')).toBeVisible();
});

it('preserves local screen state in a custom wrapper using useTabSlot', async () => {
  function CustomSlot() {
    return <View accessibilityLabel="Tab content">{useTabSlot()}</View>;
  }

  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/">
            <Text>Open Home</Text>
          </TabTrigger>
          <TabTrigger name="settings" href="/settings">
            <Text>Open Settings</Text>
          </TabTrigger>
        </TabList>
        <CustomSlot />
      </Tabs>
    ),
    index: function Home() {
      const [draft, setDraft] = useState('Empty draft');
      return (
        <View>
          <Text>{draft}</Text>
          <Button
            testID="edit-home-draft"
            title="Edit Home draft"
            onPress={() => setDraft('Saved Home draft')}
          />
        </View>
      );
    },
    settings: () => <Text>Settings screen</Text>,
  });

  await fireEvent.press(screen.getByTestId('edit-home-draft'));
  expect(screen.getByText('Saved Home draft')).toBeVisible();

  await fireEvent.press(screen.getByText('Open Settings'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen.getByText('Saved Home draft', { includeHiddenElements: true })).not.toBeVisible();

  await fireEvent.press(screen.getByText('Open Home'));
  expect(screen.getByText('Saved Home draft')).toBeVisible();
  expect(screen.getByText('Settings screen', { includeHiddenElements: true })).not.toBeVisible();
});

it('builds a working navigator from children supplied to useTabsWithChildren', async () => {
  await renderRouter({
    _layout: function Layout() {
      const children = (
        <>
          <TabList>
            <TabTrigger name="home" href="/">
              <Text>Open Home</Text>
            </TabTrigger>
            <TabTrigger name="settings" href="/settings?mode=advanced">
              <Text>Open Settings</Text>
            </TabTrigger>
          </TabList>
          <TabSlot />
        </>
      );
      const { NavigationContent } = useTabsWithChildren({ children });
      return <NavigationContent>{children}</NavigationContent>;
    },
    index: () => <Text>Home screen</Text>,
    settings: function Settings() {
      const { mode } = useLocalSearchParams();
      return <Text>Settings mode {mode}</Text>;
    },
  });

  expect(screen.getByText('Home screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Settings'));
  expect(screen.getByText('Settings mode advanced')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Home'));
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('builds a navigator from explicit triggers and resets a stack via switchTab options', async () => {
  function Controls() {
    const { switchTab } = useTabTrigger({ name: 'home' });
    return (
      <View>
        <Button testID="open-home" title="Open Home" onPress={() => switchTab('home', {})} />
        <Button
          testID="open-library"
          title="Open Library"
          onPress={() => switchTab('library', { resetOnFocus: true })}
        />
      </View>
    );
  }

  await renderRouter({
    _layout: function Layout() {
      const { NavigationContent } = useTabsWithTriggers({
        triggers: [
          { type: 'internal', name: 'home', href: '/' },
          { type: 'internal', name: 'library', href: '/library' },
        ],
      });
      return (
        <NavigationContent>
          <Controls />
          <TabSlot />
        </NavigationContent>
      );
    },
    index: () => <Text>Home screen</Text>,
    'library/_layout': () => <Stack />,
    'library/index': () => (
      <Link href="/library/details" push>
        Open Details
      </Link>
    ),
    'library/details': () => <Text>Library details</Text>,
  });

  await fireEvent.press(screen.getByTestId('open-library'));
  await fireEvent.press(screen.getByText('Open Details'));
  expect(screen.getByText('Library details')).toBeVisible();
  await fireEvent.press(screen.getByTestId('open-home'));
  expect(screen.getByText('Home screen')).toBeVisible();

  await fireEvent.press(screen.getByTestId('open-library'));
  expect(screen.getByText('Open Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('uses the updated declaration order for Back with order behavior', async () => {
  await renderRouter(
    {
      _layout: function Layout() {
        const apple = <TabTrigger key="apple" name="apple" href="/apple" />;
        const orange = <TabTrigger key="orange" name="orange" href="/orange" />;
        const pear = <TabTrigger key="pear" name="pear" href="/pear" />;
        const [triggers, setTriggers] = useState([apple, orange, pear]);
        return (
          <Tabs options={{ backBehavior: 'order' }}>
            <TabList>{triggers}</TabList>
            <TabSlot />
            <Button
              testID="reorder-tabs"
              title="Reorder tabs"
              onPress={() => setTriggers([orange, apple, pear])}
            />
          </Tabs>
        );
      },
      apple: () => <Text>Apple screen</Text>,
      orange: () => <Text>Orange screen</Text>,
      pear: () => <Text>Pear screen</Text>,
    },
    { initialUrl: '/pear' }
  );

  expect(screen.getByText('Pear screen')).toBeVisible();
  await fireEvent.press(screen.getByTestId('reorder-tabs'));
  expect(screen.getByText('Pear screen')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Apple screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Orange screen')).toBeVisible();
});

it('keeps only the latest visit to each tab in history after reordering declarations', async () => {
  await renderRouter(
    {
      _layout: function Layout() {
        const a = (
          <TabTrigger key="a" name="a" href="/a">
            <Text>Open A</Text>
          </TabTrigger>
        );
        const b = (
          <TabTrigger key="b" name="b" href="/b">
            <Text>Open B</Text>
          </TabTrigger>
        );
        const c = (
          <TabTrigger key="c" name="c" href="/c">
            <Text>Open C</Text>
          </TabTrigger>
        );
        const [triggers, setTriggers] = useState([a, b, c]);
        return (
          <Tabs options={{ backBehavior: 'history' }}>
            <TabList>{triggers}</TabList>
            <TabSlot />
            <Button
              testID="reorder-tabs"
              title="Reorder tabs"
              onPress={() => setTriggers([c, b, a])}
            />
          </Tabs>
        );
      },
      a: () => <Text>A screen</Text>,
      b: () => <Text>B screen</Text>,
      c: () => <Text>C screen</Text>,
    },
    { initialUrl: '/a' }
  );

  expect(screen.getByText('A screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open B'));
  expect(screen.getByText('B screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open C'));
  expect(screen.getByText('C screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open B'));
  await fireEvent.press(screen.getByTestId('reorder-tabs'));
  expect(screen.getByText('B screen')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('C screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('A screen')).toBeVisible();
});

it('starts at the configured tab anchor without a Back target or warning', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'settings' },
        default: () => (
          <Tabs>
            <TabList>
              <TabTrigger name="home" href="/" />
              <TabTrigger name="settings" href="/settings" />
            </TabList>
            <TabSlot />
          </Tabs>
        ),
      },
      index: () => <Text>Home screen</Text>,
      settings: () => <Text>Settings screen</Text>,
    },
    { initialUrl: '/settings' }
  );

  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
  expect(warn).not.toHaveBeenCalled();
});

it('uses the configured tab anchor for Back when backBehavior is omitted', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: {
      unstable_settings: { anchor: 'settings' },
      default: () => (
        <Tabs>
          <TabList>
            <TabTrigger name="home" href="/" />
            <TabTrigger name="settings" href="/settings" />
          </TabList>
          <TabSlot />
        </Tabs>
      ),
    },
    index: function Home() {
      const { back } = useRouter();
      return <Button testID="back-from-home" title="Back from Home" onPress={() => back()} />;
    },
    settings: () => <Text>Settings screen</Text>,
  });

  expect(screen.getByTestId('back-from-home')).toBeVisible();
  await fireEvent.press(screen.getByTestId('back-from-home'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
  expect(warn).not.toHaveBeenCalled();
});

it('warns about a trigger that points to a not-found route and keeps valid tabs usable', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/">
            <Text>Open Home</Text>
          </TabTrigger>
          <TabTrigger name="settings" href="/settings">
            <Text>Open Settings</Text>
          </TabTrigger>
          <TabTrigger name="apple" href="/apple" />
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  expect(warn).toHaveBeenCalledWith(
    "Tab trigger 'apple' has the href '/apple' which points to a +not-found route."
  );
  expect(screen.getByText('Home screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Settings'));
  expect(screen.getByText('Settings screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Home'));
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('rejects two triggers that map to the same dynamic sub-segment', async () => {
  await expect(
    renderRouter(
      {
        _layout: () => (
          <Tabs>
            <TabList>
              <TabTrigger name="apple" href="/apple" />
              <TabTrigger name="orange" href="/orange" />
            </TabList>
            <TabSlot />
          </Tabs>
        ),
        '[fruit]': () => <Text>Fruit screen</Text>,
      },
      { initialUrl: '/apple' }
    )
  ).rejects.toMatchObject({
    message:
      'A navigator cannot contain multiple trigger components that map to the same sub-segment. Consider adding a shared group and assigning a group to each trigger. Conflicting triggers:\n\t{"name":"apple","href":"/apple"} and {"name":"orange","href":"/orange"}.\nBoth triggers map to route [fruit].',
  });
});

it('rejects parent directory hrefs even when they would end inside the tabs layout', async () => {
  await expect(
    renderRouter(
      {
        'directory/_layout': () => (
          <Tabs>
            <TabList>
              <TabTrigger name="index" href="/directory" />
              <TabTrigger name="profile" href="../directory/profile" />
            </TabList>
            <TabSlot />
          </Tabs>
        ),
        'directory/index': () => <Text>Directory screen</Text>,
        'directory/profile': () => <Text>Profile screen</Text>,
      },
      { initialUrl: '/directory' }
    )
  ).rejects.toMatchObject({ message: 'Trigger href cannot link to a parent directory' });
});

it('redirects an untriggered route to a file route configured as the initial route', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'second' },
        default: () => (
          // The cast simulates a stale prop supplied by untyped JavaScript.
          <Tabs options={{ initialRouteName: 'index' } as never}>
            <TabList>
              <TabTrigger name="index" href="/" />
              <TabTrigger name="second" href="/second" />
            </TabList>
            <TabSlot />
          </Tabs>
        ),
      },
      index: () => <Text testID="index">Index</Text>,
      second: () => <Text testID="second">Second</Text>,
      hidden: () => <Text testID="hidden">Hidden</Text>,
    },
    { initialUrl: '/hidden' }
  );

  expect(screen).toHavePathname('/second');
  expect(screen.getByTestId('second')).toBeVisible();
});

it('redirects an untriggered route to a directory index configured as the initial route', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'second/index' },
        default: () => (
          // The cast simulates a stale prop supplied by untyped JavaScript.
          <Tabs options={{ initialRouteName: 'index' } as never}>
            <TabList>
              <TabTrigger name="index" href="/" />
              <TabTrigger name="second" href="/second" />
            </TabList>
            <TabSlot />
          </Tabs>
        ),
      },
      index: () => <Text testID="index">Index</Text>,
      'second/index': () => <Text testID="second">Second</Text>,
      hidden: () => <Text testID="hidden">Hidden</Text>,
    },
    { initialUrl: '/hidden' }
  );

  expect(screen).toHavePathname('/second');
  expect(screen.getByTestId('second')).toBeVisible();
});

it('pressing an inherited deep trigger resolves its href in the focused parent tab', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <TabList>
            <TabTrigger name="a" href="/a/b" />
          </TabList>
          <TabSlot />
        </Tabs>
      ),
      'a/_layout': () => (
        <Tabs>
          <TabList>
            <TabTrigger name="index" href="/a" />
            <TabTrigger name="b" href="/a/b" />
          </TabList>
          <TabTrigger name="a" testID="deep-parent-trigger" />
          <TabSlot />
        </Tabs>
      ),
      'a/index': () => <Text testID="a-index">A</Text>,
      'a/b': () => <Text testID="a-b">B</Text>,
    },
    { initialUrl: '/a' }
  );

  await fireEvent.press(screen.getByTestId('deep-parent-trigger'));
  expect(screen.getByTestId('a-b')).toBeVisible();
});

it('works with nested layouts', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="index" href="/(group)">
            <Text>Index</Text>
          </TabTrigger>
          <TabTrigger name="page" testID="goto-page" href="/page">
            <Text>Page</Text>
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    '(group)/_layout': () => <Stack />,
    '(group)/index': () => <Text testID="index">Index</Text>,
    page: () => <Text testID="page">Page</Text>,
  });

  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHaveSegments(['(group)']);

  await fireEvent.press(screen.getByTestId('goto-page'));
  expect(screen.getByTestId('page')).toBeVisible();
  expect(screen).toHaveSegments(['page']);
});

it('redirects a deep link from a filesystem route without a trigger', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <TabList>
            <TabTrigger name="index" href="/" />
          </TabList>
          <TabSlot />
        </Tabs>
      ),
      index: () => <Text testID="index">Index</Text>,
      hidden: () => <Text testID="hidden">Hidden</Text>,
    },
    { initialUrl: '/hidden' }
  );

  expect(screen).toHavePathname('/');
  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen.queryByTestId('hidden')).toBeNull();
});

it('falls back to the first trigger when the initial route has no trigger', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'hidden' },
        default: () => (
          <Tabs>
            <TabList>
              <TabTrigger name="index" href="/" />
              <TabTrigger name="visible" href="/visible" />
            </TabList>
            <TabSlot />
          </Tabs>
        ),
      },
      index: () => <Text testID="index">Index</Text>,
      visible: () => <Text testID="visible">Visible</Text>,
      hidden: () => <Text testID="hidden">Hidden</Text>,
    },
    { initialUrl: '/hidden' }
  );

  expect(screen).toHavePathname('/');
  expect(screen.getByTestId('index')).toBeVisible();
});

it('redirects an untriggered root route to the first screen in a group tab', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="(feed)" href="/feed" />
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text testID="untriggered-root">Index</Text>,
    '(feed)/_layout': () => <Stack />,
    '(feed)/feed': () => <Text testID="feed">Feed</Text>,
  });

  expect(screen).toHavePathname('/feed');
  expect(screen.getByTestId('feed')).toBeVisible();
  expect(screen.queryByTestId('untriggered-root')).toBeNull();
});

it('throws when the configured initial route does not exist', async () => {
  await expect(
    async () =>
      await renderRouter({
        _layout: {
          unstable_settings: { anchor: 'missing' },
          default: () => (
            <Tabs>
              <TabList>
                <TabTrigger name="index" href="/" />
                <TabTrigger name="second" href="/second" />
              </TabList>
              <TabSlot />
            </Tabs>
          ),
        },
        index: () => <Text testID="index">Index</Text>,
        second: () => <Text testID="second">Second</Text>,
      })
  ).rejects.toMatchObject({
    message:
      'The initial route name "missing" was not found in the layout at "./_layout.js". Available routes are: "index", "second". Set `unstable_settings.anchor` to the name of a route in this layout.',
  });
});

it('passes query params to a direct child navigator', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="index" testID="goto-index" href="/" />
          <TabTrigger name="movies" testID="goto-movies" href="/movies?filter=recent" />
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => null,
    'movies/_layout': function MoviesLayout() {
      return <Stack />;
    },
    'movies/index': function Movies() {
      const { filter } = useLocalSearchParams();
      return <Text testID="filter">{filter}</Text>;
    },
  });

  await fireEvent.press(screen.getByTestId('goto-movies'));
  expect(screen.getByTestId('filter')).toHaveTextContent('recent');
});

it('can reference a parent trigger from tabs nested three navigators deep', async () => {
  function ParentTab({ accessibilityLabel, isFocused, onPress }: TabTriggerSlotProps) {
    return (
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="tab"
        accessibilityState={{ selected: isFocused }}
        onPress={onPress}
      />
    );
  }

  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <TabList>
            <TabTrigger name="index" href="/" />
            <TabTrigger name="fruit" href="/fruit" />
          </TabList>
          <TabSlot />
        </Tabs>
      ),
      index: () => <Text testID="index">Index</Text>,
      'fruit/_layout': () => (
        <Tabs>
          <TabList>
            <TabTrigger name="apple" href="/fruit/apple" />
          </TabList>
          <TabSlot />
        </Tabs>
      ),
      'fruit/apple/_layout': () => (
        <Tabs>
          <TabList>
            <TabTrigger name="red" href="/fruit/apple/red" />
          </TabList>
          <TabTrigger name="fruit" asChild>
            <ParentTab accessibilityLabel="Fruit" />
          </TabTrigger>
          <TabTrigger name="index" asChild>
            <ParentTab accessibilityLabel="Index" />
          </TabTrigger>
          <TabSlot />
        </Tabs>
      ),
      'fruit/apple/red': () => <Text testID="red">Red Apple</Text>,
    },
    { initialUrl: '/fruit/apple/red' }
  );

  expect(screen.getByRole('tab', { name: 'Fruit', selected: true })).toBeVisible();
  const index = screen.getByRole('tab', { name: 'Index', selected: false });
  expect(index).toBeVisible();
  await fireEvent.press(index);
  expect(screen.getByTestId('index')).toBeVisible();
});

it('hides a trigger when its screen sets hidden options', async () => {
  function Second() {
    const navigation = useNavigation();
    useEffect(() => navigation.setOptions({ hidden: true }), [navigation]);
    return <Text testID="second">Second</Text>;
  }

  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <TabList>
            <TabTrigger name="index" href="/" testID="goto-index" />
            <TabTrigger name="second" href="/second" testID="goto-second" />
          </TabList>
          <TabSlot />
        </Tabs>
      ),
      index: () => <Text testID="index">Index</Text>,
      second: Second,
    },
    { initialUrl: '/second' }
  );

  expect(screen.queryByTestId('goto-second')).toBeNull();
  expect(screen).toHavePathname('/');
  expect(screen.getByTestId('index')).toBeVisible();
});

it('does not hide an inherited trigger when a nested screen is hidden', async () => {
  function HiddenTab() {
    const navigation = useNavigation();
    useEffect(() => navigation.setOptions({ hidden: true }), [navigation]);
    return <Text>Hidden</Text>;
  }

  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <TabList>
            <TabTrigger name="a" href="/a" />
            <TabTrigger name="b" href="/b" />
          </TabList>
          <TabSlot />
        </Tabs>
      ),
      'a/_layout': () => (
        <Tabs>
          <TabList>
            <TabTrigger name="index" href="/a" />
            <TabTrigger name="y" href="/a/y" />
          </TabList>
          <TabTrigger name="b" testID="outer-b" />
          <TabSlot />
        </Tabs>
      ),
      'a/index': () => <Text>A</Text>,
      'a/y': HiddenTab,
      b: () => <Text>B</Text>,
    },
    { initialUrl: '/a/y' }
  );

  expect(screen.getByTestId('outer-b')).toBeVisible();
});

it('exposes hidden options from useTabTrigger', async () => {
  function Second() {
    const navigation = useNavigation();
    useEffect(() => navigation.setOptions({ hidden: true }), [navigation]);
    return <Text>Second</Text>;
  }

  function CustomTrigger() {
    const { trigger, getTrigger } = useTabTrigger({ name: 'second' });
    return (
      <Text testID="custom-trigger">
        {String(trigger?.hidden)} {String(getTrigger('second')?.hidden)}
      </Text>
    );
  }

  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <TabList>
            <TabTrigger name="index" href="/" />
            <TabTrigger name="second" href="/second" />
          </TabList>
          <CustomTrigger />
          <TabSlot />
        </Tabs>
      ),
      index: () => <Text>Index</Text>,
      second: Second,
    },
    { initialUrl: '/second' }
  );

  expect(screen.getByTestId('custom-trigger')).toHaveTextContent('true true');
});

it('does not allow for nested triggers with the same name', async () => {
  await expect(async () => {
    await renderRouter(
      {
        _layout: () => (
          <Tabs>
            <TabSlot />
            <TabList>
              <TabTrigger name="one" href="/">
                <Text>One</Text>
              </TabTrigger>
              <TabTrigger name="duplicate" href="/two">
                <Text>Two</Text>
              </TabTrigger>
            </TabList>
          </Tabs>
        ),
        index: () => <Text testID="index">index</Text>,
        '/two/_layout': () => (
          <Tabs>
            <TabSlot />
            <TabList>
              <TabTrigger name="duplicate" href="http://expo.dev">
                <Text>Two</Text>
              </TabTrigger>
            </TabList>
          </Tabs>
        ),
      },
      {
        initialUrl: '/two',
      }
    );
  }).rejects.toThrow(
    new Error(
      'Trigger {"name":"duplicate","href":"http://expo.dev"} has the same name as parent trigger {"name":"duplicate","href":"/two"}. Triggers must have unique names.'
    )
  );
});

it('does not allow trigger hrefs outside a nested tabs layout', async () => {
  await expect(
    async () =>
      await renderRouter(
        {
          _layout: () => <Stack />,
          'fruit/_layout': () => (
            <Tabs>
              <TabList>
                <TabTrigger name="apple" href="/other/apple" />
              </TabList>
              <TabSlot />
            </Tabs>
          ),
          'fruit/apple': () => null,
          'other/_layout': () => <Stack />,
          'other/apple': () => null,
        },
        { initialUrl: '/fruit/apple' }
      )
  ).rejects.toThrow(
    new Error(
      `Tab trigger 'apple' with href '/other/apple' must point to a route within the tabs layout.`
    )
  );
});

it('resolves a deep trigger again when switching back to a visited stack', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/">
            <Text>Open Home</Text>
          </TabTrigger>
          <TabTrigger name="banana" href="/banana/taste">
            <Text>Open Banana</Text>
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    'banana/_layout': () => <Stack />,
    'banana/index': () => <Text>Banana index</Text>,
    'banana/[detail]': function Detail() {
      const { detail } = useLocalSearchParams();
      return <Text>Banana detail {detail}</Text>;
    },
    'banana/shape': () => <Text>Banana shape</Text>,
  });

  await fireEvent.press(screen.getByText('Open Banana'));
  expect(screen.getByText('Banana detail taste')).toBeVisible();
  await act(() => router.push('/banana/shape'));
  expect(screen.getByText('Banana shape')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Home'));
  expect(screen.getByText('Home screen')).toBeVisible();

  await fireEvent.press(screen.getByText('Open Banana'));
  expect(screen.getByText('Banana detail taste')).toBeVisible();
});

it.skip('creates fresh stack content when a removed active tab is added again', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [showLibrary, setShowLibrary] = useState(false);
      return (
        <Tabs>
          <TabList>
            <TabTrigger name="home" href="/" />
            {showLibrary && (
              <TabTrigger name="library" href="/library">
                <Text>Open Library</Text>
              </TabTrigger>
            )}
          </TabList>
          <TabSlot />
          <Button testID="add-library" title="Add Library" onPress={() => setShowLibrary(true)} />
          <Button
            testID="remove-library"
            title="Remove Library"
            onPress={() => setShowLibrary(false)}
          />
        </Tabs>
      );
    },
    index: () => <Text>Home screen</Text>,
    'library/_layout': () => <Stack />,
    'library/index': () => (
      <Link href="/library/details" push>
        Open Details
      </Link>
    ),
    'library/details': function Details() {
      const [draft, setDraft] = useState('Empty Library draft');
      return (
        <View>
          <Text>{draft}</Text>
          <Button
            testID="edit-library"
            title="Edit Library"
            onPress={() => setDraft('Saved Library draft')}
          />
        </View>
      );
    },
  });

  expect(screen.queryByText('Open Library')).toBeNull();
  await fireEvent.press(screen.getByTestId('add-library'));
  await fireEvent.press(screen.getByText('Open Library'));
  await fireEvent.press(screen.getByText('Open Details'));
  await fireEvent.press(screen.getByTestId('edit-library'));
  expect(screen.getByText('Saved Library draft')).toBeVisible();

  await fireEvent.press(screen.getByTestId('remove-library'));
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.queryByText('Open Library')).toBeNull();

  await fireEvent.press(screen.getByTestId('add-library'));
  await fireEvent.press(screen.getByText('Open Library'));
  expect(screen.getByText('Open Details')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Details'));
  expect(screen.getByText('Empty Library draft')).toBeVisible();
});

it.skip('preserves a surviving tab and its Back destination when another trigger is removed', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [showOrange, setShowOrange] = useState(true);
      return (
        <Tabs options={{ backBehavior: 'history' }}>
          <TabList>
            <TabTrigger name="apple" href="/">
              <Text>Open Apple</Text>
            </TabTrigger>
            {showOrange && (
              <TabTrigger name="orange" href="/orange">
                <Text>Open Orange</Text>
              </TabTrigger>
            )}
            <TabTrigger name="pear" href="/pear">
              <Text>Open Pear</Text>
            </TabTrigger>
          </TabList>
          <TabSlot />
          <Button
            testID="remove-orange"
            title="Remove Orange"
            onPress={() => setShowOrange(false)}
          />
        </Tabs>
      );
    },
    index: function Apple() {
      const [draft, setDraft] = useState('Empty Apple draft');
      return (
        <View>
          <Text>{draft}</Text>
          <Button
            testID="edit-apple"
            title="Edit Apple"
            onPress={() => setDraft('Saved Apple draft')}
          />
        </View>
      );
    },
    orange: () => <Text>Orange screen</Text>,
    pear: () => <Text>Pear screen</Text>,
  });

  await fireEvent.press(screen.getByTestId('edit-apple'));
  await fireEvent.press(screen.getByText('Open Pear'));
  expect(screen.getByText('Pear screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Orange'));
  expect(screen.getByText('Orange screen')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Apple'));

  await fireEvent.press(screen.getByTestId('remove-orange'));
  expect(screen.getByText('Saved Apple draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Pear screen')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the active screen mounted when only its trigger href changes', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [href, setHref] = useState('/');
      return (
        <Tabs>
          <TabList>
            <TabTrigger name="home" href={href}>
              <Text>Home link {href}</Text>
            </TabTrigger>
          </TabList>
          <TabSlot />
          <Button
            testID="update-href"
            title="Update href"
            onPress={() => setHref('/?updated=true')}
          />
        </Tabs>
      );
    },
    index: function Home() {
      const [draft, setDraft] = useState('Empty draft');
      return (
        <View>
          <Text>{draft}</Text>
          <Button
            testID="edit-home"
            title="Edit Home"
            onPress={() => setDraft('Saved Home draft')}
          />
        </View>
      );
    },
  });

  await fireEvent.press(screen.getByTestId('edit-home'));
  expect(screen.getByText('Saved Home draft')).toBeVisible();
  await fireEvent.press(screen.getByTestId('update-href'));
  expect(screen.getByText('Home link /?updated=true')).toBeVisible();
  expect(screen.getByText('Saved Home draft')).toBeVisible();
  expect(screen).toHavePathnameWithParams('/');
});

it('keeps the selected screen instance when triggers are reordered', async () => {
  await renderRouter({
    _layout: function Layout() {
      const apple = <TabTrigger key="apple" name="apple" href="/" />;
      const orange = <TabTrigger key="orange" name="orange" href="/orange" />;
      const [triggers, setTriggers] = useState([apple, orange]);
      return (
        <Tabs options={{ backBehavior: 'order' }}>
          <TabList>{triggers}</TabList>
          <TabSlot />
          <Button
            testID="reorder-tabs"
            title="Reorder tabs"
            onPress={() => setTriggers([orange, apple])}
          />
        </Tabs>
      );
    },
    index: function Apple() {
      const [draft, setDraft] = useState('Empty Apple draft');
      return (
        <View>
          <Text>{draft}</Text>
          <Button
            testID="edit-apple"
            title="Edit Apple"
            onPress={() => setDraft('Saved Apple draft')}
          />
        </View>
      );
    },
    orange: () => <Text>Orange screen</Text>,
  });

  await fireEvent.press(screen.getByTestId('edit-apple'));
  expect(router.canGoBack()).toBe(false);
  await fireEvent.press(screen.getByTestId('reorder-tabs'));
  expect(screen.getByText('Saved Apple draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Orange screen')).toBeVisible();
});

it('keeps the initial route as the Back target after triggers are reordered', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'orange' },
        default: function Layout() {
          const apple = <TabTrigger key="apple" name="apple" href="/apple" />;
          const orange = <TabTrigger key="orange" name="orange" href="/orange" />;
          const pear = <TabTrigger key="pear" name="pear" href="/pear" />;
          const [triggers, setTriggers] = useState([apple, orange, pear]);
          return (
            <Tabs options={{ backBehavior: 'initialRoute' }}>
              <TabList>{triggers}</TabList>
              <TabSlot />
              <Button
                testID="reorder-tabs"
                title="Reorder tabs"
                onPress={() => setTriggers([pear, apple, orange])}
              />
            </Tabs>
          );
        },
      },
      apple: () => <Text>Apple screen</Text>,
      orange: () => <Text>Orange screen</Text>,
      pear: () => <Text>Pear screen</Text>,
    },
    { initialUrl: '/pear' }
  );

  await fireEvent.press(screen.getByTestId('reorder-tabs'));
  expect(screen.getByText('Pear screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Orange screen')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('scopes reorder history to the child tabs and preserves the parent Back target', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs options={{ backBehavior: 'history' }}>
        <TabList>
          <TabTrigger name="home" href="/" />
          <TabTrigger name="fruit" href="/fruit">
            <Text>Open Fruit</Text>
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    'fruit/_layout': function FruitTabs() {
      const apple = <TabTrigger key="apple" name="apple" href="/fruit/apple" />;
      const orange = <TabTrigger key="orange" name="orange" href="/fruit/orange" />;
      const pear = <TabTrigger key="pear" name="pear" href="/fruit" />;
      const [triggers, setTriggers] = useState([apple, orange, pear]);
      return (
        <Tabs options={{ backBehavior: 'order' }}>
          <TabList>{triggers}</TabList>
          <TabSlot />
          <Button
            testID="reorder-fruit"
            title="Reorder Fruit"
            onPress={() => setTriggers([orange, apple, pear])}
          />
        </Tabs>
      );
    },
    'fruit/apple': () => <Text>Apple screen</Text>,
    'fruit/orange': () => <Text>Orange screen</Text>,
    'fruit/index': () => <Text>Pear screen</Text>,
  });

  await fireEvent.press(screen.getByText('Open Fruit'));
  expect(screen.getByText('Pear screen')).toBeVisible();

  await fireEvent.press(screen.getByTestId('reorder-fruit'));
  expect(screen.getByText('Pear screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Apple screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Orange screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('falls back within the child navigator when its active trigger is removed', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/" />
          <TabTrigger name="fruit" href="/fruit">
            <Text>Open Fruit</Text>
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    'fruit/_layout': function FruitTabs() {
      const [showOrange, setShowOrange] = useState(true);
      return (
        <Tabs>
          <TabList>
            <TabTrigger name="apple" href="/fruit" />
            {showOrange && (
              <TabTrigger name="orange" href="/fruit/orange">
                <Text>Open Orange</Text>
              </TabTrigger>
            )}
          </TabList>
          <TabSlot />
          <Button
            testID="remove-orange"
            title="Remove Orange"
            onPress={() => setShowOrange(false)}
          />
        </Tabs>
      );
    },
    'fruit/index': () => <Text>Apple screen</Text>,
    'fruit/orange': () => <Text>Orange screen</Text>,
  });

  await fireEvent.press(screen.getByText('Open Fruit'));
  await fireEvent.press(screen.getByText('Open Orange'));
  expect(screen.getByText('Orange screen')).toBeVisible();

  await fireEvent.press(screen.getByTestId('remove-orange'));
  expect(screen.getByText('Apple screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('keeps the parent tab active when an inactive child navigator loses a trigger', async () => {
  let removeOrange!: () => void;

  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="home" href="/">
            <Text>Open Home</Text>
          </TabTrigger>
          <TabTrigger name="fruit" href="/fruit">
            <Text>Open Fruit</Text>
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    'fruit/_layout': function FruitTabs() {
      const [showOrange, setShowOrange] = useState(true);
      removeOrange = () => setShowOrange(false);
      return (
        <Tabs>
          <TabList>
            <TabTrigger name="apple" href="/fruit" />
            {showOrange && (
              <TabTrigger name="orange" href="/fruit/orange">
                <Text>Open Orange</Text>
              </TabTrigger>
            )}
          </TabList>
          <TabSlot />
        </Tabs>
      );
    },
    'fruit/index': () => <Text>Apple screen</Text>,
    'fruit/orange': () => <Text>Orange screen</Text>,
  });

  await fireEvent.press(screen.getByText('Open Fruit'));
  await fireEvent.press(screen.getByText('Open Orange'));
  expect(screen.getByText('Orange screen')).toBeVisible();

  await fireEvent.press(screen.getByText('Open Home'));
  await act(removeOrange);
  expect(screen.getByText('Home screen')).toBeVisible();

  await fireEvent.press(screen.getByText('Open Fruit'));
  expect(screen.getByText('Apple screen')).toBeVisible();
});

it('uses the updated trigger href and query on the next press', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [href, setHref] = useState('/a');
      return (
        <Tabs>
          <TabList>
            <TabTrigger name="home" href="/">
              <Text>Open Home</Text>
            </TabTrigger>
            <TabTrigger name="item" href={href}>
              <Text>Open Item</Text>
            </TabTrigger>
          </TabList>
          <TabSlot />
          <Button
            testID="update-href"
            title="Update href"
            onPress={() => setHref('/b?updated=true')}
          />
        </Tabs>
      );
    },
    index: () => <Text>Home screen</Text>,
    '[item]': function Item() {
      const { item, updated } = useLocalSearchParams();
      return (
        <Text>
          Item {item}, updated {String(updated)}
        </Text>
      );
    },
  });

  await fireEvent.press(screen.getByText('Open Item'));
  expect(screen.getByText('Item a, updated undefined')).toBeVisible();
  await fireEvent.press(screen.getByText('Open Home'));
  expect(screen.getByText('Home screen')).toBeVisible();

  await fireEvent.press(screen.getByTestId('update-href'));
  await fireEvent.press(screen.getByText('Open Item'));
  expect(screen.getByText('Item b, updated true')).toBeVisible();
  expect(screen).toHavePathnameWithParams('/b?updated=true');
});

it('initially renders only the selected declaration in an unanchored custom slot', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <TabList>
            <TabTrigger name="orange" href="/orange">
              <Text>Open Orange</Text>
            </TabTrigger>
            <TabTrigger name="apple" href="/apple" />
          </TabList>
          <TabSlot
            renderFn={(descriptor, { isFocused }) => (
              <View>
                <Text>Tab shell {descriptor.route.name}</Text>
                {isFocused && descriptor.render()}
              </View>
            )}
          />
        </Tabs>
      ),
      apple: () => <Text>Apple screen</Text>,
      orange: () => <Text>Orange screen</Text>,
    },
    { initialUrl: '/apple' }
  );

  expect(screen.getByText('Apple screen')).toBeVisible();
  expect(screen.getByText('Tab shell apple')).toBeVisible();
  expect(screen.queryByText('Tab shell orange', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByText('Open Orange'));
  expect(screen.getByText('Tab shell orange')).toBeVisible();
  expect(screen.getByText('Orange screen')).toBeVisible();
});
