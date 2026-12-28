/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Text } from 'react-native';

import { ExpoRoot, Link, Stack, router } from '../../index';
import { getMockContext } from '../../testing-library/mock-config';

const resizeObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');

beforeAll(() => {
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

it('renders the trigger element as the content of an accessible anchor on web', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => (
          <>
            <Text>Home</Text>
            <Link href="/detail">
              <Link.Trigger>
                <Text testID="detail-trigger">Open detail</Text>
              </Link.Trigger>
              <Link.Preview />
              <Link.Menu>
                <Link.MenuAction title="Share" onPress={() => {}} />
              </Link.Menu>
            </Link>
          </>
        ),
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  expect(screen.getAllByRole('link')).toHaveLength(1);
  const link = screen.getByRole('link', { name: 'Open detail' });
  expect(link.tagName).toBe('A');
  expect(link).toHaveAttribute('href', '/detail');
  expect(within(link).getByTestId('detail-trigger')).toBeVisible();
  fireEvent.click(link);
  expect(await screen.findByText('Detail')).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Open detail' })).toBeNull();

  await act(() => router.back());
  await waitFor(() => expect(screen.getByText('Home')).toBeVisible());
  expect(screen.getByRole('link', { name: 'Open detail' })).toBeVisible();
});

it('renders the asChild trigger element itself as an accessible anchor on web', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => (
          <>
            <Text>Home</Text>
            <Link href="/detail" asChild>
              <Link.Trigger>
                <Text testID="detail-trigger">Open detail</Text>
              </Link.Trigger>
              <Link.Preview />
              <Link.Menu>
                <Link.MenuAction title="Share" onPress={() => {}} />
              </Link.Menu>
            </Link>
          </>
        ),
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  expect(screen.getAllByRole('link')).toHaveLength(1);
  const link = screen.getByRole('link', { name: 'Open detail' });
  expect(link).toBe(screen.getByTestId('detail-trigger'));
  expect(link.tagName).toBe('A');
  expect(link).toHaveAttribute('href', '/detail');
  fireEvent.click(link);
  expect(await screen.findByText('Detail')).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Open detail' })).toBeNull();

  await act(() => router.back());
  await waitFor(() => expect(screen.getByText('Home')).toBeVisible());
  expect(screen.getByRole('link', { name: 'Open detail' })).toBeVisible();
});
