/** @jest-environment jsdom */

import { createElement } from 'react';

import type { RedirectConfig } from '../exports';
import { router, Slot } from '../exports';
import Stack from '../layouts/Stack';
import { act, renderRouter, screen, waitFor } from '../testing-library';

// Testing Library's visibility matcher needs React Native Web's StyleSheet here.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

const mockRedirects = jest.fn(() => [] as RedirectConfig[]);
const mockRewrites = jest.fn(() => [] as RedirectConfig[]);

jest.mock('expo-constants', () => {
  const original = jest.requireActual('expo-constants');
  return {
    ...original,
    expoConfig: {
      extra: {
        router: {
          get redirects() {
            return mockRedirects();
          },
          get rewrites() {
            return mockRewrites();
          },
        },
      },
    },
  };
});

beforeEach(() => {
  mockRedirects.mockReturnValue([]);
  mockRewrites.mockReturnValue([]);
});

it('redirects a static page to the matching dynamic segment', async () => {
  mockRedirects.mockReturnValue([
    {
      source: '/old/[id]',
      destination: '/new/[id]',
    } as RedirectConfig,
  ]);

  const result = await renderRouter(
    {
      index: () => null,
      'new/[id]': () => null,
    },
    { initialUrl: '/old/abc' }
  );

  try {
    expect(screen).toHavePathname('/new/abc');
  } finally {
    await result.unmount();
    jest.useRealTimers();
  }
});

it('redirects a three-segment static page to an absolute path', async () => {
  mockRedirects.mockReturnValue([
    {
      source: '/browse/products/[productId]',
      destination: '/products/[productId]',
    } as RedirectConfig,
  ]);

  const result = await renderRouter(
    {
      index: () => null,
      'products/[productId]': () => null,
    },
    { initialUrl: '/browse/products/sku-1' }
  );

  try {
    expect(screen).toHavePathname('/products/sku-1');
  } finally {
    await result.unmount();
    jest.useRealTimers();
  }
});

it('keeps the query string on a static redirect page', async () => {
  mockRedirects.mockReturnValue([
    {
      source: '/old/[id]',
      destination: '/new/[id]',
    } as RedirectConfig,
  ]);

  const result = await renderRouter(
    {
      index: () => null,
      'new/[id]': () => null,
    },
    { initialUrl: '/old/abc?utm_source=x' }
  );

  try {
    expect(screen).toHavePathnameWithParams('/new/abc?utm_source=x');
  } finally {
    await result.unmount();
    jest.useRealTimers();
  }
});

it('renders the rewrite destination inside its layout on the initial page', async () => {
  mockRewrites.mockReturnValue([{ source: '/rw-stack', destination: '/stack' } as RedirectConfig]);

  const result = await renderRouter(
    {
      index: () => null,
      'stack/_layout': () => (
        <>
          {createElement('Text', null, 'Stack layout')}
          <Slot />
        </>
      ),
      'stack/index': () => createElement('Text', null, 'Stack index'),
    },
    { initialUrl: '/rw-stack' }
  );

  try {
    expect(screen.getByText('Stack layout')).toBeVisible();
    expect(screen.getByText('Stack index')).toBeVisible();
  } finally {
    await result.unmount();
    jest.useRealTimers();
  }
});

it('keeps the rewrite source URL in the address bar on the initial page', async () => {
  mockRewrites.mockReturnValue([{ source: '/rw-stack', destination: '/stack' } as RedirectConfig]);

  const result = await renderRouter(
    {
      index: () => null,
      'stack/_layout': () => <Slot />,
      'stack/index': () => null,
    },
    { initialUrl: '/rw-stack' }
  );

  try {
    expect(screen).toHavePathname('/stack');
    expect(window.location.pathname).toBe('/rw-stack');
  } finally {
    await result.unmount();
    jest.useRealTimers();
  }
});

it('adds catch-all rewrite params to the query like the server on the initial page', async () => {
  mockRewrites.mockReturnValue([
    { source: '/rwcatch/[...rest]', destination: '/stack' } as RedirectConfig,
  ]);

  const result = await renderRouter(
    {
      index: () => null,
      'stack/_layout': () => <Slot />,
      'stack/index': () => null,
    },
    { initialUrl: '/rwcatch/a/b?x=1' }
  );

  try {
    expect(screen).toHavePathname('/stack');
    expect(screen).toHaveSearchParams({ rest: 'a/b', x: '1' });
    expect(window.location.pathname + window.location.search).toBe('/rwcatch/a/b?x=1');
  } finally {
    await result.unmount();
    jest.useRealTimers();
  }
});

it('restores the rewrite source URL after router.back() to the initial page', async () => {
  mockRewrites.mockReturnValue([{ source: '/rw-stack', destination: '/stack' } as RedirectConfig]);

  const result = await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => null,
      'stack/_layout': () => (
        <>
          {createElement('Text', null, 'Stack layout')}
          <Slot />
        </>
      ),
      'stack/index': () => null,
      other: () => createElement('Text', null, 'Other'),
    },
    { initialUrl: '/rw-stack' }
  );

  try {
    await act(() => router.push('/other'));
    // jsdom schedules history traversal on real timers.
    jest.useRealTimers();

    await act(() => router.back());

    await waitFor(() => expect(window.location.pathname).toBe('/rw-stack'));
    expect(screen.getByText('Stack layout')).toBeVisible();
  } finally {
    await result.unmount();
    jest.useRealTimers();
  }
});

it('restores the rewrite source URL after browser back to the initial page', async () => {
  mockRewrites.mockReturnValue([{ source: '/rw-stack', destination: '/stack' } as RedirectConfig]);

  const result = await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => null,
      'stack/_layout': () => (
        <>
          {createElement('Text', null, 'Stack layout')}
          <Slot />
        </>
      ),
      'stack/index': () => null,
      other: () => createElement('Text', null, 'Other'),
    },
    { initialUrl: '/rw-stack' }
  );

  try {
    await act(() => router.push('/other'));
    // jsdom schedules history traversal on real timers.
    jest.useRealTimers();

    await act(() => window.history.back());

    await waitFor(() => expect(screen).toHavePathname('/stack'));
    expect(window.location.pathname).toBe('/rw-stack');
  } finally {
    await result.unmount();
    jest.useRealTimers();
  }
});

it('applies a rewrite to the initial URL under a base URL', async () => {
  mockRewrites.mockReturnValue([{ source: '/rw-stack', destination: '/stack' } as RedirectConfig]);

  let result: Awaited<ReturnType<typeof renderRouter>> | undefined;
  try {
    process.env.EXPO_BASE_URL = '/base';
    result = await renderRouter(
      {
        index: () => null,
        'stack/_layout': () => (
          <>
            {createElement('Text', null, 'Stack layout')}
            <Slot />
          </>
        ),
        'stack/index': () => null,
      },
      { initialUrl: '/base/rw-stack' }
    );

    expect(screen.getByText('Stack layout')).toBeVisible();
    expect(window.location.pathname).toBe('/base/rw-stack');
  } finally {
    delete process.env.EXPO_BASE_URL;
    await result?.unmount();
    jest.useRealTimers();
  }
});

it('applies rewrites in one ordered pass like the server on the initial page', async () => {
  mockRewrites.mockReturnValue([
    { source: '/other', destination: '/stack' } as RedirectConfig,
    { source: '/rw-other', destination: '/other' } as RedirectConfig,
  ]);

  const result = await renderRouter(
    {
      index: () => null,
      'stack/_layout': () => <Slot />,
      'stack/index': () => null,
      other: () => null,
    },
    { initialUrl: '/rw-other' }
  );

  try {
    expect(screen).toHavePathname('/other');
  } finally {
    await result.unmount();
    jest.useRealTimers();
  }
});

it('keeps the rewrite source URL after router.setParams() on the initial page', async () => {
  mockRewrites.mockReturnValue([{ source: '/rw-stack', destination: '/stack' } as RedirectConfig]);

  const result = await renderRouter(
    {
      index: () => null,
      'stack/_layout': () => <Slot />,
      'stack/index': () => null,
    },
    { initialUrl: '/rw-stack' }
  );

  try {
    await act(() => router.setParams({ y: '2' }));

    expect(screen).toHavePathnameWithParams('/stack?y=2');
    expect(window.location.pathname + window.location.search).toBe('/rw-stack?y=2');
  } finally {
    await result.unmount();
    jest.useRealTimers();
  }
});

it('applies a rewrite when the browser returns to a rewrite source from an earlier page load', async () => {
  mockRewrites.mockReturnValue([{ source: '/rw-stack', destination: '/stack' } as RedirectConfig]);
  // An earlier page load left these entries; their ids are unknown to this page load.
  window.history.replaceState({ id: 'earlier:0' }, '', '/rw-stack');
  window.history.pushState({ id: 'earlier:1' }, '', '/other');

  const result = await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => null,
      'stack/_layout': () => (
        <>
          {createElement('Text', null, 'Stack layout')}
          <Slot />
        </>
      ),
      'stack/index': () => null,
      other: () => null,
    },
    { initialUrl: '/other' }
  );

  try {
    // jsdom schedules history traversal on real timers.
    jest.useRealTimers();

    await act(() => window.history.back());

    await waitFor(() => expect(screen).toHavePathname('/stack'));
    expect(screen.getByText('Stack layout')).toBeVisible();
    expect(window.location.pathname).toBe('/rw-stack');
  } finally {
    await result.unmount();
    jest.useRealTimers();
  }
});
