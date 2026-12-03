/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ExpoRoot } from '../ExpoRoot';
import { useLocalSearchParams } from '../hooks';
import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import { Tabs } from '../layouts/Tabs';
import { getMockContext } from '../testing-library/mock-config';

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

it('rewrites the browser entry and restores the replacement on Forward', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <button onClick={() => router.push('/edit')}>Open editor</button>,
        edit: () => (
          <button onClick={() => router.replace('/details?tab=activity')}>Open details</button>
        ),
        details: function Details() {
          const { tab } = useLocalSearchParams();
          return <p>Details: {tab}</p>;
        },
      })}
    />
  );

  const pushState = jest.spyOn(window.history, 'pushState');
  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Open editor' })));
  expect(screen.getByRole('button', { name: 'Open details' })).toBeVisible();

  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Open details' })));
  expect(screen.getByText('Details: activity')).toBeVisible();
  expect(window.location.pathname).toBe('/details');
  expect(window.location.search).toBe('?tab=activity');
  expect(pushState).toHaveBeenCalledTimes(1);

  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/');
    expect(screen.getByRole('button', { name: 'Open editor' })).toBeVisible();
  });

  await act(() => window.history.forward());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/details');
    expect(window.location.search).toBe('?tab=activity');
    expect(screen.getByText('Details: activity')).toBeVisible();
  });
});

it('restores the replacement group on browser Forward when the pathname is unchanged', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <p>Home</p>,
        '(personal)/settings': () => <p>Personal settings</p>,
        '(work)/settings': () => <p>Work settings</p>,
      })}
    />
  );

  await act(() => router.push('/(personal)/settings'));
  expect(window.location.pathname).toBe('/settings');
  expect(screen.getByText('Personal settings')).toBeVisible();

  await act(() => router.replace('/(work)/settings'));
  expect(window.location.pathname).toBe('/settings');
  expect(screen.getByText('Work settings')).toBeVisible();

  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/');
    expect(screen.getByText('Home')).toBeVisible();
  });

  await act(() => window.history.forward());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/settings');
    expect(screen.getByText('Work settings')).toBeVisible();
  });
});

it('rewrites the current browser entry when replacing a tab visit', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => (
          <Tabs backBehavior="history" screenOptions={{ headerShown: false }}>
            <Tabs.Screen name="index" />
            <Tabs.Screen name="second" />
            <Tabs.Screen name="third" />
          </Tabs>
        ),
        index: () => <p>Home</p>,
        second: () => <p>Second</p>,
        third: () => <p>Third</p>,
      })}
    />
  );

  const pushState = jest.spyOn(window.history, 'pushState');
  await act(() => router.push('/second'));
  expect(screen.getByText('Second')).toBeVisible();

  await act(() => router.replace('/third'));
  expect(window.location.pathname).toBe('/third');
  expect(screen.getByText('Third')).toBeVisible();
  expect(pushState).toHaveBeenCalledTimes(1);

  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/');
    expect(screen.getByText('Home')).toBeVisible();
  });
});
