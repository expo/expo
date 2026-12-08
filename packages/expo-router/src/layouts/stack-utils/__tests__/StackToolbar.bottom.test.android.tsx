import { fireEvent, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { renderRouter } from '../../../testing-library';
import Stack from '../../StackClient';

jest.mock('@expo/ui/jetpack-compose', () => {
  const { Text, View }: typeof import('react-native') = jest.requireActual('react-native');

  return {
    Host: jest.fn((props) => <View testID="Host" {...props} />),
    HorizontalFloatingToolbar: jest.fn((props) => (
      <View testID="HorizontalFloatingToolbar" {...props} />
    )),
    Icon: jest.fn((props) => <View testID="Icon" {...props} />),
    IconButton: jest.fn((props) => <View testID="IconButton" {...props} />),
    Badge: jest.fn((props) => <View testID="Badge" {...props} />),
    Box: jest.fn((props) => <View testID="Box" {...props} />),
    Text: jest.fn((props) => <Text testID="ComposeText" {...props} />),
    RNHostView: jest.fn((props) => <View testID="RNHostView" {...props} />),
  };
});

jest.mock('@expo/ui/jetpack-compose/modifiers', () => ({
  fillMaxWidth: jest.fn(() => ({ type: 'fillMaxWidth' })),
  fillMaxHeight: jest.fn(() => ({ type: 'fillMaxHeight' })),
  height: jest.fn((h: number) => ({ type: 'height', height: h })),
  padding: jest.fn((...args: number[]) => ({ type: 'padding', values: args })),
  imePadding: jest.fn(() => ({ type: 'imePadding' })),
  width: jest.fn((w: number) => ({ type: 'width', width: w })),
}));

jest.mock('../../../color', () => ({
  Color: {
    android: {
      dynamic: {
        onSurface: 'dynamic:onSurface',
        surfaceContainer: 'dynamic:surfaceContainer',
      },
      material: {
        error: 'material:error',
      },
    },
  },
}));

jest.mock('../../../toolbar/AnimatedItemContainer', () => {
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  return {
    AnimatedItemContainer: jest.fn((props) => <View testID="AnimatedItemContainer" {...props} />),
  };
});

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const SafeAreaInsetsContext = React.createContext({ top: 0, bottom: 0, left: 0, right: 0 });
  const SafeAreaFrameContext = React.createContext({ x: 0, y: 0, width: 0, height: 0 });
  return {
    SafeAreaInsetsContext,
    SafeAreaFrameContext,
    SafeAreaProvider: ({ children }: { children: import('react').ReactNode }) => children,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 0, height: 0 }),
    initialWindowMetrics: {
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
      frame: { x: 0, y: 0, width: 0, height: 0 },
    },
  };
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('configures the bottom Compose toolbar and allows opting out of IME padding', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [disableImePadding, setDisableImePadding] = useState(false);
      return (
        <>
          <Stack.Toolbar
            backgroundColor="navy"
            buttonContainerColor="purple"
            tintColor="orange"
            disableImePadding={disableImePadding}>
            <Stack.Toolbar.Button icon={{ uri: 'folder' }} />
            <Stack.Toolbar.Spacer width={16} />
            <Stack.Toolbar.Spacer />
            <Stack.Toolbar.View>
              <Text>Online</Text>
            </Stack.Toolbar.View>
          </Stack.Toolbar>
          <Button title="Disable keyboard padding" onPress={() => setDisableImePadding(true)} />
        </>
      );
    },
  });

  const container = within(screen.getByTestId('RouterToolbarWrapper'));
  const box = container.getAllByTestId('Box')[0]!;
  expect(box.props.modifiers).toEqual([
    { type: 'fillMaxWidth' },
    { type: 'padding', values: [0, 0, 0, 0] },
    { type: 'imePadding' },
  ]);
  const toolbar = container.getByTestId('HorizontalFloatingToolbar');
  expect(toolbar.props.colors).toEqual({ toolbarContainerColor: 'navy' });
  expect(toolbar.children).toHaveLength(3);
  expect(within(toolbar).getByTestId('Icon').props).toMatchObject({
    source: { uri: 'folder' },
    tint: 'orange',
  });
  expect(within(toolbar).getByTestId('IconButton').props.colors).toEqual({});
  // These are the spacer and the custom view's wrapper, in toolbar order.
  const [spacer, customView] = within(toolbar).getAllByTestId('Box');
  expect(spacer?.props.modifiers).toEqual([{ type: 'width', width: 16 }]);
  expect(within(customView!).getByTestId('RNHostView')).toBeVisible();
  expect(within(within(customView!).getByTestId('RNHostView')).getByText('Online')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'DISABLE KEYBOARD PADDING' }));

  expect(container.getAllByTestId('Box')[0]?.props.modifiers).toEqual([
    { type: 'fillMaxWidth' },
    { type: 'padding', values: [0, 0, 0, 0] },
  ]);
  const updatedToolbar = container.getByTestId('HorizontalFloatingToolbar');
  expect(updatedToolbar.props.colors).toEqual({ toolbarContainerColor: 'navy' });
  expect(updatedToolbar.children).toHaveLength(3);
  expect(within(updatedToolbar).getAllByTestId('Box')[0]?.props.modifiers).toEqual([
    { type: 'width', width: 16 },
  ]);
  expect(
    within(within(updatedToolbar).getByTestId('RNHostView')).getByText('Online')
  ).toBeVisible();
});

it('omits unsupported search slots in the Android bottom toolbar', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [showSlot, setShowSlot] = useState(false);
      return (
        <>
          <Stack.Toolbar>
            <Stack.Toolbar.Button icon={{ uri: 'folder' }} />
            {showSlot && <Stack.Toolbar.SearchBarSlot />}
          </Stack.Toolbar>
          <Button title="Add search slot" onPress={() => setShowSlot(true)} />
        </>
      );
    },
  });

  const toolbar = screen.getByTestId('HorizontalFloatingToolbar');
  expect(toolbar.children).toHaveLength(1);
  expect(within(toolbar).getByTestId('Icon').props.source).toEqual({ uri: 'folder' });

  await fireEvent.press(screen.getByRole('button', { name: 'ADD SEARCH SLOT' }));

  const updatedToolbar = screen.getByTestId('HorizontalFloatingToolbar');
  expect(updatedToolbar.children).toHaveLength(1);
  expect(within(updatedToolbar).getByTestId('Icon').props.source).toEqual({ uri: 'folder' });
});

it.skip('omits a badge from an Android bottom toolbar button', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Stack.Toolbar>
          <Stack.Toolbar.Button icon={{ uri: 'inbox' }}>
            <Stack.Toolbar.Badge>3</Stack.Toolbar.Badge>
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
        <Text>Inbox</Text>
      </>
    ),
  });

  expect(screen.getByText('Inbox')).toBeVisible();
  expect(warn).toHaveBeenCalledWith(
    'Stack.Toolbar.Badge is not supported in bottom toolbar (iOS limitation). The badge will be ignored.'
  );

  const toolbar = within(screen.getByTestId('HorizontalFloatingToolbar'));
  expect(toolbar.getByTestId('Icon').props.source).toEqual({ uri: 'inbox' });
  expect(toolbar.queryByTestId('Badge')).toBeNull();
});
