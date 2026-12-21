// Match the native app so React Navigation uses layout effects for its state updates.
// @ts-expect-error React Native does not ship types for this internal setup module.
import 'react-native/Libraries/Core/setUpNavigator';
import { useFocusEffect } from 'expo-router/react-navigation';
import { memo, useCallback, useEffect, useLayoutEffect } from 'react';
import { Text } from 'react-native';

import { router, useIsFocused, useNavigation, usePathname } from '../exports';
import { Stack } from '../layouts/Stack';
import { act, renderRouter, screen } from '../testing-library';

jest.mock('react-native/Libraries/Core/setUpNavigator', () => {
  // Give React Native a navigator local to this test file.
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  return jest.requireActual('react-native/Libraries/Core/setUpNavigator');
});

afterEach(() => {
  jest.useRealTimers();
});

it('cleans up focus effects before starting the next one and delivers blur to retained listeners', async () => {
  const effects: string[] = [];
  const listeners: string[] = [];

  function FocusOnlyListener() {
    const navigation = useNavigation();
    useLayoutEffect(
      () => () => {
        listeners.push('child layout cleanup');
      },
      []
    );
    useEffect(() => {
      const unsubscribe = navigation.addListener('blur', () => listeners.push('child blur'));
      return () => {
        listeners.push('child unsubscribe');
        unsubscribe();
      };
    }, [navigation]);
    return null;
  }

  const Screen = memo(function Screen({ name }: { name: string }) {
    useFocusEffect(
      useCallback(() => {
        effects.push(`setup ${name}`);
        return () => {
          effects.push(`cleanup ${name}`);
        };
      }, [name])
    );
    return <Text>{name}</Text>;
  });

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const navigation = useNavigation();
      const pathname = usePathname();
      const isFocused = useIsFocused();
      useEffect(
        () => navigation.addListener('blur', () => listeners.push(`home blur ${pathname}`)),
        [navigation, pathname]
      );
      return (
        <>
          <Screen name="Home" />
          {isFocused && <FocusOnlyListener />}
        </>
      );
    },
    second: function Second() {
      const navigation = useNavigation();
      useEffect(
        () => navigation.addListener('blur', () => listeners.push('popped screen blur')),
        [navigation]
      );
      return <Screen name="Second" />;
    },
  });

  await act(() => router.push('/second'));

  expect(screen.getByText('Second')).toBeVisible();
  expect(listeners).toEqual(['child layout cleanup', 'child unsubscribe', 'home blur /second']);

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
  expect(listeners).toEqual(['child layout cleanup', 'child unsubscribe', 'home blur /second']);
  expect(effects).toEqual([
    'setup Home',
    'cleanup Home',
    'setup Second',
    'cleanup Second',
    'setup Home',
  ]);
});
