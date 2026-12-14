/** @jest-environment jsdom */

import { fireEvent, render, screen as domScreen } from '@testing-library/react';
import { act, screen } from '@testing-library/react-native';
import { createElement, useState } from 'react';

import { router, useRouter } from '../../exports';
import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';

jest.mock('expo/dom', () => ({ ...jest.requireActual('expo/dom') }));

// The visibility matcher needs React Native Web's StyleSheet.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('reads stack history in a browser', async () => {
  const root = await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', null, 'Home'),
    detail: () => createElement('Text', null, 'Detail'),
  });

  try {
    // jsdom schedules history traversal on real timers.
    jest.useRealTimers();
    expect(screen.getByText('Home')).toBeVisible();
    expect(router.canDismiss()).toBe(false);

    await act(() => router.push('/detail'));
    expect(screen.getByText('Detail')).toBeVisible();
    expect(router.canDismiss()).toBe(true);

    await act(() => router.dismiss());
    expect(screen.getByText('Home')).toBeVisible();
    expect(router.canDismiss()).toBe(false);
  } finally {
    await root.unmount();
  }
});

it('reports unsupported hook access in an Expo DOM component without a router root', () => {
  const dom: { IS_DOM: boolean } = jest.requireMock('expo/dom');
  jest.replaceProperty(dom, 'IS_DOM', true);

  render(
    createElement(function DOMComponent() {
      const { canDismiss } = useRouter();
      const [answer, setAnswer] = useState('Unread');
      return (
        <>
          <button
            onClick={() => {
              try {
                setAnswer(String(canDismiss()));
              } catch (error) {
                setAnswer(String(error));
              }
            }}>
            Read canDismiss
          </button>
          <output>{answer}</output>
        </>
      );
    })
  );

  fireEvent.click(domScreen.getByRole('button', { name: 'Read canDismiss' }));

  expect(domScreen.getByRole('status').textContent).toBe(
    'Error: canDismiss imperative method is not supported. Pass the property to the DOM component instead.'
  );
  expect(() => router.canDismiss()).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );
});
