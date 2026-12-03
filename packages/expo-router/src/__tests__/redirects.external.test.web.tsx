/** @jest-environment jsdom */

import * as Linking from 'expo-linking';
import { createElement, StrictMode } from 'react';

import { router } from '../exports';
import Stack from '../layouts/Stack';
import { Link } from '../link/Link';
import { act, cleanup, fireEvent, renderRouter, screen, waitFor } from '../testing-library';

// Testing Library's visibility matcher needs React Native Web's StyleSheet.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

jest.mock('expo-constants', () => ({
  ...jest.requireActual('expo-constants'),
  expoConfig: {
    extra: {
      router: {
        redirects: [
          { source: '/docs/away', destination: 'https://example.com/help?app=docs#intro' },
          { source: '/docs/old', destination: '/docs/away' },
          { source: '/docs/same', destination: 'http://localhost/docs/same#help' },
        ],
      },
    },
  },
}));

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('replaces the source browser entry with the external destination', async () => {
  window.history.replaceState(null, '', '/docs/same');
  const hrefs: string[] = [];
  // The router tags the entry after the generated screen opens the destination.
  jest.spyOn(window.history, 'replaceState').mockImplementation(() => {
    hrefs.push(window.location.href);
  });

  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => createElement('Text', null, 'Home'),
    },
    { initialUrl: '/docs/same', wrapper: StrictMode }
  );
  jest.useRealTimers();

  expect(hrefs).toEqual(['http://localhost/docs/same#help']);
  expect(window.history.length).toBe(1);
});

it('opens the external destination once on browser startup in Strict Mode', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => createElement('Text', null, 'Home'),
    },
    { initialUrl: '/docs/away', wrapper: StrictMode }
  );
  jest.useRealTimers();

  expect(consoleError).toHaveBeenCalledTimes(1);
  expect(consoleError).toHaveBeenCalledWith(
    expect.objectContaining({ message: 'Not implemented: navigation (except hash changes)' })
  );
});

it('opens the external destination of a config redirect chain once on browser startup in Strict Mode', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => createElement('Text', null, 'Home'),
    },
    { initialUrl: '/docs/old', wrapper: StrictMode }
  );
  jest.useRealTimers();

  expect(consoleError).toHaveBeenCalledTimes(1);
  expect(consoleError).toHaveBeenCalledWith(
    expect.objectContaining({ message: 'Not implemented: navigation (except hash changes)' })
  );
  expect(openURL).not.toHaveBeenCalled();
});

it('opens an external redirect once from a Link in Strict Mode and keeps browser history', async () => {
  window.history.replaceState(null, '', '/docs/first');
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      '+not-found': () => createElement('Text', null, 'Missing screen'),
      'docs/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
      'docs/first': () => createElement('Text', null, 'First screen'),
      'docs/intro': () => (
        <>
          {createElement('Text', null, 'Intro screen')}
          <Link href="/docs/away?from=app#notes">{createElement('Text', null, 'Open help')}</Link>
        </>
      ),
    },
    { initialUrl: '/docs/first', wrapper: StrictMode }
  );
  // jsdom schedules history traversal on real timers.
  jest.useRealTimers();

  await act(() => router.push('/docs/intro'));
  const pushState = jest.spyOn(window.history, 'pushState');

  await fireEvent(screen.getByText('Open help'), 'click', {
    button: 0,
    currentTarget: { target: '' },
    preventDefault: jest.fn(),
  });

  expect(screen.queryByText('Missing screen')).toBeNull();
  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
  expect(screen.getByText('Intro screen')).toBeVisible();
  expect(screen).toHavePathname('/docs/intro');
  expect(window.location.pathname).toBe('/docs/intro');
  expect(pushState).not.toHaveBeenCalled();

  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByText('First screen')).toBeVisible();
    expect(window.location.pathname).toBe('/docs/first');
  });
});

it('keeps the current screen when a browser history restore matches an external redirect', async () => {
  window.history.replaceState(null, '', '/docs/away?from=history');
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      '+not-found': () => createElement('Text', null, 'Missing screen'),
      'docs/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
      'docs/intro': () => createElement('Text', null, 'Intro screen'),
    },
    { initialUrl: '/docs/away?from=history' }
  );
  jest.useRealTimers();
  // Change only the hash on the tracked entry so Back tries to resolve the href again.
  window.history.replaceState(window.history.state, '', '/docs/away?from=history#notes');
  await act(() => router.push('/docs/intro'));
  const go = jest.spyOn(window.history, 'go');

  await act(() => window.history.back());
  await waitFor(() => expect(go).toHaveBeenCalledWith(1));
  await waitFor(() => expect(window.location.pathname).toBe('/docs/intro'));

  expect(openURL).not.toHaveBeenCalled();
  expect(screen.getByText('Intro screen')).toBeVisible();
  expect(screen).toHavePathname('/docs/intro');
});
