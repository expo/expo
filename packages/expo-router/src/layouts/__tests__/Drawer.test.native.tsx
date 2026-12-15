import { render } from '@testing-library/react-native';
import { useEffect, useState } from 'react';
import { Button, Text } from 'react-native';

import { useLocalSearchParams } from '../../hooks';
import { router } from '../../imperative-api';
import { Link } from '../../link/Link';
import { DefaultTheme, type ParamListBase, ThemeProvider } from '../../react-navigation/native';
import { act, fireEvent, renderHook, renderRouter, screen } from '../../testing-library';
import { useNavigation } from '../../useNavigation';
import {
  Drawer,
  DrawerContent,
  DrawerItem,
  DrawerToggleButton,
  getDrawerStatusFromState,
  type DrawerNavigationProp,
  useDrawerStatus,
} from '../Drawer';
import { Stack } from '../Stack';

jest.mock('react-native-drawer-layout', () => {
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  const actual: typeof import('react-native-drawer-layout') = jest.requireActual(
    'react-native-drawer-layout'
  );
  const Drawer: typeof actual.Drawer = ({ open, renderDrawerContent, children }) => (
    <>
      <View style={{ display: open ? 'flex' : 'none' }}>{renderDrawerContent()}</View>
      {children}
    </>
  );
  return { ...actual, Drawer };
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('lists declared screens and redirects an undeclared screen to Home', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer>
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
        <Drawer.Screen name="settings" options={{ drawerLabel: 'Settings item' }} />
      </Drawer>
    ),
    index: () => <Link href="/draft">Open draft</Link>,
    settings: () => <Text>Settings screen</Text>,
    draft: () => <Text>Draft screen</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getAllByRole('button', { name: /item$/ })).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'Home item' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Settings item' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'draft' })).toBeNull();
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));

  await fireEvent.press(screen.getByText('Open draft'));
  expect(screen).toHavePathname('/');
  expect(screen.getByText('Open draft')).toBeVisible();
  expect(screen.queryByText('Draft screen', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Settings item' }));
  expect(screen.getByText('Settings screen')).toBeVisible();
});

it('removes the replaced drawer route from history', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => (
      <Drawer backBehavior="history">
        <Drawer.Screen name="index" />
        <Drawer.Screen name="second" />
        <Drawer.Screen name="third" />
      </Drawer>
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
  expect(warn).not.toHaveBeenCalled();
});

it('redirects a hidden drawer screen and keeps it out of Back history', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'index' },
        default: () => <Stack screenOptions={{ headerShown: false }} />,
      },
      index: () => <Text>Landing screen</Text>,
      'menu/_layout': () => (
        <Drawer backBehavior="history">
          <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
          <Drawer.Screen name="hidden" options={{ hidden: true, drawerLabel: 'Hidden item' }} />
        </Drawer>
      ),
      'menu/index': () => <Link href="/menu/hidden">Open hidden screen</Link>,
      'menu/hidden': () => <Text>Hidden screen</Text>,
    },
    { initialUrl: '/menu/hidden' }
  );

  expect(screen).toHavePathname('/menu');
  expect(screen.getByText('Open hidden screen')).toBeVisible();
  expect(screen.queryByText('Hidden screen', { includeHiddenElements: true })).toBeNull();
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getByRole('button', { name: 'Home item' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Hidden item' })).toBeNull();
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));

  await fireEvent.press(screen.getByText('Open hidden screen'));
  expect(screen).toHavePathname('/menu');
  expect(screen.getByText('Open hidden screen')).toBeVisible();
  expect(screen.queryByText('Hidden screen', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen).toHavePathname('/');
  expect(screen.getByText('Landing screen')).toBeVisible();
});

it('redirects an undeclared root to the first screen in a group drawer item', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer>
        <Drawer.Screen name="(feed)" />
        <Drawer.Screen name="settings" options={{ drawerLabel: 'Settings item' }} />
      </Drawer>
    ),
    index: () => <Text>Undeclared home screen</Text>,
    '(feed)/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    '(feed)/feed': () => <Text>Feed screen</Text>,
    settings: () => <Link href="/">Open root</Link>,
  });

  expect(screen).toHavePathname('/feed');
  expect(screen.getByText('Feed screen')).toBeVisible();
  expect(screen.queryByText('Undeclared home screen', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Settings item' }));
  await fireEvent.press(screen.getByText('Open root'));
  expect(screen).toHavePathname('/feed');
  expect(screen.getByText('Feed screen')).toBeVisible();
  expect(screen.queryByText('Undeclared home screen', { includeHiddenElements: true })).toBeNull();
});

it('warns and renders no drawer UI when no screens are declared', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Drawer />,
    index: () => <Text>Home screen</Text>,
  });

  expect(screen.queryByText('Home screen', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByLabelText('Show navigation menu')).toBeNull();
  expect(warn).toHaveBeenCalledWith(
    'No screens are declared in ./_layout.js, so the navigator renders nothing. Only screens declared in the layout become visible. Declare each screen you want to show, for example <Tabs.Screen name="index" /> or <NativeTabs.Trigger name="index" />. Undeclared routes: index.'
  );
});

it('uses drawer labels, titles, and route names in the menu', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer>
        <Drawer.Screen name="index" options={{ title: 'Home header', drawerLabel: 'Home item' }} />
        <Drawer.Screen name="settings" options={{ title: 'Settings title' }} />
        <Drawer.Screen name="reports" />
      </Drawer>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
    reports: () => <Text>Reports screen</Text>,
  });

  expect(screen.getByText('Home header')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getByRole('button', { name: 'Home item' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Home header' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Settings title' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'reports' })).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Settings title' }));
  expect(screen.getByText('Settings title')).toBeVisible();
  expect(screen.getByText('Settings screen')).toBeVisible();
});

it('keeps declaration order when the initial URL opens a later item', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Drawer>
          <Drawer.Screen name="zebra" options={{ drawerLabel: 'Zebra item' }} />
          <Drawer.Screen name="account" options={{ drawerLabel: 'Account item' }} />
        </Drawer>
      ),
      account: () => <Text>Account screen</Text>,
      zebra: () => <Text>Zebra screen</Text>,
    },
    { initialUrl: '/account' }
  );

  expect(screen.getByText('Account screen')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  const [first, second] = screen.getAllByRole('button', { name: /item$/ });
  expect(first).toHaveTextContent('Zebra item');
  expect(first).not.toBeSelected();
  expect(second).toHaveTextContent('Account item');
  expect(second).toBeSelected();
});

it('opens an unvisited screen on item press and closes the menu', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer>
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
        <Drawer.Screen name="settings" options={{ drawerLabel: 'Settings item' }} />
      </Drawer>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  expect(screen.queryByText('Settings screen', { includeHiddenElements: true })).toBeNull();
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Settings item' }));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(screen).toHavePathname('/settings');
  expect(screen.queryByRole('button', { name: 'Settings item' })).toBeNull();

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getByRole('button', { name: 'Settings item', selected: true })).toBeVisible();
});

it('closes a drawer that starts open when the selected item is pressed', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer defaultStatus="open">
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
        <Drawer.Screen name="settings" options={{ drawerLabel: 'Settings item' }} />
      </Drawer>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  const home = screen.getByRole('button', { name: 'Home item', selected: true });
  expect(home).toBeVisible();
  await fireEvent.press(home);
  expect(screen.queryByRole('button', { name: 'Home item' })).toBeNull();
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('closes on a selected item press without resetting its screen or adding a Back step', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer backBehavior="history">
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
        <Drawer.Screen name="settings" options={{ drawerLabel: 'Settings item' }} />
      </Drawer>
    ),
    index: () => <Text>Home screen</Text>,
    settings: function Settings() {
      const [draft, setDraft] = useState('Empty settings draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button
            title="Edit settings draft"
            accessibilityLabel="Edit settings draft"
            onPress={() => setDraft('Edited settings draft')}
          />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Settings item' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Edit settings draft' }));
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Settings item', selected: true }));

  expect(screen.queryByRole('button', { name: 'Settings item' })).toBeNull();
  expect(screen.getByText('Edited settings draft')).toBeVisible();
  expect(screen).toHavePathname('/settings');

  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('respects a mounted screen veto of drawerItemPress', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer>
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
        <Drawer.Screen name="second" options={{ lazy: false, drawerLabel: 'Second item' }} />
        <Drawer.Screen name="third" options={{ drawerLabel: 'Third item' }} />
      </Drawer>
    ),
    index: () => <Text>Home screen</Text>,
    second: function Second() {
      const navigation = useNavigation<DrawerNavigationProp<ParamListBase>>();
      useEffect(
        () => navigation.addListener('drawerItemPress', (event) => event.preventDefault()),
        [navigation]
      );
      return <Text>Second screen</Text>;
    },
    third: () => <Text>Third screen</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Second item' }));
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Home item', selected: true })).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Third item' }));
  expect(screen.getByText('Third screen')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Third item' })).toBeNull();
});

it('respects a declared drawerItemPress veto before a lazy screen has mounted', async () => {
  const mountSecond = jest.fn();

  await renderRouter({
    _layout: () => (
      <Drawer>
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
        <Drawer.Screen
          name="second"
          options={{ drawerLabel: 'Second item' }}
          listeners={{ drawerItemPress: (event) => event.preventDefault() }}
        />
        <Drawer.Screen name="third" options={{ drawerLabel: 'Third item' }} />
      </Drawer>
    ),
    index: () => <Text>Home screen</Text>,
    second: function Second() {
      useEffect(() => {
        mountSecond();
      }, []);
      return <Text>Second screen</Text>;
    },
    third: () => <Text>Third screen</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Second item' }));
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Home item', selected: true })).toBeVisible();
  expect(mountSecond).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole('button', { name: 'Third item' }));
  expect(screen.getByText('Third screen')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Third item' })).toBeNull();
});

it('composes custom drawer content with the default navigation items', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer
        drawerContent={(props) => (
          <>
            <Text>Account menu</Text>
            <DrawerContent {...props} />
          </>
        )}>
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
        <Drawer.Screen name="settings" options={{ drawerLabel: 'Settings item' }} />
      </Drawer>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getByText('Account menu')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Home item', selected: true })).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Settings item' }));
  expect(screen.getByText('Settings screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getByText('Account menu')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Settings item', selected: true })).toBeVisible();
});

it('runs a custom drawer item action and preserves its content when reopened', async () => {
  function AccountMenu() {
    const [status, setStatus] = useState('Account unmarked');
    return (
      <>
        <Text>{status}</Text>
        <DrawerItem
          label="Mark"
          accessibilityLabel="Mark account"
          onPress={() => setStatus('Account marked')}
        />
      </>
    );
  }

  await renderRouter({
    _layout: () => (
      <Drawer drawerContent={() => <AccountMenu />}>
        <Drawer.Screen name="index" />
      </Drawer>
    ),
    index: () => <Text>Home screen</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getByText('Account unmarked')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Mark account' }));
  expect(screen.getByText('Account marked')).toBeVisible();
  expect(screen).toHavePathname('/');

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.queryByText('Account marked')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getByText('Account marked')).toBeVisible();
  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('passes the current focus and tint color to a drawer item label and icon', async () => {
  const { rerender } = await render(
    <ThemeProvider value={DefaultTheme}>
      <DrawerItem
        accessibilityLabel="Account item"
        activeTintColor="blue"
        inactiveTintColor="gray"
        label={({ focused, color }) => <Text>{`Label ${focused} ${String(color)}`}</Text>}
        icon={({ focused, color, size }) => (
          <Text>{`Icon ${focused} ${String(color)} ${size}`}</Text>
        )}
        onPress={() => {}}
      />
    </ThemeProvider>
  );

  expect(screen.getByRole('button', { name: 'Account item', selected: false })).toBeVisible();
  expect(screen.getByText('Label false gray')).toBeVisible();
  expect(screen.getByText('Icon false gray 24')).toBeVisible();

  await rerender(
    <ThemeProvider value={DefaultTheme}>
      <DrawerItem
        accessibilityLabel="Account item"
        activeTintColor="blue"
        inactiveTintColor="gray"
        label={({ focused, color }) => <Text>{`Label ${focused} ${String(color)}`}</Text>}
        icon={({ focused, color, size }) => (
          <Text>{`Icon ${focused} ${String(color)} ${size}`}</Text>
        )}
        onPress={() => {}}
        focused
      />
    </ThemeProvider>
  );

  expect(screen.getByRole('button', { name: 'Account item', selected: true })).toBeVisible();
  expect(screen.getByText('Label true blue')).toBeVisible();
  expect(screen.getByText('Icon true blue 24')).toBeVisible();
});

it('toggles the drawer from a custom button while preserving the active screen draft', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer screenOptions={{ headerShown: false }}>
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
      </Drawer>
    ),
    index: function Home() {
      const [draft, setDraft] = useState('Empty home draft');
      return (
        <>
          <DrawerToggleButton accessibilityLabel="Toggle account menu" />
          <Text>{draft}</Text>
          <Button
            title="Edit home draft"
            accessibilityLabel="Edit home draft"
            onPress={() => setDraft('Edited home draft')}
          />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Edit home draft' }));
  expect(screen.queryByRole('button', { name: 'Home item' })).toBeNull();
  await fireEvent.press(screen.getByLabelText('Toggle account menu'));
  expect(screen.getByRole('button', { name: 'Home item', selected: true })).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Toggle account menu'));
  expect(screen.queryByRole('button', { name: 'Home item' })).toBeNull();
  await fireEvent.press(screen.getByLabelText('Toggle account menu'));
  expect(screen.getByRole('button', { name: 'Home item', selected: true })).toBeVisible();
  expect(screen.getByText('Edited home draft')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('reports the nearest drawer status for nested drawers', async () => {
  function OuterMenu() {
    return <Text>Outer menu {useDrawerStatus()}</Text>;
  }

  function InnerMenu() {
    return <Text>Inner menu {useDrawerStatus()}</Text>;
  }

  await renderRouter({
    _layout: () => (
      <Drawer defaultStatus="open" drawerContent={() => <OuterMenu />}>
        <Drawer.Screen name="(inner)" options={{ headerShown: false }} />
      </Drawer>
    ),
    '(inner)/_layout': () => (
      <Drawer drawerContent={() => <InnerMenu />}>
        <Drawer.Screen name="index" />
      </Drawer>
    ),
    '(inner)/index': function Home() {
      return <Text>Inner screen {useDrawerStatus()}</Text>;
    },
  });

  expect(screen.getByText('Outer menu open')).toBeVisible();
  expect(screen.getByText('Inner screen closed')).toBeVisible();
  expect(screen.queryByText('Inner menu closed')).toBeNull();

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getByText('Outer menu open')).toBeVisible();
  expect(screen.getByText('Inner menu open')).toBeVisible();
  expect(screen.getByText('Inner screen open')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getByText('Outer menu open')).toBeVisible();
  expect(screen.getByText('Inner screen closed')).toBeVisible();
  expect(screen.queryByText('Inner menu closed')).toBeNull();
});

it('reports that useDrawerStatus requires a parent drawer', async () => {
  await expect(renderHook(() => useDrawerStatus())).rejects.toThrow(
    new Error("Couldn't find a drawer. Is your component inside a drawer navigator?")
  );
});

it('preloads a lazy drawer screen once and keeps Home focused until selection', async () => {
  const mountSettings = jest.fn();

  await renderRouter({
    _layout: () => (
      <Drawer>
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
        <Drawer.Screen name="settings" options={{ drawerLabel: 'Settings item' }} />
      </Drawer>
    ),
    index: function Home() {
      const navigation = useNavigation<DrawerNavigationProp<{ settings: undefined }>>();
      return (
        <Button
          title="Prepare settings"
          accessibilityLabel="Prepare settings"
          onPress={() => navigation.preload('settings')}
        />
      );
    },
    settings: function Settings() {
      useEffect(() => {
        mountSettings();
      }, []);
      return <Text>Settings screen</Text>;
    },
  });

  expect(screen.queryByText('Settings screen', { includeHiddenElements: true })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Prepare settings' }));
  expect(screen.getByText('Settings screen', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByRole('button', { name: 'Prepare settings' })).toBeVisible();
  expect(screen).toHavePathname('/');
  expect(mountSettings).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Settings item' }));
  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(mountSettings).toHaveBeenCalledTimes(1);
});

it('mounts a non-lazy drawer screen before its item is selected', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer>
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
        <Drawer.Screen name="settings" options={{ lazy: false, drawerLabel: 'Settings item' }} />
      </Drawer>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
  });

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.getByText('Settings screen', { includeHiddenElements: true })).not.toBeVisible();

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Settings item' }));
  expect(screen.getByText('Settings screen')).toBeVisible();
});

it('resets a nested stack when its drawer screen loses focus with popToTopOnBlur', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer>
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
        <Drawer.Screen
          name="catalog"
          options={{ drawerLabel: 'Catalog item', popToTopOnBlur: true }}
        />
      </Drawer>
    ),
    index: () => <Text>Home screen</Text>,
    'catalog/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'catalog/index': () => <Link href="/catalog/detail">Open catalog detail</Link>,
    'catalog/detail': () => <Text>Catalog detail screen</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Catalog item' }));
  await fireEvent.press(screen.getByText('Open catalog detail'));
  expect(screen.getByText('Catalog detail screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Home item' }));
  expect(screen.getByText('Home screen')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Catalog item' }));

  expect(screen).toHavePathname('/catalog');
  expect(screen.getByText('Open catalog detail')).toBeVisible();
  expect(screen.queryByText('Catalog detail screen', { includeHiddenElements: true })).toBeNull();
});

it('restores a nested stack and its draft after switching drawer items', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer>
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
        <Drawer.Screen name="catalog" options={{ drawerLabel: 'Catalog item' }} />
      </Drawer>
    ),
    index: () => <Text>Home screen</Text>,
    'catalog/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'catalog/index': () => <Link href="/catalog/detail">Open catalog detail</Link>,
    'catalog/detail': function Detail() {
      const [draft, setDraft] = useState('Empty catalog draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button
            title="Edit catalog draft"
            accessibilityLabel="Edit catalog draft"
            onPress={() => setDraft('Edited catalog draft')}
          />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Catalog item' }));
  await fireEvent.press(screen.getByText('Open catalog detail'));
  await fireEvent.press(screen.getByRole('button', { name: 'Edit catalog draft' }));

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Home item' }));
  expect(screen.getByText('Home screen')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Catalog item' }));
  expect(screen).toHavePathname('/catalog/detail');
  expect(screen.getByText('Edited catalog draft')).toBeVisible();

  await act(() => router.back());
  expect(screen).toHavePathname('/catalog');
  expect(screen.getByText('Open catalog detail')).toBeVisible();
});

it('returns to the layout anchor with initialRoute Back behavior', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'middle' },
        default: () => (
          <Drawer backBehavior="initialRoute">
            <Drawer.Screen name="first" options={{ drawerLabel: 'First item' }} />
            <Drawer.Screen name="middle" options={{ drawerLabel: 'Middle item' }} />
            <Drawer.Screen name="last" options={{ drawerLabel: 'Last item' }} />
          </Drawer>
        ),
      },
      first: () => <Text>First screen</Text>,
      middle: () => <Text>Middle screen</Text>,
      last: () => <Text>Last screen</Text>,
    },
    { initialUrl: '/last' }
  );

  expect(screen.getByText('Last screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Middle screen')).toBeVisible();
  expect(screen).toHavePathname('/middle');

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'First item' }));
  expect(screen.getByText('First screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Middle screen')).toBeVisible();
  expect(screen).toHavePathname('/middle');
});

it('goes Back through the most recent visits without repeating a drawer screen', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer backBehavior="history">
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
        <Drawer.Screen name="settings" options={{ drawerLabel: 'Settings item' }} />
        <Drawer.Screen name="reports" options={{ drawerLabel: 'Reports item' }} />
      </Drawer>
    ),
    index: () => <Text>Home screen</Text>,
    settings: () => <Text>Settings screen</Text>,
    reports: () => <Text>Reports screen</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Settings item' }));
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Reports item' }));
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Settings item' }));
  expect(screen.getByText('Settings screen')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Reports screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home screen')).toBeVisible();
});

it('uses the supplied open status when drawer history is absent', () => {
  expect(
    getDrawerStatusFromState(
      {
        stale: false,
        routeKeySeq: 0,
        key: 'drawer',
        index: 0,
        routeNames: ['index'],
        routes: [{ key: 'index', name: 'index' }],
      },
      'open'
    )
  ).toBe('open');
});

it('uses the supplied closed status when history only contains routes', () => {
  expect(
    getDrawerStatusFromState(
      {
        stale: false,
        routeKeySeq: 0,
        key: 'drawer',
        index: 0,
        routeNames: ['index'],
        routes: [{ key: 'index', name: 'index' }],
        history: [{ type: 'route', key: 'index' }],
      },
      'closed'
    )
  ).toBe('closed');
});

it('uses the supplied open status when history only contains routes', () => {
  expect(
    getDrawerStatusFromState(
      {
        stale: false,
        routeKeySeq: 0,
        key: 'drawer',
        index: 0,
        routeNames: ['index'],
        routes: [{ key: 'index', name: 'index' }],
        history: [{ type: 'route', key: 'index' }],
      },
      'open'
    )
  ).toBe('open');
});

it('uses the latest drawer history status over an earlier entry and the default', () => {
  expect(
    getDrawerStatusFromState(
      {
        stale: false,
        routeKeySeq: 0,
        key: 'drawer',
        index: 0,
        routeNames: ['index'],
        routes: [{ key: 'index', name: 'index' }],
        history: [
          { type: 'drawer', status: 'open' },
          { type: 'route', key: 'index' },
          { type: 'drawer', status: 'closed' },
          { type: 'route', key: 'index' },
        ],
      },
      'open'
    )
  ).toBe('closed');
});

it('restores a visited dynamic drawer item with its path and query parameters', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Drawer>
          <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
          <Drawer.Screen name="user/[id]" options={{ drawerLabel: 'User item' }} />
        </Drawer>
      ),
      index: () => <Text>Home screen</Text>,
      'user/[id]': function User() {
        const { id, mode } = useLocalSearchParams<{ id: string; mode: string }>();
        return (
          <Text>
            User {id} mode {mode}
          </Text>
        );
      },
    },
    { initialUrl: '/user/42?mode=read' }
  );

  expect(screen.getByText('User 42 mode read')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Home item' }));
  expect(screen.getByText('Home screen')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'User item' }));
  expect(screen.getByText('User 42 mode read')).toBeVisible();
  expect(screen).toHavePathnameWithParams('/user/42?mode=read');
});

it('uses a recorded open status before a later route history entry', () => {
  expect(
    getDrawerStatusFromState(
      {
        stale: false,
        routeKeySeq: 0,
        key: 'drawer',
        index: 0,
        routeNames: ['index'],
        routes: [{ key: 'index', name: 'index' }],
        history: [
          { type: 'drawer', status: 'open' },
          { type: 'route', key: 'index' },
        ],
      },
      'closed'
    )
  ).toBe('open');
});

it('redirects to the visible layout anchor when the current item becomes hidden', async () => {
  await renderRouter({
    _layout: {
      unstable_settings: { anchor: 'account' },
      default: function Layout() {
        const [hideReports, setHideReports] = useState(false);
        return (
          <>
            <Button
              title="Hide reports"
              accessibilityLabel="Hide reports"
              onPress={() => setHideReports(true)}
            />
            <Drawer backBehavior="initialRoute">
              <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
              <Drawer.Screen name="account" options={{ drawerLabel: 'Account item' }} />
              <Drawer.Screen
                name="reports"
                options={{ hidden: hideReports, drawerLabel: 'Reports item' }}
              />
            </Drawer>
          </>
        );
      },
    },
    index: () => <Text>Home screen</Text>,
    account: () => <Text>Account screen</Text>,
    reports: () => <Text>Reports screen</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  await fireEvent.press(screen.getByRole('button', { name: 'Reports item' }));
  expect(screen.getByText('Reports screen')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Hide reports' }));

  expect(screen).toHavePathname('/account');
  expect(screen.getByText('Account screen')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getByRole('button', { name: 'Account item', selected: true })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Reports item' })).toBeNull();
});

it('updates the header and menu label from a Drawer.Screen rendered in the route', async () => {
  const screenOptions = { title: 'Account header', drawerLabel: 'Account item' };
  await renderRouter({
    _layout: () => (
      <Drawer>
        <Drawer.Screen name="index" options={{ title: 'Home header', drawerLabel: 'Home item' }} />
      </Drawer>
    ),
    index: function Home() {
      const [showAccountOptions, setShowAccountOptions] = useState(false);
      return (
        <>
          {showAccountOptions && <Drawer.Screen options={screenOptions} />}
          <Button
            title="Show account options"
            accessibilityLabel="Show account options"
            onPress={() => setShowAccountOptions(true)}
          />
        </>
      );
    },
  });

  expect(screen.getByText('Home header')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Show account options' }));
  expect(screen.getByText('Account header')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getByRole('button', { name: 'Account item', selected: true })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Home item' })).toBeNull();
});

it('renders a configured menu label and icon with the tint for its selection state', async () => {
  await renderRouter({
    _layout: () => (
      <Drawer screenOptions={{ drawerActiveTintColor: 'blue', drawerInactiveTintColor: 'gray' }}>
        <Drawer.Screen name="index" options={{ drawerLabel: 'Home item' }} />
        <Drawer.Screen
          name="account"
          options={{
            drawerLabel: ({ focused, color }) => (
              <Text>{`Account label ${focused} ${String(color)}`}</Text>
            ),
            drawerIcon: ({ focused, color, size }) => (
              <Text>{`Account icon ${focused} ${String(color)} ${size}`}</Text>
            ),
          }}
        />
      </Drawer>
    ),
    index: () => <Text>Home screen</Text>,
    account: () => <Text>Account screen</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getByText('Account label false gray')).toBeVisible();
  expect(screen.getByText('Account icon false gray 24')).toBeVisible();
  await fireEvent.press(screen.getByText('Account label false gray'));
  expect(screen.getByText('Account screen')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Show navigation menu'));
  expect(screen.getByText('Account label true blue')).toBeVisible();
  expect(screen.getByText('Account icon true blue 24')).toBeVisible();
});
