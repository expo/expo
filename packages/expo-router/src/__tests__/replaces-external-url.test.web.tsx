/** @jest-environment jsdom */

import { fireEvent as domFireEvent, render, screen as domScreen } from '@testing-library/react';
import * as Linking from 'expo-linking';
import { createElement, StrictMode } from 'react';

import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import { Link } from '../link/Link';
import { Redirect } from '../link/Redirect';
import { act, cleanup, fireEvent, renderRouter, screen } from '../testing-library';

jest.mock('react-native', () => jest.requireActual('react-native-web'));

jest.mock('expo-constants', () => ({
  ...jest.requireActual('expo-constants'),
  expoConfig: {
    extra: {
      router: {
        redirects: [
          { source: '/away-from-gate', destination: 'http://localhost/gate#help' },
          { source: '/away-from-home', destination: 'http://localhost/#help' },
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

it('replaces the startup entry when Redirect points to an external URL', async () => {
  window.history.replaceState(null, '', '/before');
  window.history.pushState(null, '', '/gate');
  const historyLength = window.history.length;

  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      gate: () => <Redirect href="http://localhost/gate#help" />,
    },
    { initialUrl: '/gate' }
  );
  jest.useRealTimers();

  expect(window.location.href).toBe('http://localhost/gate#help');
  expect(window.history.length - historyLength).toBe(0);
});

it('replaces the startup entry when Redirect resolves to an external URL through config', async () => {
  window.history.replaceState(null, '', '/before');
  window.history.pushState(null, '', '/gate');
  const historyLength = window.history.length;

  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      gate: () => <Redirect href="/away-from-gate" />,
    },
    { initialUrl: '/gate' }
  );
  jest.useRealTimers();

  expect(window.location.href).toBe('http://localhost/gate#help');
  expect(window.history.length - historyLength).toBe(0);
});

it('replaces the pushed entry when Redirect points to an external URL', async () => {
  window.history.replaceState(null, '', '/');
  const historyLength = window.history.length;

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => null,
    gate: () => <Redirect href="http://localhost/gate#help" />,
  });
  await act(() => router.push('/gate'));
  jest.useRealTimers();

  expect(window.location.href).toBe('http://localhost/gate#help');
  expect(window.history.length - historyLength).toBe(1);
});

it('replaces the pushed entry when Redirect resolves to an external URL through config', async () => {
  window.history.replaceState(null, '', '/');
  const historyLength = window.history.length;

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => null,
    gate: () => <Redirect href="/away-from-gate" />,
  });
  await act(() => router.push('/gate'));
  jest.useRealTimers();

  expect(window.location.href).toBe('http://localhost/gate#help');
  expect(window.history.length - historyLength).toBe(1);
});

it('replaces the current entry when router.replace points to an external URL', async () => {
  window.history.replaceState(null, '', '/');
  const historyLength = window.history.length;

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => null,
  });
  await act(() => router.replace('http://localhost/#help'));
  jest.useRealTimers();

  expect(window.location.href).toBe('http://localhost/#help');
  expect(window.history.length - historyLength).toBe(0);
});

it('replaces the current entry when router.replace resolves to an external URL through config', async () => {
  window.history.replaceState(null, '', '/');
  const historyLength = window.history.length;

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => null,
  });
  await act(() => router.replace('/away-from-home'));
  jest.useRealTimers();

  expect(window.location.href).toBe('http://localhost/#help');
  expect(window.history.length - historyLength).toBe(0);
});

it('replaces the current entry when Link replace points to an external URL', async () => {
  window.history.replaceState(null, '', '/');
  const historyLength = window.history.length;

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <Link replace href="http://localhost/#help">
        {createElement('Text', null, 'Open help')}
      </Link>
    ),
  });
  await fireEvent(screen.getByText('Open help'), 'click', {
    button: 0,
    currentTarget: { target: '' },
    preventDefault: jest.fn(),
  });
  jest.useRealTimers();

  expect(window.location.href).toBe('http://localhost/#help');
  expect(window.history.length - historyLength).toBe(0);
});

it('replaces the current entry when Link replace resolves to an external URL through config', async () => {
  window.history.replaceState(null, '', '/');
  const historyLength = window.history.length;

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <Link replace href="/away-from-home">
        {createElement('Text', null, 'Open help')}
      </Link>
    ),
  });
  await fireEvent(screen.getByText('Open help'), 'click', {
    button: 0,
    currentTarget: { target: '' },
    preventDefault: jest.fn(),
  });
  jest.useRealTimers();

  expect(window.location.href).toBe('http://localhost/#help');
  expect(window.history.length - historyLength).toBe(0);
});

it('starts the external replacement once in Strict Mode after a push in the same batch', async () => {
  window.history.replaceState(null, '', '/');
  const historyLength = window.history.length;
  const sourceEntries: { href: string; added: number }[] = [];
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {
    sourceEntries.push({
      href: window.location.href,
      added: window.history.length - historyLength,
    });
  });

  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => null,
      details: () => null,
    },
    { wrapper: StrictMode }
  );
  jest.useRealTimers();

  await act(() => {
    router.push('/details');
    router.replace('https://example.com/help?app=docs#intro');
  });

  expect(consoleError).toHaveBeenCalledTimes(1);
  expect(consoleError).toHaveBeenCalledWith(
    expect.objectContaining({ message: 'Not implemented: navigation (except hash changes)' })
  );
  expect(sourceEntries).toEqual([{ href: 'http://localhost/details', added: 1 }]);
});

it('keeps the redirect entry current when a push follows an external replacement in the same batch', async () => {
  window.history.replaceState(null, '', '/');
  const historyLength = window.history.length;
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => null,
    details: () => null,
  });
  jest.useRealTimers();

  await act(() => {
    router.replace('https://example.com/help');
    router.push('/details');
  });

  expect(consoleError).toHaveBeenCalledTimes(1);
  expect(consoleError).toHaveBeenCalledWith(
    expect.objectContaining({ message: 'Not implemented: navigation (except hash changes)' })
  );
  expect(window.location.pathname).toBe('/');
  expect(window.history.length - historyLength).toBe(0);
});

it('applies a push in the same batch after a replacement with an invalid external URL', async () => {
  window.history.replaceState(null, '', '/');
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => null,
    details: () => null,
    done: () => null,
  });
  jest.useRealTimers();

  await act(() => {
    router.replace('https://exa mple.com:xx/help');
    router.push('/details');
  });

  expect(consoleError).toHaveBeenCalledTimes(1);
  expect(consoleError).toHaveBeenCalledWith(
    expect.objectContaining({
      message:
        'Could not resolve the given string "https://exa mple.com:xx/help" relative to the base URL "http://localhost/"',
    })
  );
  expect(window.location.pathname).toBe('/details');

  await act(() => router.push('/done'));
  expect(window.location.pathname).toBe('/done');
});

it('opens an external Link replace outside the Expo Router root', () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

  render(
    <Link replace href="https://example.com/help">
      Open help
    </Link>
  );
  domFireEvent.click(domScreen.getByRole('link', { name: 'Open help' }));

  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('https://example.com/help');
});
