import { act, screen } from '@testing-library/react-native';
import type { Dispatch, SetStateAction } from 'react';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useIsNavigating } from '../global-state/useIsNavigating';
import { router } from '../imperative-api';
import JSStack from '../layouts/JSStack';
import Stack from '../layouts/Stack';
import { ExperimentalStack } from '../layouts/experimental-stack';
import { renderRouter } from '../testing-library';

// react-native-screens 5 exports `Stack` from the main entry, and 4 exports it from the experimental entry.
jest.mock('react-native-screens', () => {
  const actual = jest.requireActual('react-native-screens');
  const experimental = jest.requireActual('react-native-screens/experimental');
  return {
    ...actual,
    Stack: actual.Stack ?? experimental.Stack,
  };
});

afterEach(() => {
  jest.useRealTimers();
});

describe('stack unmounted by a mount effect', () => {
  let consoleErrorSpy: jest.SpyInstance<void, Parameters<typeof console.error>>;
  let consoleWarnSpy: jest.SpyInstance<void, Parameters<typeof console.warn>>;

  beforeEach(() => {
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });

  it('does not dispatch an unhandled removal when a mount effect replaces the stack', async () => {
    await renderRouter({
      _layout: function RootLayout() {
        const [loading, setLoading] = useState(false);
        useEffect(() => setLoading(true), []);
        if (loading) {
          return (
            <View testID="loading">
              <Text>Restoring account data</Text>
            </View>
          );
        }
        return (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={false}>
              <Stack.Screen name="private" />
            </Stack.Protected>
          </Stack>
        );
      },
      index: () => <Text>Public</Text>,
      private: () => <Text>Private</Text>,
    });
    expect(screen.getByTestId('loading')).toBeVisible();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it('does not dispatch an unhandled removal when a mount effect replaces the JS stack', async () => {
    await renderRouter({
      _layout: function RootLayout() {
        const [loading, setLoading] = useState(false);
        useEffect(() => setLoading(true), []);
        if (loading) {
          return (
            <View testID="loading">
              <Text>Restoring account data</Text>
            </View>
          );
        }
        return (
          <JSStack>
            <JSStack.Screen name="index" />
            <JSStack.Protected guard={false}>
              <JSStack.Screen name="private" />
            </JSStack.Protected>
          </JSStack>
        );
      },
      index: () => <Text>Public</Text>,
      private: () => <Text>Private</Text>,
    });
    expect(screen.getByTestId('loading')).toBeVisible();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it('does not dispatch an unhandled removal when a mount effect replaces the experimental stack', async () => {
    await renderRouter({
      _layout: function RootLayout() {
        const [loading, setLoading] = useState(false);
        useEffect(() => setLoading(true), []);
        if (loading) {
          return (
            <View testID="loading">
              <Text>Restoring account data</Text>
            </View>
          );
        }
        return (
          <ExperimentalStack>
            <ExperimentalStack.Screen name="index" />
            <ExperimentalStack.Protected guard={false}>
              <ExperimentalStack.Screen name="private" />
            </ExperimentalStack.Protected>
          </ExperimentalStack>
        );
      },
      index: () => <Text>Public</Text>,
      private: () => <Text>Private</Text>,
    });
    expect(screen.getByTestId('loading')).toBeVisible();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });
});

it('settles a queued push and prunes guarded history when a guard flips in the JS stack', async () => {
  let setGuard: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [guard, setState] = useState(true);
      setGuard = setState;
      return (
        <>
          <Text testID="is-navigating">{String(useIsNavigating())}</Text>
          <JSStack>
            <JSStack.Protected guard={guard}>
              <JSStack.Screen name="secret" />
            </JSStack.Protected>
            <JSStack.Screen name="other" />
            <JSStack.Screen name="third" />
          </JSStack>
        </>
      );
    },
    index: () => <Text testID="index">index</Text>,
    secret: () => <Text testID="secret">secret</Text>,
    other: () => <Text testID="other">other</Text>,
    third: () => <Text testID="third">third</Text>,
  });

  await act(() => router.push('/secret'));
  await act(() => router.push('/other'));
  expect(screen.getByTestId('other')).toBeVisible();

  await act(() => {
    setGuard(false);
    router.push('/third', { inTransition: true });
  });

  expect(screen.getByTestId('third')).toBeVisible();
  expect(screen).toHavePathname('/third');
  expect(screen.getByTestId('is-navigating')).toHaveTextContent('false');

  await act(() => router.back());

  expect(screen.getByTestId('other')).toBeVisible();
  expect(screen).toHavePathname('/other');

  await act(() => router.back());

  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHavePathname('/');
  expect(router.canGoBack()).toBe(false);
});

it('should remove guarded routes from JavaScript stack history when a guard flips false', async () => {
  let setGuard: Dispatch<SetStateAction<boolean>>;

  await renderRouter({
    _layout: function Layout() {
      const [guard, setState] = useState(true);
      setGuard = setState;
      return (
        <JSStack>
          <JSStack.Protected guard={guard}>
            <JSStack.Screen name="secret" />
          </JSStack.Protected>
          <JSStack.Screen name="other" />
        </JSStack>
      );
    },
    index: () => <Text testID="index">index</Text>,
    secret: () => <Text testID="secret">secret</Text>,
    other: () => <Text testID="other">other</Text>,
  });

  await act(() => router.push('/secret'));
  await act(() => router.push('/other'));
  await act(() => setGuard(false));
  await act(() => router.back());

  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHavePathname('/');
  expect(router.canGoBack()).toBe(false);
});
