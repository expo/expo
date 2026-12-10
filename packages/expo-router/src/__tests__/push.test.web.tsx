/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import * as Linking from 'expo-linking';
import { useState } from 'react';

import { ExpoRoot } from '../ExpoRoot';
import { router, useLocalSearchParams, useRouter } from '../exports';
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
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('traverses consecutive same-URL pushes with browser Back and Forward', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <h1>Home</h1>,
        card: function Card() {
          const router = useRouter();
          const [label, setLabel] = useState('New card');
          return (
            <>
              <h1>{label}</h1>
              <button onClick={() => setLabel('Marked card')}>Mark card</button>
              <button onClick={() => router.push('/card')}>Push another card</button>
            </>
          );
        },
      })}
    />
  );

  await act(async () => {
    router.push('/card');
    await jest.runAllTimersAsync();
  });
  fireEvent.click(screen.getByRole('button', { name: 'Mark card' }));
  expect(screen.getByRole('heading', { name: 'Marked card' })).toBeVisible();

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Push another card' }));
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/card');
  expect(screen.getByRole('heading', { name: 'New card' })).toBeVisible();

  await act(async () => {
    window.history.back();
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/card');
  expect(screen.getByRole('heading', { name: 'Marked card' })).toBeVisible();

  await act(async () => {
    window.history.back();
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/');
  expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible();

  await act(async () => {
    window.history.forward();
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/card');
  expect(screen.getByRole('heading', { name: 'New card' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Mark card' }));

  await act(async () => {
    window.history.forward();
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/card');
  expect(screen.getByRole('heading', { name: 'New card' })).toBeVisible();

  await act(async () => {
    window.history.back();
    await jest.runAllTimersAsync();
  });
  expect(screen.getByRole('heading', { name: 'Marked card' })).toBeVisible();
});

it('drops browser forward history when a new push branches', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <h1>Home</h1>,
        one: () => <h1>One</h1>,
        two: () => <h1>Two</h1>,
        three: () => <h1>Three</h1>,
      })}
    />
  );

  await act(async () => {
    router.push('/one');
    await jest.runAllTimersAsync();
  });
  await act(async () => {
    router.push('/two');
    await jest.runAllTimersAsync();
  });
  expect(screen.getByRole('heading', { name: 'Two' })).toBeVisible();

  await act(async () => {
    window.history.back();
    await jest.runAllTimersAsync();
  });
  expect(screen.getByRole('heading', { name: 'One' })).toBeVisible();

  await act(async () => {
    router.push('/three');
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/three');
  expect(screen.getByRole('heading', { name: 'Three' })).toBeVisible();

  await act(async () => {
    window.history.forward();
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/three');
  expect(screen.getByRole('heading', { name: 'Three' })).toBeVisible();

  await act(async () => {
    window.history.back();
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/one');
  expect(screen.getByRole('heading', { name: 'One' })).toBeVisible();
});

it.skip('returns to the preceding page on browser Back after a singular push', async () => {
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

  await act(async () => {
    router.push('/users/42');
    await jest.runAllTimersAsync();
  });
  await act(async () => {
    router.push('/users/7');
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/users/7');
  expect(screen.getByRole('heading', { name: 'User 7' })).toBeVisible();

  await act(async () => {
    router.push('/users/42', { dangerouslySingular: true });
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/users/42');
  expect(screen.getByRole('heading', { name: 'User 42' })).toBeVisible();

  await act(async () => {
    window.history.back();
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/users/7');
  expect(screen.getByRole('heading', { name: 'User 7' })).toBeVisible();
});

it('preserves repeated query keys in the browser address and on Forward', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <h1>Home</h1>,
        filters: function Filters() {
          const { tag } = useLocalSearchParams<{ tag: string[] }>();
          return (
            <h1>
              Filters {tag[0]} and {tag[1]}
            </h1>
          );
        },
      })}
    />
  );

  await act(async () => {
    router.push('/filters?tag=red&tag=blue');
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/filters');
  expect(window.location.search).toBe('?tag=red&tag=blue');
  expect(screen.getByRole('heading', { name: 'Filters red and blue' })).toBeVisible();

  await act(async () => {
    window.history.back();
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/');
  expect(window.location.search).toBe('');
  expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible();

  await act(async () => {
    window.history.forward();
    await jest.runAllTimersAsync();
  });
  expect(window.location.pathname).toBe('/filters');
  expect(window.location.search).toBe('?tag=red&tag=blue');
  expect(screen.getByRole('heading', { name: 'Filters red and blue' })).toBeVisible();
});

it('hands a mailto href to linking without adding browser history', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <h1>Home</h1>,
        details: () => <h1>Details</h1>,
      })}
    />
  );

  await act(async () => {
    router.push('mailto:hello@example.com');
    await jest.runAllTimersAsync();
  });
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('mailto:hello@example.com');
  expect(window.location.pathname).toBe('/');
  expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await act(async () => {
    router.push('/details');
    await jest.runAllTimersAsync();
  });
  expect(screen.getByRole('heading', { name: 'Details' })).toBeVisible();
  await act(async () => {
    window.history.back();
    await jest.runAllTimersAsync();
  });
  expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible();
});

it('keeps a string href with an embedded URL in the app', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <h1>Home</h1>,
        login: function Login() {
          const { next } = useLocalSearchParams();
          return <h1>Login for {next}</h1>;
        },
      })}
    />
  );

  await act(async () => {
    router.push('/login?next=https://example.com/a?b=1');
    await jest.runAllTimersAsync();
  });
  expect(openURL).not.toHaveBeenCalled();
  expect(window.location.pathname).toBe('/login');
  expect(
    screen.getByRole('heading', { name: 'Login for https://example.com/a?b=1' })
  ).toBeVisible();

  await act(async () => {
    window.history.back();
    await jest.runAllTimersAsync();
  });
  expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible();
});

it('hands a scheme-relative external href to linking unchanged on web', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => <h1>Home</h1>,
        details: () => <h1>Details</h1>,
      })}
    />
  );

  await act(async () => {
    router.push('//example.com/docs');
    await jest.runAllTimersAsync();
  });
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('//example.com/docs');
  expect(window.location.pathname).toBe('/');
  expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await act(async () => {
    router.push('/details');
    await jest.runAllTimersAsync();
  });
  expect(screen.getByRole('heading', { name: 'Details' })).toBeVisible();
  await act(async () => {
    window.history.back();
    await jest.runAllTimersAsync();
  });
  expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible();
});
