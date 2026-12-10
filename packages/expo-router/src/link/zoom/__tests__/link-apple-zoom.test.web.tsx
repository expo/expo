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

it.skip('keeps alignmentRect off the fallback anchor on web', () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  render(
    <ExpoRoot
      context={getMockContext({
        index: () => (
          <Link href="/detail" asChild>
            <Link.AppleZoom alignmentRect={{ x: 21, y: 37, width: 140, height: 90 }}>
              <a>Open detail</a>
            </Link.AppleZoom>
          </Link>
        ),
        detail: () => <p>Detail</p>,
      })}
    />
  );

  const link = screen.getByRole('link', { name: 'Open detail' });
  expect(link).toHaveAttribute('href', '/detail');
  expect(link).not.toHaveAttribute('alignmentrect');
  expect(error).not.toHaveBeenCalledWith(
    'React does not recognize the `%s` prop on a DOM element. If you intentionally want it to appear in the DOM as a custom attribute, spell it as lowercase `%s` instead. If you accidentally passed it from a parent component, remove it from the DOM element.',
    'alignmentRect',
    'alignmentrect'
  );
});
