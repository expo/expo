/** @jest-environment jsdom */

import { act, cleanup, screen, waitFor } from '@testing-library/react-native';
import { createElement, useEffect } from 'react';

import { router, useLocalSearchParams, useUnstableGlobalHref } from '../exports';
import Stack from '../layouts/Stack';
import { renderRouter } from '../testing-library';

// Testing Library's visibility matcher needs React Native Web's StyleSheet.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
});

it('sets params from the initial screen effect', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const { tab } = useLocalSearchParams();
      useEffect(() => {
        router.setParams({ tab: 'activity' });
      }, []);
      return createElement('Text', null, 'Tab: ', tab);
    },
  });
  jest.useRealTimers();

  expect(screen.getByText('Tab: activity')).toBeVisible();
  expect(window.location.search).toBe('?tab=activity');
});

it('edits the current browser entry and preserves a shared route on Forward', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', null, 'Home'),
    search: function Search() {
      const { q } = useLocalSearchParams();
      return createElement('Text', null, 'Search ', q);
    },
    '(first)/report': () => createElement('Text', null, 'First report'),
    '(second)/report': () => createElement('Text', null, 'Second report'),
  });
  // jsdom schedules history traversal on real timers.
  jest.useRealTimers();

  await act(() => router.push('/search?q=old'));
  await act(() => router.push('/(second)/report'));
  expect(screen.getByText('Second report')).toBeVisible();
  expect(window.location.pathname).toBe('/report');

  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByText('Search old')).toBeVisible();
    expect(window.location.pathname).toBe('/search');
    expect(window.location.search).toBe('?q=old');
  });

  await act(() => router.setParams({ q: 'edited' }));
  expect(screen.getByText('Search edited')).toBeVisible();
  expect(window.location.pathname).toBe('/search');
  expect(window.location.search).toBe('?q=edited');

  await act(() => window.history.forward());
  await waitFor(() => {
    expect(screen.getByText('Second report')).toBeVisible();
    expect(window.location.pathname).toBe('/report');
  });

  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByText('Search edited')).toBeVisible();
    expect(window.location.pathname).toBe('/search');
    expect(window.location.search).toBe('?q=edited');
  });

  await act(() => router.back());
  await waitFor(() => {
    expect(screen.getByText('Home')).toBeVisible();
    expect(window.location.pathname).toBe('/');
  });
});

it('sets and clears the browser fragment while preserving the address-bar query', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', null, 'Home'),
    search: function Search() {
      const { '#': fragment } = useLocalSearchParams();
      return createElement('Text', null, 'Fragment ', fragment || 'empty');
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/search?q=router#before'));
  expect(screen.getByText('Fragment before')).toBeVisible();

  await act(() => router.setParams({ '#': 'after' }));
  expect(screen.getByText('Fragment after')).toBeVisible();
  expect(window.location.search).toBe('?q=router');
  expect(window.location.hash).toBe('#after');

  await act(() => router.setParams({ '#': '' }));
  expect(screen.getByText('Fragment empty')).toBeVisible();
  expect(window.location.search).toBe('?q=router');
  expect(window.location.hash).toBe('');
});

it('omits the fragment from the active href when cleared with undefined', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', null, 'Home'),
    search: function Search() {
      return createElement('Text', null, useUnstableGlobalHref());
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/search?q=router#before'));
  expect(screen.getByText('/search?q=router#before')).toBeVisible();

  await act(() => router.setParams({ '#': undefined }));
  expect(screen.getByText('/search?q=router')).toBeVisible();
  expect(window.location.search).toBe('?q=router');
  expect(window.location.hash).toBe('');
});

it('rewrites a dynamic browser pathname without adding a history entry', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', null, 'Home'),
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return createElement('Text', null, 'User ', id);
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/users/42?tab=overview'));
  expect(screen.getByText('User 42')).toBeVisible();

  await act(() => router.setParams({ id: '7' }));
  expect(screen.getByText('User 7')).toBeVisible();
  expect(window.location.pathname).toBe('/users/7');
  expect(window.location.search).toBe('?tab=overview');

  await act(() => window.history.back());
  await waitFor(() => {
    expect(screen.getByText('Home')).toBeVisible();
    expect(window.location.pathname).toBe('/');
  });

  await act(() => window.history.forward());
  await waitFor(() => {
    expect(screen.getByText('User 7')).toBeVisible();
    expect(window.location.pathname).toBe('/users/7');
    expect(window.location.search).toBe('?tab=overview');
  });
});

it('rewrites a browser catch-all pathname with multiple segments', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', null, 'Home'),
    'docs/[...parts]': function Docs() {
      const { parts } = useLocalSearchParams<{ parts: string[] }>();
      return createElement('Text', null, 'Docs ', parts.join(' / '));
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/docs/start'));
  expect(screen.getByText('Docs start')).toBeVisible();
  expect(window.location.pathname).toBe('/docs/start');

  await act(() => router.setParams({ parts: ['guide', 'intro'] }));
  expect(screen.getByText('Docs guide / intro')).toBeVisible();
  expect(window.location.pathname).toBe('/docs/guide/intro');
});

it('removes a cleared repeated query key from the browser address bar', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', null, 'Home'),
    search: function Search() {
      const { tag, sort } = useLocalSearchParams<{ tag?: string[]; sort: string }>();
      return createElement('Text', null, 'Tags ', tag?.join(', ') ?? 'none', ', sort ', sort);
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/search?tag=old&tag=older&sort=name'));
  expect(screen.getByText('Tags old, older, sort name')).toBeVisible();
  expect(window.location.search).toBe('?tag=old&tag=older&sort=name');

  await act(() => router.setParams({ tag: undefined }));
  expect(screen.getByText('Tags none, sort name')).toBeVisible();
  expect(window.location.search).toBe('?sort=name');
});

it('restores both edited query values in order when reopening the copied URL', async () => {
  const result = await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', null, 'Home'),
    search: function Search() {
      const { tag } = useLocalSearchParams<{ tag: string | string[] }>();
      return createElement('Text', null, 'Tags ', [tag].flat().join(', '));
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/search?tag=old'));
  expect(screen.getByText('Tags old')).toBeVisible();

  await act(() => router.setParams({ tag: ['blue', 2] }));
  expect(screen.getByText('Tags blue, 2')).toBeVisible();
  expect(window.location.search).toBe('?tag=blue&tag=2');
  const copiedUrl = window.location.pathname + window.location.search;
  await result.unmount();

  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => createElement('Text', null, 'Home'),
      search: function Search() {
        const { tag } = useLocalSearchParams<{ tag: string | string[] }>();
        return createElement('Text', null, 'Tags ', [tag].flat().join(', '));
      },
    },
    { initialUrl: copiedUrl }
  );
  jest.useRealTimers();
  expect(screen.getByText('Tags blue, 2')).toBeVisible();
});
