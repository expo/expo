/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, render, screen, waitFor } from '@testing-library/react';

import { ExpoRoot } from '../ExpoRoot';
import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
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

it('preserves browser Back and an existing Forward entry when prefetch prepares a new screen', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <p>Home</p>,
        list: () => <p>List</p>,
        article: () => <p>Article</p>,
        details: () => <p>Details</p>,
      })}
    />
  );

  await act(() => router.push('/list'));
  await act(() => router.push('/article'));
  expect(screen.getByText('Article')).toBeVisible();

  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/list');
    expect(screen.getByText('List')).toBeVisible();
  });

  await act(() => router.prefetch('/details'));

  expect(window.location.pathname).toBe('/list');
  expect(screen.getByText('List')).toBeVisible();
  expect(screen.getByText('Details')).not.toBeVisible();

  await act(() => window.history.forward());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/article');
    expect(screen.getByText('Article')).toBeVisible();
  });
  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/list');
    expect(screen.getByText('List')).toBeVisible();
  });
  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/');
    expect(screen.getByText('Home')).toBeVisible();
  });

  await act(() => window.history.forward());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/list');
    expect(screen.getByText('List')).toBeVisible();
  });
  await act(() => router.push('/details'));
  expect(window.location.pathname).toBe('/details');
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => window.history.back());
  await waitFor(() => {
    expect(window.location.pathname).toBe('/list');
    expect(screen.getByText('List')).toBeVisible();
  });
});
