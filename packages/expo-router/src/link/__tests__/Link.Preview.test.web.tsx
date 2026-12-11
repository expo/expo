/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { Text } from 'react-native';

import { ExpoRoot, Link, Stack, router } from '../../index';
import { getMockContext } from '../../testing-library/mock-config';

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

it('keeps an accessible anchor and omits the custom preview on web', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: function Home() {
          const [status, setStatus] = useState('Home');
          return (
            <>
              <Text>{status}</Text>
              <button type="button" onClick={() => setStatus('Marked home')}>
                Mark home
              </button>
              <Link href="/detail">
                <Link.Trigger>Open detail</Link.Trigger>
                <Link.Preview>
                  <Text>Custom card</Text>
                </Link.Preview>
              </Link>
            </>
          );
        },
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Mark home' }));
  const link = screen.getByRole('link', { name: 'Open detail' });
  expect(link.tagName).toBe('A');
  expect(link).toHaveAttribute('href', '/detail');
  expect(screen.getByText('Marked home')).toBeVisible();
  expect(screen.queryByText('Custom card')).toBeNull();

  fireEvent.click(link);

  expect(await screen.findByText('Detail')).toBeVisible();

  await act(() => router.back());

  await waitFor(() => expect(screen.getByText('Marked home')).toBeVisible());
  expect(screen.queryByText('Custom card')).toBeNull();
});
