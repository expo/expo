/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Linking from 'expo-linking';
import { useState } from 'react';

import { ExpoRoot, router, useLocalSearchParams } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { getMockContext } from '../../testing-library/mock-config';

const resizeObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');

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
  Reflect.deleteProperty(globalThis, 'ResizeObserver');
  Object.defineProperties(globalThis, {
    ...(resizeObserverDescriptor && { ResizeObserver: resizeObserverDescriptor }),
  });
});

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, EXPO_ROUTER_IMPORT_MODE: 'sync' });
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('updates the focused browser visit and restores the edited query on Forward', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <h1>Home</h1>,
        'users/[id]': function User() {
          const { id, tab } = useLocalSearchParams();
          const [draft, setDraft] = useState('Empty user draft');
          return (
            <>
              <h1>
                User {id}: {tab}
              </h1>
              <p>{draft}</p>
              <button onClick={() => setDraft('Saved user draft')}>Save user draft</button>
            </>
          );
        },
      })}
    />
  );

  await act(() => router.navigate('/users/42?tab=overview'));
  expect(screen.getByRole('heading', { name: 'User 42: overview' })).toBeVisible();
  expect(window.location.search).toBe('?tab=overview');
  fireEvent.click(screen.getByRole('button', { name: 'Save user draft' }));

  await act(() => router.navigate('/users/42?tab=activity'));
  expect(screen.getByRole('heading', { name: 'User 42: activity' })).toBeVisible();
  expect(screen.getByText('Saved user draft')).toBeVisible();
  expect(window.location.pathname).toBe('/users/42');
  expect(window.location.search).toBe('?tab=activity');

  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible();
    expect(window.location.pathname).toBe('/');
    expect(window.location.search).toBe('');
  });

  await act(() => window.history.forward());
  await waitFor(() => {
    expect(screen.getByRole('heading', { name: 'User 42: activity' })).toBeVisible();
    expect(window.location.pathname).toBe('/users/42');
    expect(window.location.search).toBe('?tab=activity');
  });
});

it('keeps the previous browser visit when singular navigation moves an existing screen to the top', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <h1>Home</h1>,
        'users/[id]': function User() {
          const { id } = useLocalSearchParams();
          return <h1>User {id}</h1>;
        },
      })}
    />
  );

  await act(() => router.push('/users/42'));
  await act(() => router.push('/users/7'));
  expect(screen.getByRole('heading', { name: 'User 7' })).toBeVisible();

  await act(() => router.navigate('/users/42', { dangerouslySingular: true }));
  expect(screen.getByRole('heading', { name: 'User 42' })).toBeVisible();
  expect(window.location.pathname).toBe('/users/42');

  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByRole('heading', { name: 'User 7' })).toBeVisible();
    expect(window.location.pathname).toBe('/users/7');
  });

  await act(() => window.history.forward());
  await waitFor(() => {
    expect(screen.getByRole('heading', { name: 'User 42' })).toBeVisible();
    expect(window.location.pathname).toBe('/users/42');
  });
});

it('preserves the protocol-relative external href on web without adding a browser visit', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <h1>Home</h1>,
        next: () => <h1>Next</h1>,
      })}
    />
  );

  await act(() => router.navigate('//example.com/help'));
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('//example.com/help');
  expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible();
  expect(window.location.pathname).toBe('/');

  await act(() => router.navigate('/next'));
  expect(screen.getByRole('heading', { name: 'Next' })).toBeVisible();

  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible();
    expect(window.location.pathname).toBe('/');
  });
});
