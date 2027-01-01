/** @jest-environment jsdom */

import { toBeVisible } from '@testing-library/jest-dom/matchers';
import { act, render, screen } from '@testing-library/react';
import { useFocusEffect } from 'expo-router/react-navigation';
import { Suspense, use, useCallback } from 'react';

import { ExpoRoot } from '../ExpoRoot';
import { router, usePathname } from '../exports';
import { Stack } from '../layouts/Stack';
import { getMockContext } from '../testing-library/mock-config';

expect.extend({ toBeVisible });

const resizeObserver = global.ResizeObserver;

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  global.ResizeObserver = resizeObserver;
});

it('cleans up the retained screen before starting the pushed screen focus effect', async () => {
  const effects: string[] = [];

  function Screen({ name }: { name: string }) {
    useFocusEffect(
      useCallback(() => {
        effects.push(`setup ${name}`);
        return () => {
          effects.push(`cleanup ${name}`);
        };
      }, [name])
    );
    return <div>{name}</div>;
  }

  const context = getMockContext({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => <Screen name="Home" />,
    second: () => <Screen name="Second" />,
  });
  render(<ExpoRoot context={context} location="/" />);

  await act(() => router.push('/second'));

  expect(screen.getByText('Second')).toBeVisible();
  expect(effects).toEqual(['setup Home', 'cleanup Home', 'setup Second']);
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
    return <div>{name}</div>;
  }

  const context = getMockContext({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => (
      <Suspense fallback={<div>Loading Home</div>}>
        <Screen name="Home" />
      </Suspense>
    ),
    second: () => <Screen name="Second" />,
  });
  render(<ExpoRoot context={context} location="/" />);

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
    return <div>Second</div>;
  }

  const context = getMockContext({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => <div>Home</div>,
    second: () => (
      <Suspense fallback={<div>Loading Second</div>}>
        <Second />
      </Suspense>
    ),
    third: function Third() {
      useFocusEffect(
        useCallback(() => {
          effects.push('setup Third');
        }, [])
      );
      return <div>Third</div>;
    },
  });
  render(<ExpoRoot context={context} location="/" />);

  await act(() => router.prefetch('/second'));

  expect(screen.getByText('Second')).not.toBeVisible();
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
    return <div>Second</div>;
  }

  const context = getMockContext({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => <div>Home</div>,
    'second/_layout': () => (
      <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />
    ),
    'second/index': () => (
      <Suspense fallback={<div>Loading Second</div>}>
        <Second />
      </Suspense>
    ),
    third: function Third() {
      useFocusEffect(
        useCallback(() => {
          effects.push('setup Third');
        }, [])
      );
      return <div>Third</div>;
    },
  });
  render(<ExpoRoot context={context} location="/" />);

  await act(() => router.prefetch('/second'));

  expect(screen.getByText('Second')).not.toBeVisible();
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
    return <div>Second</div>;
  }

  function ChildLayout() {
    if (usePathname() === '/second') {
      use(pendingLayout);
    }
    return <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />;
  }

  const context = getMockContext({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => <div>Home</div>,
    'second/_layout': () => (
      <Suspense fallback={<div>Loading Layout</div>}>
        <ChildLayout />
      </Suspense>
    ),
    'second/index': () => (
      <Suspense fallback={<div>Loading Second</div>}>
        <Second />
      </Suspense>
    ),
    third: function Third() {
      useFocusEffect(
        useCallback(() => {
          effects.push('setup Third');
        }, [])
      );
      return <div>Third</div>;
    },
  });
  render(<ExpoRoot context={context} location="/" />);

  await act(() => router.prefetch('/second'));

  expect(screen.getByText('Second')).not.toBeVisible();
  expect(effects).toEqual([]);

  await act(() => router.push('/second'));

  expect(screen.getByText('Loading Layout')).toBeVisible();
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
    return <div>Home</div>;
  }

  const context = getMockContext({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => (
      <Suspense fallback={<div>Loading Home</div>}>
        <Home />
      </Suspense>
    ),
    second: () => <div>Second</div>,
  });
  render(<ExpoRoot context={context} location="/" />);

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
