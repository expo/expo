import { act, screen, userEvent, within } from '@testing-library/react-native';
import { useEffect, useState } from 'react';
import { Button, Text } from 'react-native';

import { router } from '../../imperative-api';
import { Stack } from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';
import { useNavigation } from '../../useNavigation';
import { NativeDrawer } from '../index';

// The native drawer reports its value on mount and after each change.
let mockDelayFirstReport = false;
let mockReportValue: (value: 'open' | 'closed') => void = () => {};
const mockOpen = jest.fn(async () => {
  mockReportValue('open');
  return 'open';
});
const mockClose = jest.fn(async () => {
  mockReportValue('closed');
  return 'closed';
});

jest.mock('../../optional-libraries/expo-ui', () => ({
  requireExpoUI: jest.fn(() => ({
    expoUI: jest.requireMock('@expo/ui/jetpack-compose'),
    modifiers: { padding: () => ({}), verticalScroll: () => ({}) },
  })),
}));

jest.mock('@expo/ui/jetpack-compose', () => {
  const { useEffect, useImperativeHandle }: typeof import('react') = jest.requireActual('react');
  const { Pressable, Text, View }: typeof import('react-native') =
    jest.requireActual('react-native');
  const Slot = ({ children }: { children: React.ReactNode }) => <>{children}</>;
  const createDrawer = (testID: string) =>
    Object.assign(
      jest.fn(({ ref, children, initialValue, onCurrentValueChange }) => {
        mockReportValue = (value) => onCurrentValueChange?.(value);
        useEffect(() => {
          if (!mockDelayFirstReport) {
            onCurrentValueChange?.(initialValue ?? 'closed');
          }
        }, []);
        useImperativeHandle(ref, () => ({ open: mockOpen, close: mockClose }), []);
        return <View testID={testID}>{children}</View>;
      }),
      {
        DrawerContent: ({ children }: { children: React.ReactNode }) => (
          <View testID="drawer-content">{children}</View>
        ),
        Content: ({ children }: { children: React.ReactNode }) => (
          <View testID="content">{children}</View>
        ),
      }
    );
  return {
    Column: Slot,
    Host: Slot,
    RNHostView: Slot,
    Text: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>,
    ModalNavigationDrawer: createDrawer('modal-drawer'),
    DismissibleNavigationDrawer: createDrawer('dismissible-drawer'),
    PermanentNavigationDrawer: createDrawer('permanent-drawer'),
    ModalDrawerSheet: Slot,
    DismissibleDrawerSheet: Slot,
    PermanentDrawerSheet: Slot,
    NavigationDrawerItem: Object.assign(
      ({
        selected,
        onClick,
        children,
      }: {
        selected: boolean;
        onClick: () => void;
        children: React.ReactNode;
      }) => (
        <Pressable role="menuitem" accessibilityState={{ selected }} onPress={onClick}>
          {children}
        </Pressable>
      ),
      { Label: Slot }
    ),
  };
});

const { ModalNavigationDrawer } = jest.requireMock<typeof import('@expo/ui/jetpack-compose')>(
  '@expo/ui/jetpack-compose'
);

function OpenButton() {
  const navigation = useNavigation<{ openDrawer: () => void }>();
  return <Button testID="open" title="Open" onPress={() => navigation.openDrawer()} />;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockClose.mockImplementation(async () => {
    mockReportValue('closed');
    return 'closed';
  });
  mockDelayFirstReport = false;
});

it('labels each item by title or route name and selects the focused route', async () => {
  await renderRouter(
    {
      _layout: () => (
        <NativeDrawer>
          <NativeDrawer.Screen name="index" options={{ title: 'Home' }} />
          <NativeDrawer.Screen name="inbox" />
        </NativeDrawer>
      ),
      index: () => <Text testID="index">Index</Text>,
      inbox: () => <Text testID="inbox">Inbox</Text>,
    },
    { initialUrl: '/inbox' }
  );

  const items = within(screen.getByTestId('drawer-content')).getAllByRole('menuitem');
  expect(items).toHaveLength(2);
  expect(items[0]).toHaveTextContent('Home');
  expect(items[0]!.props.accessibilityState.selected).toBe(false);
  expect(items[1]).toHaveTextContent('inbox');
  expect(items[1]!.props.accessibilityState.selected).toBe(true);
  expect(within(screen.getByTestId('content')).getByTestId('inbox')).toBeVisible();
});

it('shows no item for hidden, protected, or undeclared routes', async () => {
  await renderRouter({
    _layout: () => (
      <NativeDrawer>
        <NativeDrawer.Screen name="index" options={{ title: 'Home' }} />
        <NativeDrawer.Screen name="secret" options={{ hidden: true }} />
        <NativeDrawer.Protected guard={false}>
          <NativeDrawer.Screen name="admin" />
        </NativeDrawer.Protected>
      </NativeDrawer>
    ),
    index: () => <Text testID="index">Index</Text>,
    secret: () => <Text testID="secret">Secret</Text>,
    admin: () => <Text testID="admin">Admin</Text>,
    undeclared: () => <Text testID="undeclared">Undeclared</Text>,
  });

  const items = within(screen.getByTestId('drawer-content')).getAllByRole('menuitem');
  expect(items).toHaveLength(1);
  expect(items[0]).toHaveTextContent('Home');
});

it('opens the native drawer from openDrawer, and a press on an unvisited item navigates and closes it', async () => {
  await renderRouter({
    _layout: () => (
      <NativeDrawer>
        <NativeDrawer.Screen name="index" />
        <NativeDrawer.Screen name="settings" />
      </NativeDrawer>
    ),
    index: OpenButton,
    settings: () => <Text testID="settings">Settings</Text>,
  });

  await userEvent.press(screen.getByTestId('open'));
  expect(mockOpen).toHaveBeenCalledTimes(1);

  await userEvent.press(within(screen.getByTestId('drawer-content')).getByText('settings'));

  expect(screen).toHavePathname('/settings');
  expect(screen.getByTestId('settings')).toBeVisible();
  // Once when the native drawer is ready, and once after the press.
  expect(mockClose).toHaveBeenCalledTimes(2);
});

it('keeps the state of a visited route after the user selects another route', async () => {
  function Counter() {
    const [count, setCount] = useState(0);
    return (
      <Text testID="count" onPress={() => setCount(count + 1)}>
        Count {count}
      </Text>
    );
  }
  await renderRouter({
    _layout: () => (
      <NativeDrawer>
        <NativeDrawer.Screen name="index" />
        <NativeDrawer.Screen name="settings" />
      </NativeDrawer>
    ),
    index: Counter,
    settings: () => <Text testID="settings">Settings</Text>,
  });
  await userEvent.press(screen.getByTestId('count'));

  await userEvent.press(within(screen.getByTestId('drawer-content')).getByText('settings'));
  await userEvent.press(within(screen.getByTestId('drawer-content')).getByText('index'));

  expect(screen.getByTestId('count')).toHaveTextContent('Count 1');
});

it('closes the drawer in the navigation state when the native drawer reports closed', async () => {
  await renderRouter({
    _layout: () => (
      <NativeDrawer>
        <NativeDrawer.Screen name="index" />
      </NativeDrawer>
    ),
    index: OpenButton,
  });
  await userEvent.press(screen.getByTestId('open'));

  // For example, a swipe, a press on the scrim, or system Back.
  await act(async () => mockReportValue('closed'));
  await userEvent.press(screen.getByTestId('open'));

  expect(mockOpen).toHaveBeenCalledTimes(2);
});

it('closes the drawer in the navigation state when a swipe interrupts the open animation', async () => {
  await renderRouter({
    _layout: () => (
      <NativeDrawer>
        <NativeDrawer.Screen name="index" />
      </NativeDrawer>
    ),
    index: OpenButton,
  });
  // The interrupted animation sends no report, and the drawer stays closed.
  mockOpen.mockImplementationOnce(async () => 'closed');

  await userEvent.press(screen.getByTestId('open'));
  await userEvent.press(screen.getByTestId('open'));

  expect(mockOpen).toHaveBeenCalledTimes(2);
});

it('opens the drawer when openDrawer runs before the native drawer sends its first value', async () => {
  mockDelayFirstReport = true;
  function OpenOnMount() {
    const navigation = useNavigation<{ openDrawer: () => void }>();
    useEffect(() => navigation.openDrawer(), [navigation]);
    return null;
  }
  await renderRouter({
    _layout: () => (
      <NativeDrawer>
        <NativeDrawer.Screen name="index" />
      </NativeDrawer>
    ),
    index: OpenOnMount,
  });

  // The first value that Compose sends on mount.
  await act(async () => mockReportValue('closed'));

  expect(mockOpen).toHaveBeenCalledTimes(1);
});

it('ignores the result of an open call after a newer close call', async () => {
  let resolveOpen: (value: 'open') => void = () => {};
  // The open animation ends, but its result arrives after the close request.
  mockOpen.mockImplementationOnce(() => new Promise<'open'>((resolve) => (resolveOpen = resolve)));
  function OpenAndClose() {
    const navigation = useNavigation<{ openDrawer: () => void; closeDrawer: () => void }>();
    return (
      <>
        <Button testID="open" title="Open" onPress={() => navigation.openDrawer()} />
        <Button testID="close" title="Close" onPress={() => navigation.closeDrawer()} />
      </>
    );
  }
  await renderRouter({
    _layout: () => (
      <NativeDrawer>
        <NativeDrawer.Screen name="index" />
      </NativeDrawer>
    ),
    index: OpenAndClose,
  });
  await userEvent.press(screen.getByTestId('open'));
  await userEvent.press(screen.getByTestId('close'));
  // One close call when the drawer is ready, and one after the close request.
  expect(mockClose).toHaveBeenCalledTimes(2);

  await act(async () => resolveOpen('open'));

  expect(mockOpen).toHaveBeenCalledTimes(1);
});

it('ignores a late native value while a close call runs', async () => {
  // The open animation ends, but its value change event comes late.
  mockOpen.mockImplementationOnce(async () => 'open');
  let resolveClose: (value: 'closed') => void = () => {};
  mockClose.mockImplementation(() => new Promise<'closed'>((resolve) => (resolveClose = resolve)));
  function OpenAndClose() {
    const navigation = useNavigation<{ openDrawer: () => void; closeDrawer: () => void }>();
    return (
      <>
        <Button testID="open" title="Open" onPress={() => navigation.openDrawer()} />
        <Button testID="close" title="Close" onPress={() => navigation.closeDrawer()} />
      </>
    );
  }
  await renderRouter({
    _layout: () => (
      <NativeDrawer>
        <NativeDrawer.Screen name="index" />
      </NativeDrawer>
    ),
    index: OpenAndClose,
  });
  await act(async () => resolveClose('closed'));
  await userEvent.press(screen.getByTestId('open'));
  await userEvent.press(screen.getByTestId('close'));

  await act(async () => mockReportValue('open'));
  await act(async () => resolveClose('closed'));

  expect(mockOpen).toHaveBeenCalledTimes(1);
});

it('goes back to the first route from another route, then leaves the navigator', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text testID="home">Home</Text>,
      'drawer/_layout': () => (
        <NativeDrawer>
          <NativeDrawer.Screen name="index" />
          <NativeDrawer.Screen name="settings" />
        </NativeDrawer>
      ),
      'drawer/index': () => <Text testID="index">Index</Text>,
      'drawer/settings': () => <Text testID="settings">Settings</Text>,
    },
    { initialUrl: '/' }
  );
  await act(async () => router.push('/drawer/settings'));
  expect(screen.getByTestId('settings')).toBeVisible();

  await act(async () => router.back());
  expect(screen).toHavePathname('/drawer');

  await act(async () => router.back());
  expect(screen).toHavePathname('/');
});

it('passes swipeEnabled of the focused route to the drawer', async () => {
  await renderRouter({
    _layout: () => (
      <NativeDrawer screenOptions={{ swipeEnabled: false }}>
        <NativeDrawer.Screen name="index" />
      </NativeDrawer>
    ),
    index: () => <Text testID="index">Index</Text>,
  });

  expect(jest.mocked(ModalNavigationDrawer).mock.calls.at(-1)![0].gesturesEnabled).toBe(false);
});

it('renders the dismissible drawer for drawerType dismissible', async () => {
  await renderRouter({
    _layout: () => (
      <NativeDrawer drawerType="dismissible">
        <NativeDrawer.Screen name="index" />
      </NativeDrawer>
    ),
    index: () => <Text testID="index">Index</Text>,
  });

  expect(screen.getByTestId('dismissible-drawer')).toBeVisible();
  expect(screen.queryByTestId('modal-drawer')).toBeNull();
});

it('keeps a permanent drawer closed in the navigation state, so Back is not used by the drawer', async () => {
  await renderRouter(
    {
      _layout: () => (
        <NativeDrawer drawerType="permanent">
          <NativeDrawer.Screen name="index" />
          <NativeDrawer.Screen name="settings" />
        </NativeDrawer>
      ),
      index: () => <Text testID="index">Index</Text>,
      settings: OpenButton,
    },
    { initialUrl: '/settings' }
  );
  expect(screen.getByTestId('permanent-drawer')).toBeVisible();

  await userEvent.press(screen.getByTestId('open'));
  await act(async () => router.back());

  expect(screen).toHavePathname('/');
  expect(mockOpen).not.toHaveBeenCalled();
});
