/** @jest-environment jsdom */

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { createElement } from 'react';

import { router } from '../imperative-api';
import Stack from '../layouts/Stack';
import { renderRouter } from '../testing-library';

// Testing Library's visibility matcher needs React Native Web's StyleSheet here.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

afterEach(() => {
  jest.useRealTimers();
});

it('moves to the existing first browser visit when a dismissed screen had its own history', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', { onPress: () => router.push('/flow') }, 'Open Flow'),
    'flow/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'flow/index': () =>
      createElement('Text', { onPress: () => router.push('/flow/branch') }, 'Open Branch'),
    'flow/branch/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'flow/branch/index': () =>
      createElement('Text', { onPress: () => router.push('/flow/branch/detail') }, 'Open Detail'),
    'flow/branch/detail': () =>
      createElement('Text', { onPress: () => router.push('/flow/summary') }, 'Open Summary'),
    'flow/summary': () =>
      createElement('Text', { onPress: () => router.dismissAll() }, 'Dismiss all from Summary'),
  });
  // jsdom schedules history traversal on real timers.
  jest.useRealTimers();

  expect(screen.getByText('Open Flow')).toBeVisible();
  expect(window.location.pathname).toBe('/');
  await act(() => fireEvent.press(screen.getByText('Open Flow')));
  expect(screen.getByText('Open Branch')).toBeVisible();
  expect(window.location.pathname).toBe('/flow');
  await act(() => fireEvent.press(screen.getByText('Open Branch')));
  expect(screen.getByText('Open Detail')).toBeVisible();
  expect(window.location.pathname).toBe('/flow/branch');
  await act(() => fireEvent.press(screen.getByText('Open Detail')));
  expect(screen.getByText('Open Summary')).toBeVisible();
  expect(window.location.pathname).toBe('/flow/branch/detail');
  await act(() => fireEvent.press(screen.getByText('Open Summary')));
  expect(screen.getByText('Dismiss all from Summary')).toBeVisible();
  expect(window.location.pathname).toBe('/flow/summary');

  await act(() => fireEvent.press(screen.getByText('Dismiss all from Summary')));

  await waitFor(() => {
    expect(window.location.pathname).toBe('/flow');
    expect(screen.getByText('Open Branch')).toBeVisible();
  });
  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/');
    expect(screen.getByText('Open Flow')).toBeVisible();
  });
  await act(() => window.history.forward());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/flow');
    expect(screen.getByText('Open Branch')).toBeVisible();
  });
});

it('preserves browser Back through the surviving nested stack', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      'feed/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
      'feed/index': () => createElement('Text', null, 'Feed'),
      'feed/post': () => createElement('Text', null, 'Post'),
      compose: () => createElement('Text', null, 'Compose'),
      review: () => createElement('Text', null, 'Review'),
    },
    { initialUrl: '/feed' }
  );
  jest.useRealTimers();

  expect(screen.getByText('Feed')).toBeVisible();
  await act(() => router.push('/feed/post'));
  expect(screen.getByText('Post')).toBeVisible();
  await act(() => router.push('/compose'));
  await act(() => router.push('/review'));
  expect(screen.getByText('Review')).toBeVisible();

  await act(() => router.dismissAll());

  await waitFor(() => {
    expect(window.location.pathname).toBe('/feed/post');
    expect(screen.getByText('Post')).toBeVisible();
  });
  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/feed');
    expect(screen.getByText('Feed')).toBeVisible();
  });
});

// TODO: Browser Back after `dismissAll` returns to the previous visit (`/before`).
it.skip('keeps the previous browser visit when dismissing to an unvisited stack anchor', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', { onPress: () => router.push('/before') }, 'Open Before'),
    before: () =>
      createElement(
        'Text',
        { onPress: () => router.push('/flow/details', { withAnchor: true }) },
        'Open Details'
      ),
    'flow/_layout': {
      unstable_settings: { anchor: 'index' },
      default: () => <Stack screenOptions={{ headerShown: false }} />,
    },
    'flow/index': () => createElement('Text', null, 'Flow Anchor'),
    'flow/details': () =>
      createElement('Text', { onPress: () => router.dismissAll() }, 'Dismiss all from Details'),
  });
  jest.useRealTimers();

  expect(screen.getByText('Open Before')).toBeVisible();
  expect(window.location.pathname).toBe('/');
  await act(() => fireEvent.press(screen.getByText('Open Before')));
  expect(screen.getByText('Open Details')).toBeVisible();
  expect(window.location.pathname).toBe('/before');
  await act(() => fireEvent.press(screen.getByText('Open Details')));
  expect(screen.getByText('Dismiss all from Details')).toBeVisible();
  expect(window.location.pathname).toBe('/flow/details');

  await act(() => fireEvent.press(screen.getByText('Dismiss all from Details')));

  await waitFor(() => {
    expect(window.location.pathname).toBe('/flow');
    expect(screen.getByText('Flow Anchor')).toBeVisible();
  });
  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/before');
    expect(screen.getByText('Open Details')).toBeVisible();
  });
});
