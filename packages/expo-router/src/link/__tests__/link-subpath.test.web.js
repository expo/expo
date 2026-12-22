/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ExpoRoot, Stack, router, useLocalSearchParams } from 'expo-router';
import Link from 'expo-router/link';
import { Text } from 'react-native';

import { getMockContext } from '../../testing-library/mock-config';

// The web Stack observes its frame, which jsdom does not implement.
const resizeObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');

beforeAll(() => {
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});

afterAll(() => {
  if (resizeObserverDescriptor) {
    Object.defineProperty(globalThis, 'ResizeObserver', resizeObserverDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'ResizeObserver');
  }
});

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, EXPO_ROUTER_IMPORT_MODE: 'sync' });
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('the expo-router/link default export links to separate catch-all segments', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => (
          <Link
            href={{ pathname: '/docs/[...parts]', params: { parts: ['guide', 'first steps'] } }}>
            Open guide
          </Link>
        ),
        'docs/[...parts]': function Guide() {
          const { parts = [] } = useLocalSearchParams();
          return (
            <>
              <Text>Topic: {parts[0]}</Text>
              <Text>Page: {parts[1]}</Text>
            </>
          );
        },
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open guide' });
  expect(link).toHaveAttribute('href', '/docs/guide/first%20steps');
  fireEvent.click(link);
  expect(await screen.findByText('Topic: guide')).toBeVisible();
  expect(screen.getByText('Page: first steps')).toBeVisible();

  await act(() => router.back());
  expect(await screen.findByRole('link', { name: 'Open guide' })).toBeVisible();
});
