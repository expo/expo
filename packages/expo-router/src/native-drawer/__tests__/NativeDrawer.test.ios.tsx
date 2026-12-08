import 'react-native-gesture-handler/jestSetup';
import { act, userEvent } from '@testing-library/react-native';
import { Button, Text } from 'react-native';
import { Drawer as DrawerLayout } from 'react-native-drawer-layout';

import { router } from '../../imperative-api';
import { renderRouter, screen } from '../../testing-library';
import { useNavigation } from '../../useNavigation';
import { NativeDrawer } from '../index';

jest.mock('react-native-drawer-layout', () => {
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  const actual = jest.requireActual<typeof import('react-native-drawer-layout')>(
    'react-native-drawer-layout'
  );
  const Drawer = jest.fn(({ renderDrawerContent, children }) => (
    <View>
      {renderDrawerContent?.()}
      {children}
    </View>
  ));
  return { ...actual, Drawer };
});

it('renders the JavaScript drawer with the mapped drawer type and without a header', async () => {
  await renderRouter({
    _layout: () => (
      <NativeDrawer drawerType="dismissible">
        <NativeDrawer.Screen name="index" options={{ title: 'Home' }} />
        <NativeDrawer.Screen name="settings" />
      </NativeDrawer>
    ),
    index: () => <Text testID="index">Index</Text>,
    settings: () => <Text testID="settings">Settings</Text>,
  });

  expect(screen.getByTestId('index')).toBeVisible();
  // Only the drawer item shows the title. The header is hidden.
  expect(screen.getAllByText('Home')).toHaveLength(1);
  expect(screen.getByText('settings')).toBeVisible();
  expect(jest.mocked(DrawerLayout).mock.calls.at(-1)![0].drawerType).toBe('slide');
});

it('keeps a permanent drawer closed in the navigation state, so Back is not used by the drawer', async () => {
  function OpenButton() {
    const navigation = useNavigation<{ openDrawer: () => void }>();
    return <Button testID="open" title="Open" onPress={() => navigation.openDrawer()} />;
  }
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

  await userEvent.press(screen.getByTestId('open'));
  await act(async () => router.back());

  expect(screen).toHavePathname('/');
});
