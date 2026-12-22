/** @jest-environment jsdom */

import { fireEvent, render, screen as domScreen } from '@testing-library/react';
import { act, cleanup, screen, waitFor } from '@testing-library/react-native';
import { createElement, useState } from 'react';

import { router, useRouter } from '../../exports';
import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';

jest.mock('expo/dom', () => ({ ...jest.requireActual('expo/dom') }));

// Testing Library's visibility matcher needs React Native Web's StyleSheet.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('returns false when the browser can go Forward but the app cannot go Back', async () => {
  window.history.replaceState(null, '', '/');

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', null, 'Home'),
    detail: () => createElement('Text', null, 'Detail'),
  });
  // jsdom schedules history traversal on real timers.
  jest.useRealTimers();

  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(window.location.pathname).toBe('/detail');
  expect(router.canGoBack()).toBe(true);

  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByText('Home')).toBeVisible();
    expect(window.location.pathname).toBe('/');
  });
  expect(router.canGoBack()).toBe(false);

  await act(() => window.history.forward());
  await waitFor(() => {
    expect(screen.getByText('Detail')).toBeVisible();
    expect(window.location.pathname).toBe('/detail');
  });
  expect(router.canGoBack()).toBe(true);

  await act(() => router.back());
  await waitFor(() => {
    expect(screen.getByText('Home')).toBeVisible();
    expect(window.location.pathname).toBe('/');
  });
  expect(router.canGoBack()).toBe(false);
});

it('reports the DOM error from useRouter() in a component with no router root', () => {
  const dom: { IS_DOM: boolean } = jest.requireMock('expo/dom');
  const flag = jest.replaceProperty(dom, 'IS_DOM', true);

  render(
    createElement(function DOMComponent() {
      const { canGoBack } = useRouter();
      const [answer, setAnswer] = useState('Unread');

      return (
        <>
          <button
            onClick={() => {
              try {
                setAnswer(String(canGoBack()));
              } catch (error) {
                setAnswer(String(error));
              }
            }}>
            Read Back
          </button>
          <output>{answer}</output>
        </>
      );
    })
  );

  fireEvent.click(domScreen.getByRole('button', { name: 'Read Back' }));
  expect(domScreen.getByRole('status').textContent).toBe(
    'Error: canGoBack imperative method is not supported. Pass the property to the DOM component instead.'
  );
  expect(() => router.canGoBack()).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );

  flag.restore();
  fireEvent.click(domScreen.getByRole('button', { name: 'Read Back' }));
  expect(domScreen.getByRole('status').textContent).toBe('false');
});
