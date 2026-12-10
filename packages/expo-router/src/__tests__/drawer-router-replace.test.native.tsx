import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { router } from '../imperative-api';
import { Drawer } from '../layouts/Drawer';
import { renderRouter } from '../testing-library';

jest.mock('react-native-drawer-layout', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual<typeof import('react-native-drawer-layout')>(
    'react-native-drawer-layout'
  );

  return {
    ...actual,
    Drawer: ({ children }: React.PropsWithChildren) =>
      React.createElement(React.Fragment, null, children),
  };
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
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
