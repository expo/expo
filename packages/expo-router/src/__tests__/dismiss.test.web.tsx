/** @jest-environment jsdom */

import { act, screen, waitFor } from '@testing-library/react-native';
import { createElement } from 'react';

import { router } from '../imperative-api';
import Stack from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { renderRouter } from '../testing-library';

// Testing Library's visibility matcher needs React Native Web's StyleSheet here.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('moves to the existing browser visit after a counted dismissal', async () => {
  const go = jest.spyOn(window.history, 'go');
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', null, 'Home'),
    details: () => createElement('Text', null, 'Details'),
    review: () => createElement('Text', null, 'Review'),
    confirm: () => createElement('Text', null, 'Confirm'),
  });
  // jsdom schedules history traversal on real timers.
  jest.useRealTimers();

  await act(() => router.push('/details'));
  await act(() => router.push('/review'));
  await act(() => router.push('/confirm'));
  expect(screen.getByText('Confirm')).toBeVisible();
  expect(window.location.pathname).toBe('/confirm');

  await act(() => router.dismiss(2));

  await waitFor(
    () => {
      expect(window.location.pathname).toBe('/details');
      expect(screen.getByText('Details')).toBeVisible();
    },
    { timeout: 4000 }
  );
  expect(go).toHaveBeenCalledTimes(1);
  expect(go).toHaveBeenCalledWith(-2);

  await act(() => window.history.back());
  await waitFor(
    () => {
      expect(window.location.pathname).toBe('/');
      expect(screen.getByText('Home')).toBeVisible();
    },
    { timeout: 4000 }
  );
  await act(() => window.history.forward());
  await waitFor(
    () => {
      expect(window.location.pathname).toBe('/details');
      expect(screen.getByText('Details')).toBeVisible();
    },
    { timeout: 4000 }
  );
});

it('returns to the child stack index and preserves parent history when the count exceeds the child stack', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', null, 'Home'),
    library: () => createElement('Text', null, 'Library'),
    'flow/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'flow/index': () => createElement('Text', null, 'Start'),
    'flow/details': () => createElement('Text', null, 'Details'),
    'flow/review': () => createElement('Text', null, 'Review'),
  });
  jest.useRealTimers();

  await act(() => router.push('/library'));
  await act(() => router.push('/flow'));
  await act(() => router.push('/flow/details'));
  await act(() => router.push('/flow/review'));
  expect(screen.getByText('Review')).toBeVisible();

  await act(() => router.dismiss(5));

  await waitFor(
    () => {
      expect(window.location.pathname).toBe('/flow');
      expect(screen.getByText('Start')).toBeVisible();
    },
    { timeout: 4000 }
  );

  await act(() => window.history.back());
  await waitFor(
    () => {
      expect(window.location.pathname).toBe('/library');
      expect(screen.getByText('Library')).toBeVisible();
    },
    { timeout: 4000 }
  );
  await act(() => window.history.back());
  await waitFor(
    () => {
      expect(window.location.pathname).toBe('/');
      expect(screen.getByText('Home')).toBeVisible();
    },
    { timeout: 4000 }
  );
});

it('moves past all tab visits when one dismissal closes their parent stack entry', async () => {
  const go = jest.spyOn(window.history, 'go');
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', null, 'Home'),
    library: () => createElement('Text', null, 'Library'),
    'workspace/_layout': () => (
      <Tabs backBehavior="history" screenOptions={{ headerShown: false, tabBarButton: () => null }}>
        <Tabs.Screen name="feed" />
        <Tabs.Screen name="settings" />
      </Tabs>
    ),
    'workspace/feed': () => createElement('Text', null, 'Workspace feed'),
    'workspace/settings': () => createElement('Text', null, 'Workspace settings'),
  });
  jest.useRealTimers();

  await act(() => router.push('/library'));
  await act(() => router.push('/workspace/feed'));
  await act(() => router.navigate('/workspace/settings'));
  expect(screen.getByText('Workspace settings')).toBeVisible();
  expect(window.location.pathname).toBe('/workspace/settings');

  await act(() => router.dismiss());

  await waitFor(
    () => {
      expect(window.location.pathname).toBe('/library');
      expect(screen.getByText('Library')).toBeVisible();
    },
    { timeout: 4000 }
  );
  expect(go).toHaveBeenCalledTimes(1);
  expect(go).toHaveBeenCalledWith(-2);

  await act(() => window.history.back());
  await waitFor(
    () => {
      expect(window.location.pathname).toBe('/');
      expect(screen.getByText('Home')).toBeVisible();
    },
    { timeout: 4000 }
  );
  await act(() => window.history.forward());
  await waitFor(
    () => {
      expect(window.location.pathname).toBe('/library');
      expect(screen.getByText('Library')).toBeVisible();
    },
    { timeout: 4000 }
  );
});
