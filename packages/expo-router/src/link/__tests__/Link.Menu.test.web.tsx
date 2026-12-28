/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { Pressable, Text } from 'react-native';

import { ExpoRoot } from '../../ExpoRoot';
import Stack from '../../layouts/Stack';
import { getMockContext } from '../../testing-library/mock-config';
import { Link } from '../Link';
import { NativeLinkPreview, NativeLinkPreviewAction } from '../preview/native';

jest.mock('../preview/native', () => ({
  ...jest.requireActual<typeof import('../preview/native')>('../preview/native'),
  NativeLinkPreview: jest.fn(() => null),
  NativeLinkPreviewAction: jest.fn(() => null),
}));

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

it('navigates from a menu-decorated anchor without registering a native menu on web', async () => {
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => <Stack screenOptions={{ headerShown: false }} />,
        index: () => (
          <>
            <Text>Home</Text>
            <Link href="/detail" asChild>
              <Link.Trigger>
                <Pressable>
                  <Text>Open detail</Text>
                </Pressable>
              </Link.Trigger>
              <Link.Menu>
                <Link.MenuAction>Copy</Link.MenuAction>
              </Link.Menu>
            </Link>
          </>
        ),
        detail: () => <Text>Detail</Text>,
      })}
    />
  );

  expect(screen.getByText('Home')).toBeVisible();
  expect(NativeLinkPreview).not.toHaveBeenCalled();
  expect(NativeLinkPreviewAction).not.toHaveBeenCalled();

  const link = screen.getByRole('link', { name: 'Open detail' });
  expect(link).toBeVisible();
  expect(link.tagName).toBe('A');
  expect(link).toHaveAttribute('href', '/detail');
  fireEvent.click(link);
  expect(await screen.findByText('Detail')).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Open detail' })).toBeNull();
});
