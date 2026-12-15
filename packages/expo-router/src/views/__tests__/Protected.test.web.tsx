/** @jest-environment jsdom */

import { createElement, useState, type Dispatch, type SetStateAction } from 'react';

import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { act, renderRouter, screen, waitFor } from '../../testing-library';

// Testing Library's visibility matcher needs React Native Web's StyleSheet.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  jest.useRealTimers();
});

it('skips a revoked Stack visit on browser Back after access is restored', async () => {
  let setAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [guard, setGuard] = useState(true);
      setAccess = setGuard;
      return (
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={guard}>
            <Stack.Screen name="secret" />
          </Stack.Protected>
        </Stack>
      );
    },
    index: () => createElement('Text', null, 'Home'),
    before: () => createElement('Text', null, 'Before'),
    secret: () => createElement('Text', null, 'Secret'),
    public: () => createElement('Text', null, 'Public'),
  });
  expect(screen.getByText('Home')).toBeVisible();
  expect(window.location.pathname).toBe('/');
  await act(() => router.push('/before'));
  expect(screen.getByText('Before')).toBeVisible();
  expect(window.location.pathname).toBe('/before');
  await act(() => router.push('/secret'));
  expect(screen.getByText('Secret')).toBeVisible();
  expect(window.location.pathname).toBe('/secret');
  await act(() => router.push('/public'));
  expect(screen.getByText('Public')).toBeVisible();
  expect(window.location.pathname).toBe('/public');

  await act(() => setAccess(false));
  // Let any history traversal triggered by revocation settle before pressing browser Back.
  await act(() => jest.runAllTimersAsync());
  expect(screen.getByText('Public')).toBeVisible();
  expect(window.location.pathname).toBe('/public');
  expect(screen.queryByText('Secret', { includeHiddenElements: true })).toBeNull();
  await act(() => setAccess(true));
  expect(screen.getByText('Public')).toBeVisible();
  jest.useRealTimers();

  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/before');
    expect(screen.getByText('Before')).toBeVisible();
  });

  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/');
    expect(screen.getByText('Home')).toBeVisible();
  });
});

it('updates the browser URL when a denied cold entry has an explicit redirect', async () => {
  let grantAccess: Dispatch<SetStateAction<boolean>>;
  window.history.replaceState(null, '', '/before');
  window.history.pushState(null, '', '/secret');

  await renderRouter(
    {
      _layout: function Layout() {
        const [guard, setGuard] = useState(false);
        grantAccess = setGuard;
        return (
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Protected guard={guard} redirectTo="/login">
              <Stack.Screen name="secret" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => createElement('Text', null, 'Home'),
      before: () => createElement('Text', null, 'Before'),
      login: () => createElement('Text', null, 'Login'),
      secret: () => createElement('Text', null, 'Secret'),
    },
    { initialUrl: '/secret' }
  );
  jest.useRealTimers();

  expect(screen.getByText('Login')).toBeVisible();
  expect(window.location.pathname).toBe('/login');
  expect(screen.queryByText('Secret', { includeHiddenElements: true })).toBeNull();

  await act(() => grantAccess(true));
  expect(screen.getByText('Login')).toBeVisible();
  expect(window.location.pathname).toBe('/login');

  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/before');
    expect(screen.getByText('Before')).toBeVisible();
  });

  await act(() => router.push('/secret'));
  expect(screen.getByText('Secret')).toBeVisible();
  expect(window.location.pathname).toBe('/secret');
});

// TODO: Revoking access removes only the protected visits. The other browser visits keep their order.
it.skip('preserves the public browser visit between a revoked visit and the current screen', async () => {
  let setAccess: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [guard, setGuard] = useState(true);
      setAccess = setGuard;
      return (
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={guard}>
            <Stack.Screen name="secret" />
          </Stack.Protected>
        </Stack>
      );
    },
    index: () => createElement('Text', null, 'Home'),
    before: () => createElement('Text', null, 'Before'),
    secret: () => createElement('Text', null, 'Secret'),
    bridge: () => createElement('Text', null, 'Bridge'),
    public: () => createElement('Text', null, 'Public'),
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(window.location.pathname).toBe('/');
  await act(() => router.push('/before'));
  expect(screen.getByText('Before')).toBeVisible();
  expect(window.location.pathname).toBe('/before');
  await act(() => router.push('/secret'));
  expect(screen.getByText('Secret')).toBeVisible();
  expect(window.location.pathname).toBe('/secret');
  await act(() => router.push('/bridge'));
  expect(screen.getByText('Bridge')).toBeVisible();
  expect(window.location.pathname).toBe('/bridge');
  await act(() => router.push('/public'));
  expect(screen.getByText('Public')).toBeVisible();
  expect(window.location.pathname).toBe('/public');

  await act(() => setAccess(false));
  await act(() => jest.runAllTimersAsync());
  expect(screen.getByText('Public')).toBeVisible();
  expect(window.location.pathname).toBe('/public');
  expect(screen.queryByText('Secret', { includeHiddenElements: true })).toBeNull();
  await act(() => setAccess(true));
  expect(screen.getByText('Public')).toBeVisible();
  jest.useRealTimers();

  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/bridge');
    expect(screen.getByText('Bridge')).toBeVisible();
  });

  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/before');
    expect(screen.getByText('Before')).toBeVisible();
  });
});
