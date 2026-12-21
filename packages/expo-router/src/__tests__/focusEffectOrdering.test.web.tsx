/** @jest-environment jsdom */

import { toBeVisible } from '@testing-library/jest-dom/matchers';
import { act, render, screen } from '@testing-library/react';
import { useFocusEffect } from 'expo-router/react-navigation';
import { useCallback } from 'react';

import { ExpoRoot } from '../ExpoRoot';
import { router } from '../exports';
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
