import { useState } from 'react';
import { Button, Text } from 'react-native';

import { Link, Stack, usePreventZoomTransitionDismissal, useRouter } from '../../../index';
import { fireEvent, renderRouter, screen } from '../../../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('keeps a modal destination interactive on Android without warning', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="detail" options={{ presentation: 'modal' }} />
      </Stack>
    ),
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail">Open detail</Link>
      </>
    ),
    detail: function Detail() {
      const [label, setLabel] = useState('Mark detail');
      const router = useRouter();
      usePreventZoomTransitionDismissal({ unstable_dismissalBoundsRect: { minY: 120 } });
      return (
        <>
          <Button
            title={label}
            accessibilityLabel={label}
            onPress={() => setLabel('Marked detail')}
          />
          <Button
            title="Close detail"
            accessibilityLabel="Close detail"
            onPress={() => router.back()}
          />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByText('Open detail'));
  await fireEvent.press(screen.getByRole('button', { name: 'Mark detail' }));
  expect(screen.getByRole('button', { name: 'Marked detail' })).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Close detail' }));
  expect(screen.getByText('Home')).toBeVisible();

  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByRole('button', { name: 'Mark detail' })).toBeVisible();
  expect(warn).not.toHaveBeenCalled();
});
