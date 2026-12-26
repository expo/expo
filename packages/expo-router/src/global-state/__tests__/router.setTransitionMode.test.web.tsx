/** @jest-environment jsdom */

import { act, cleanup, screen, waitFor } from '@testing-library/react-native';
import { createElement, Suspense, use } from 'react';

import { router, unstable_useIsNavigating, usePathname } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';

// Testing Library's visibility matcher needs React Native Web's StyleSheet here.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

afterEach(async () => {
  await cleanup();
  router.setTransitionMode('preload-only');
  jest.useRealTimers();
});

it('applies always to browser Forward while the destination is suspended', async () => {
  const details = Promise.withResolvers<string>();
  let waitOnForward = false;

  await renderRouter({
    _layout: function Layout() {
      return (
        <>
          {createElement('Text', { testID: 'pending' }, String(unstable_useIsNavigating()))}
          <Suspense fallback={createElement('Text', null, 'Loading banner')}>
            <Banner />
          </Suspense>
          <Stack screenOptions={{ headerShown: false }} />
        </>
      );
    },
    index: () => createElement('Text', null, 'Home'),
    details: () => createElement('Text', null, 'Details'),
  });

  function Banner() {
    const path = usePathname();
    return (
      <>
        {path === '/' && createElement('Text', null, 'Home banner')}
        {path === '/details' && waitOnForward && <DetailsBanner />}
      </>
    );
  }

  function DetailsBanner() {
    return createElement('Text', null, use(details.promise));
  }

  // jsdom schedules history traversal on real timers.
  jest.useRealTimers();

  try {
    await act(() => router.push('/details'));
    expect(screen.getByText('Details')).toBeVisible();
    expect(window.location.pathname).toBe('/details');

    await act(() => window.history.back());
    await waitFor(() => {
      expect(window.location.pathname).toBe('/');
      expect(screen.getByText('Home')).toBeVisible();
    });
    expect(screen.getByText('Home banner')).toBeVisible();

    waitOnForward = true;
    await act(() => router.setTransitionMode('always'));
    await act(() => window.history.forward());
    await waitFor(() => {
      expect(window.location.pathname).toBe('/details');
      expect(screen.getByTestId('pending')).toHaveTextContent('true');
    });

    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByText('Home banner')).toBeVisible();
    expect(screen.queryByText('Loading banner', { includeHiddenElements: true })).toBeNull();
  } finally {
    await act(() => details.resolve('Details banner'));
  }

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByText('Details banner')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');

  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/');
    expect(screen.getByText('Home')).toBeVisible();
  });
  expect(screen.getByText('Home banner')).toBeVisible();
});
