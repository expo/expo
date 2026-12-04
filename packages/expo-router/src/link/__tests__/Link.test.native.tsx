import { act, fireEvent, screen } from '@testing-library/react-native';
import { useEffect, useState } from 'react';
import { Button, Text } from 'react-native';

import { Link, Stack, router } from '../../index';
import { renderRouter } from '../../testing-library';

afterEach(() => {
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
