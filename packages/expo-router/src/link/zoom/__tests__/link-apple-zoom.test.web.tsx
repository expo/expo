/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { ExpoRoot, Link, Stack, router } from '../../../index';
import { getMockContext } from '../../../testing-library/mock-config';

const resizeObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
const initialUrl = window.location.href;
const initialHistoryState = window.history.state;

beforeAll(() => {
  // The web Stack observes its frame, which jsdom does not implement.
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
  window.history.replaceState(initialHistoryState, '', initialUrl);
  jest.restoreAllMocks();
});

it('preserves the source anchor and an interactive target on web', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => (
          <Link href="/detail" asChild>
            <Link.AppleZoom>
              <View>
                <Text>Open detail</Text>
              </View>
            </Link.AppleZoom>
          </Link>
        ),
        detail: function Detail() {
          const [label, setLabel] = useState('Show photo');
          return (
            <Link.AppleZoomTarget>
              <button type="button" onClick={() => setLabel('Photo shown')}>
                {label}
              </button>
            </Link.AppleZoomTarget>
          );
        },
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open detail' });
  expect(link.tagName).toBe('A');
  expect(link).toHaveAttribute('href', '/detail');
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  fireEvent(link, click);
  expect(click.defaultPrevented).toBe(true);
  fireEvent.click(await screen.findByRole('button', { name: 'Show photo' }));
  expect(screen.getByRole('button', { name: 'Photo shown' })).toBeVisible();

  await act(() => router.back());
  expect(await screen.findByRole('link', { name: 'Open detail' })).toBeVisible();
});
