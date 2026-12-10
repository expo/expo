/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { Button, Text } from 'react-native';

import { ExpoRoot } from '../../../ExpoRoot';
import { getMockContext } from '../../../testing-library/mock-config';
import Stack from '../../StackClient';

const resizeObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');

beforeEach(() => {
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    value: class implements ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});

afterEach(() => {
  if (resizeObserverDescriptor) {
    Object.defineProperty(globalThis, 'ResizeObserver', resizeObserverDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'ResizeObserver');
  }
});

(process.env.EXPO_SERVER ? it : it.skip)('omits custom right toolbar content on web', () => {
  const context = getMockContext({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <>
        <Stack.Toolbar placement="right" asChild>
          <Button title="Toolbar action" onPress={() => {}} />
        </Stack.Toolbar>
        <Text>Home</Text>
      </>
    ),
  });
  render(<ExpoRoot context={context} location="/" />);

  expect(screen.getByText('Home')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Toolbar action' })).toBeNull();
});
