/** @jest-environment jsdom */

import { toBeVisible } from '@testing-library/jest-dom/matchers';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createContext, StrictMode, use, useState } from 'react';

import { ExpoRoot } from '../../ExpoRoot';
import { router } from '../../imperative-api';
import { Stack } from '../../layouts/Stack';
import { useFocusEffect as useEagerFocusEffect } from '../../react-navigation/core/useFocusEffect';
import { getMockContext } from '../../testing-library/mock-config';
import * as focusEffect from '../../useFocusEffect';
import { Redirect } from '../Redirect';

expect.extend({ toBeVisible });

const resizeObserver = global.ResizeObserver;

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  jest.replaceProperty(process, 'env', { ...process.env, EXPO_ROUTER_IMPORT_MODE: 'sync' });
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  global.ResizeObserver = resizeObserver;
  jest.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

it('replaces the redirect source in browser history', async () => {
  const GateContext = createContext({ redirects: true, disableRedirect: () => {} });
  const context = getMockContext({
    _layout: function Layout() {
      const [redirects, setRedirects] = useState(true);
      return (
        <GateContext value={{ redirects, disableRedirect: () => setRedirects(false) }}>
          <Stack screenOptions={{ headerShown: false }} />
        </GateContext>
      );
    },
    index: function Home() {
      const { disableRedirect } = use(GateContext);
      return (
        <>
          <div>Home</div>
          <button onClick={() => router.push('/gate')}>Open gate</button>
          <button onClick={disableRedirect}>Disable redirect</button>
        </>
      );
    },
    gate: function Gate() {
      const { redirects } = use(GateContext);
      return (
        <>
          {redirects && <Redirect href="/done" />}
          {!redirects && <div>Gate reopened</div>}
        </>
      );
    },
    done: () => <div>Done</div>,
  });
  render(<ExpoRoot context={context} location="/" />);

  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Open gate' })));
  expect(screen.getByText('Done')).toBeVisible();
  expect(window.location.pathname).toBe('/done');

  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByText('Home')).toBeVisible();
    expect(window.location.pathname).toBe('/');
  });

  // Disable the redirect so restoring Gate on Forward cannot redirect to Done again.
  await act(() => fireEvent.click(screen.getByRole('button', { name: 'Disable redirect' })));
  await act(() => window.history.forward());
  await waitFor(() => {
    expect(screen.getByText('Done')).toBeVisible();
    expect(window.location.pathname).toBe('/done');
  });
});

it('replaces the initial entry once for a directory-relative Redirect in Strict Mode', async () => {
  // Exercise replay on mount even while Router's focus hook waits for navigation to load.
  jest.spyOn(focusEffect, 'useFocusEffect').mockImplementation(useEagerFocusEffect);
  window.history.replaceState(null, '', '/gate');
  const replaceState = jest.spyOn(window.history, 'replaceState');
  const context = getMockContext({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    gate: () => <Redirect href="./next" relativeToDirectory />,
    'gate/next': () => <div>Destination</div>,
    'gate/next/next': () => <div>Wrong destination</div>,
  });

  render(
    <StrictMode>
      <ExpoRoot context={context} location="/gate" />
    </StrictMode>
  );

  expect(await screen.findByText('Destination')).toBeVisible();
  expect(window.location.pathname).toBe('/gate/next');
  const destinations = replaceState.mock.calls.map(([, , href]) => href);
  expect(destinations.filter((href) => href === '/gate/next')).toEqual(['/gate/next']);
});
