/* eslint-disable no-script-url -- these tests check that `javascript:` URLs are blocked. */
import * as Linking from 'expo-linking';

import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import { act, cleanup, renderRouter } from '../testing-library';

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('does not open a javascript: URL from router.push', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack />,
    index: () => null,
  });
  await act(() => router.push('javascript://%0Aalert(1)'));

  expect(openURL).not.toHaveBeenCalled();
  expect(consoleWarn).toHaveBeenCalledWith(
    'Expo Router blocked a "javascript:" URL because navigation does not allow this URL scheme. Use an http:, https: or app URL.'
  );
});

it('does not open a javascript: URL from router.replace', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack />,
    index: () => null,
  });
  await act(() => router.replace('javascript://%0Aalert(1)'));

  expect(openURL).not.toHaveBeenCalled();
});

it('does not open an href that is not a valid URL from router.push', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack />,
    index: () => null,
  });
  await act(() => router.push('https://exa mple.com:xx/help'));

  expect(openURL).not.toHaveBeenCalled();
  expect(consoleWarn).toHaveBeenCalledWith(
    'Expo Router blocked "https://exa mple.com:xx/help" because it is not a valid URL. Use a valid URL.'
  );
});

it('opens a custom app scheme from router.push', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack />,
    index: () => null,
  });
  await act(() => router.push('myapp://open'));

  expect(openURL).toHaveBeenCalledWith('myapp://open');
  expect(consoleWarn).not.toHaveBeenCalled();
});
