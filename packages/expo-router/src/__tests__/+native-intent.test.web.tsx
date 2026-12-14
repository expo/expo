/** @jest-environment jsdom */

import { createElement } from 'react';

import { renderRouter, screen } from '../testing-library';

// Testing Library's visibility matcher needs React Native Web's StyleSheet.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

afterEach(() => {
  jest.useRealTimers();
});

it('opens the original URL on web without calling the native intent exports', async () => {
  const redirectSystemPath = jest.fn(() => '/new');
  const legacy_subscribe = jest.fn();

  await renderRouter(
    {
      index: () => createElement('Text', null, 'Home'),
      old: () => createElement('Text', null, 'Old'),
      new: () => createElement('Text', null, 'New'),
      '+native-intent': { redirectSystemPath, legacy_subscribe },
    },
    { initialUrl: '/old' }
  );
  // React Native Testing Library waits for real timers in its web cleanup hook.
  jest.useRealTimers();

  expect(screen.getByText('Old')).toBeVisible();
  expect(redirectSystemPath).not.toHaveBeenCalled();
  expect(legacy_subscribe).not.toHaveBeenCalled();
});
