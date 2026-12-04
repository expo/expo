/** @jest-environment jsdom */

import { act, cleanup, screen } from '@testing-library/react-native';
import { createElement } from 'react';

import { router, useUnstableGlobalHref } from '../exports';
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
