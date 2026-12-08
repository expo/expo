import { act, fireEvent, screen } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { Button, Text } from 'react-native';

import { Link, Stack, router } from '../../index';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('prefetch waits for a press before going back for a parent href', async () => {
  let homeMounts = 0;
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [status, setStatus] = useState('Home');
      useEffect(() => {
        homeMounts++;
      }, []);
      return (
        <>
          <Text>{status}</Text>
          <Button
            title="Mark home"
            accessibilityLabel="Mark home"
            onPress={() => setStatus('Marked home')}
          />
        </>
      );
    },
    offer: () => (
      <>
        <Text>Offer</Text>
        <Link prefetch href="..">
          Return
        </Link>
      </>
    ),
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Mark home' }));
  await act(() => router.push('/offer'));
  expect(screen.getByText('Offer')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Return' })).toBeVisible();
  expect(homeMounts).toBe(1);

  await fireEvent.press(screen.getByRole('link', { name: 'Return' }));
  expect(screen.getByText('Marked home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('opens an external href once when the prefetching link is pressed', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link prefetch href="https://example.com">
        Open Example Domain
      </Link>
    ),
  });

  expect(openURL).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole('link', { name: 'Open Example Domain' }));

  expect(openURL.mock.calls).toEqual([['https://example.com']]);
});
