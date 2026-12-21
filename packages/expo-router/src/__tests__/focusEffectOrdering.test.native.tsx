// Match the native app so React Navigation uses layout effects for its state updates.
// @ts-expect-error React Native does not ship types for this internal setup module.
import 'react-native/Libraries/Core/setUpNavigator';
import { useFocusEffect } from 'expo-router/react-navigation';
import { memo, Suspense, use, useCallback, useEffect, useLayoutEffect } from 'react';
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

it('cleans up focus effects before starting the next one when the outgoing screen suspends', async () => {
  const effects: string[] = [];
  const pending = new Promise<never>(() => {});

  function Screen({ name }: { name: string }) {
    const pathname = usePathname();
    useFocusEffect(
      useCallback(() => {
        effects.push(`setup ${name}`);
        return () => {
          effects.push(`cleanup ${name}`);
        };
      }, [name])
    );
    if (name === 'Home' && pathname === '/second') {
      use(pending);
    }
    return <Text>{name}</Text>;
  }

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => (
      <Suspense fallback={<Text>Loading Home</Text>}>
        <Screen name="Home" />
      </Suspense>
    ),
    second: () => <Screen name="Second" />,
  });

  await act(() => router.push('/second'));

  expect(screen.getByText('Second')).toBeVisible();
  expect(effects).toEqual(['setup Home', 'cleanup Home', 'setup Second']);

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
  expect(effects).toEqual([
    'setup Home',
    'cleanup Home',
    'setup Second',
    'cleanup Second',
    'setup Home',
  ]);
});

it('cleans up before the next focus effect when a prefetched screen suspends on push', async () => {
  const effects: string[] = [];
  const pending = new Promise<never>(() => {});

  function Second() {
    const pathname = usePathname();
    useFocusEffect(
      useCallback(() => {
        effects.push('setup Second');
        return () => {
          effects.push('cleanup Second');
        };
      }, [])
    );
    if (pathname !== '/') {
      use(pending);
    }
    return <Text>Second</Text>;
  }

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    second: () => (
      <Suspense fallback={<Text>Loading Second</Text>}>
        <Second />
      </Suspense>
    ),
    third: function Third() {
      useFocusEffect(
        useCallback(() => {
          effects.push('setup Third');
        }, [])
      );
      return <Text>Third</Text>;
    },
  });

  await act(() => router.prefetch('/second'));

  expect(screen.getByText('Second', { includeHiddenElements: true })).not.toBeVisible();
  expect(effects).toEqual([]);

  await act(() => router.push('/second'));

  expect(screen.getByText('Loading Second')).toBeVisible();
  expect(effects).toEqual(['setup Second']);

  await act(() => router.push('/third'));

  expect(screen.getByText('Third')).toBeVisible();
  expect(effects).toEqual(['setup Second', 'cleanup Second', 'setup Third']);
});

it('cleans up a suspended leaf after its prefetched parent is promoted', async () => {
  const effects: string[] = [];
  const pending = new Promise<never>(() => {});

  function Second() {
    const pathname = usePathname();
    useFocusEffect(
      useCallback(() => {
        effects.push('setup Second');
        return () => {
          effects.push('cleanup Second');
        };
      }, [])
    );
    if (pathname !== '/') {
      use(pending);
    }
    return <Text>Second</Text>;
  }

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    'second/_layout': () => (
      <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />
    ),
    'second/index': () => (
      <Suspense fallback={<Text>Loading Second</Text>}>
        <Second />
      </Suspense>
    ),
    third: function Third() {
      useFocusEffect(
        useCallback(() => {
          effects.push('setup Third');
        }, [])
      );
      return <Text>Third</Text>;
    },
  });

  await act(() => router.prefetch('/second'));

  expect(screen.getByText('Second', { includeHiddenElements: true })).not.toBeVisible();
  expect(effects).toEqual([]);

  await act(() => router.push('/second'));

  expect(screen.getByText('Loading Second')).toBeVisible();
  expect(effects).toEqual(['setup Second']);

  await act(() => router.push('/third'));

  expect(screen.getByText('Third')).toBeVisible();
  expect(effects).toEqual(['setup Second', 'cleanup Second', 'setup Third']);
});

it('cleans up a suspended leaf when its prefetched layout resumes during blur', async () => {
  const effects: string[] = [];
  const pendingLayout = new Promise<never>(() => {});
  const pendingLeaf = new Promise<never>(() => {});

  function Second() {
    const pathname = usePathname();
    useFocusEffect(
      useCallback(() => {
        effects.push('setup Second');
        return () => {
          effects.push('cleanup Second');
        };
      }, [])
    );
    if (pathname === '/third') {
      use(pendingLeaf);
    }
    return <Text>Second</Text>;
  }

  function ChildLayout() {
    if (usePathname() === '/second') {
      use(pendingLayout);
    }
    return <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />;
  }

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    'second/_layout': () => (
      <Suspense fallback={<Text>Loading Layout</Text>}>
        <ChildLayout />
      </Suspense>
    ),
    'second/index': () => (
      <Suspense fallback={<Text>Loading Second</Text>}>
        <Second />
      </Suspense>
    ),
    third: function Third() {
      useFocusEffect(
        useCallback(() => {
          effects.push('setup Third');
        }, [])
      );
      return <Text>Third</Text>;
    },
  });

  await act(() => router.prefetch('/second'));

  expect(screen.getByText('Second', { includeHiddenElements: true })).not.toBeVisible();
  expect(effects).toEqual([]);

  await act(() => router.push('/second'));

  expect(screen.getByText('Loading Layout')).toBeVisible();
  expect(effects).toEqual(['setup Second']);

  await act(() => router.push('/third'));

  expect(screen.getByText('Third')).toBeVisible();
  expect(effects).toEqual(['setup Second', 'cleanup Second', 'setup Third']);
});

it('cleans up a prefetched child navigator that suspends on push', async () => {
  const effects: string[] = [];
  const pending = new Promise<never>(() => {});

  function Second() {
    useFocusEffect(
      useCallback(() => {
        effects.push('setup Second');
        return () => {
          effects.push('cleanup Second');
        };
      }, [])
    );
    return <Text>Second</Text>;
  }

  function ChildLayout() {
    if (usePathname() !== '/') {
      use(pending);
    }
    return <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />;
  }

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    'second/_layout': () => (
      <Suspense fallback={<Text>Loading Second</Text>}>
        <ChildLayout />
      </Suspense>
    ),
    'second/index': Second,
    third: function Third() {
      useFocusEffect(
        useCallback(() => {
          effects.push('setup Third');
        }, [])
      );
      return <Text>Third</Text>;
    },
  });

  await act(() => router.prefetch('/second'));

  expect(screen.getByText('Second', { includeHiddenElements: true })).not.toBeVisible();
  expect(effects).toEqual([]);

  await act(() => router.push('/second'));

  expect(screen.getByText('Loading Second')).toBeVisible();
  expect(effects).toEqual(['setup Second']);

  await act(() => router.push('/third'));

  expect(screen.getByText('Third')).toBeVisible();
  expect(effects).toEqual(['setup Second', 'cleanup Second', 'setup Third']);
});

it('runs the retained screen focus effect once when returning suspends', async () => {
  const effects: string[] = [];
  const { promise, resolve } = Promise.withResolvers<void>();
  let shouldSuspend = false;

  function Home() {
    const pathname = usePathname();
    useFocusEffect(
      useCallback(() => {
        effects.push('setup');
        return () => {
          effects.push('cleanup');
        };
      }, [])
    );
    if (pathname === '/' && shouldSuspend) {
      use(promise);
    }
    return <Text>Home</Text>;
  }

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => (
      <Suspense fallback={<Text>Loading Home</Text>}>
        <Home />
      </Suspense>
    ),
    second: () => <Text>Second</Text>,
  });

  await act(() => router.push('/second'));

  expect(screen.getByText('Second')).toBeVisible();
  expect(effects).toEqual(['setup', 'cleanup']);

  shouldSuspend = true;
  await act(() => router.back());

  expect(screen.getByText('Loading Home')).toBeVisible();
  expect(effects).toEqual(['setup', 'cleanup', 'setup']);

  await act(async () => resolve());

  expect(screen.getByText('Home')).toBeVisible();
  expect(effects).toEqual(['setup', 'cleanup', 'setup']);
});

it('cleans up a focused child when its parent navigates away while the child navigator is suspended', async () => {
  const effects: string[] = [];
  const pending = new Promise<never>(() => {});

  function ChildLayout() {
    if (usePathname() === '/second') {
      use(pending);
    }
    return <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />;
  }

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    '(home)/_layout': () => (
      <Suspense fallback={<Text>Loading Home</Text>}>
        <ChildLayout />
      </Suspense>
    ),
    '(home)/index': function Home() {
      useFocusEffect(
        useCallback(() => {
          effects.push('setup Home');
          return () => {
            effects.push('cleanup Home');
          };
        }, [])
      );
      return <Text>Home</Text>;
    },
    second: function Second() {
      useFocusEffect(
        useCallback(() => {
          effects.push('setup Second');
          return () => {
            effects.push('cleanup Second');
          };
        }, [])
      );
      return <Text>Second</Text>;
    },
  });

  await act(() => router.push('/second'));

  expect(screen.getByText('Second')).toBeVisible();
  expect(effects).toEqual(['setup Home', 'cleanup Home', 'setup Second']);

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
  expect(effects).toEqual([
    'setup Home',
    'cleanup Home',
    'setup Second',
    'cleanup Second',
    'setup Home',
  ]);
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
