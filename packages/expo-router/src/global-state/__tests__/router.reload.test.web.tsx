/** @jest-environment jsdom */

import { toBeVisible } from '@testing-library/jest-dom/matchers';
import { act as domAct, render, screen } from '@testing-library/react';

import { ExpoRoot, router, useRouter } from '../../exports';
import { renderHook } from '../../hooks/__tests__/renderHook';
import { Stack } from '../../layouts/Stack';
import { act } from '../../testing-library';
import { getMockContext } from '../../testing-library/mock-config';
import { getRouteInfoFromState } from '../getRouteInfoFromState';
import { navigationRef } from '../navigationRef';

expect.extend({ toBeVisible });

global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

it('throws the client error and preserves the current web screen and back history', async () => {
  process.env.EXPO_ROUTER_IMPORT_MODE = 'sync';
  const context = getMockContext({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <div>Home</div>,
    detail: () => <div>Detail</div>,
  });
  render(<ExpoRoot context={context} location="/" />);

  expect(screen.getByText('Home')).toBeVisible();
  await domAct(() => router.push('/detail'));
  expect(screen.getByText('Detail')).toBeVisible();

  let thrown: unknown;
  await domAct(() => {
    try {
      router.reload();
    } catch (error) {
      thrown = error;
    }
  });

  expect(thrown).toBeInstanceOf(Error);
  expect(thrown).toHaveProperty(
    'message',
    'The reload method is not implemented in the client-side router yet.'
  );
  expect(screen.getByText('Detail')).toBeVisible();
  expect(getRouteInfoFromState(navigationRef.getRootState()).pathname).toBe('/detail');

  await domAct(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(getRouteInfoFromState(navigationRef.getRootState()).pathname).toBe('/');
});

it('throws the client error when useRouter().reload is called on web', async () => {
  const { result } = await renderHook(useRouter, ['index', 'detail']);

  let thrown: unknown;
  await act(() => {
    try {
      result.current.reload();
    } catch (error) {
      thrown = error;
    }
  });

  expect(thrown).toBeInstanceOf(Error);
  expect(thrown).toHaveProperty(
    'message',
    'The reload method is not implemented in the client-side router yet.'
  );
  expect(getRouteInfoFromState(navigationRef.getRootState()).pathname).toBe('/');
});
