import { useState } from 'react';
import { Button, Pressable, Text } from 'react-native';

import { Link, Stack, useRouter } from '../../../index';
import { fireEvent, renderRouter, screen } from '../../../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it('keeps the source and target interactive on Android', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <Link href="/detail" asChild>
        <Link.AppleZoom>
          <Pressable>
            <Text>Open detail</Text>
          </Pressable>
        </Link.AppleZoom>
      </Link>
    ),
    detail: function Detail() {
      const router = useRouter();
      const [label, setLabel] = useState('Show photo');
      return (
        <>
          <Text>Detail</Text>
          <Link.AppleZoomTarget>
            <Button
              title={label}
              accessibilityLabel={label}
              onPress={() => setLabel('Photo shown')}
            />
          </Link.AppleZoomTarget>
          <Button title="Back" accessibilityLabel="Back" onPress={() => router.back()} />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Open detail' }));
  expect(screen.getByText('Detail')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Show photo' }));
  expect(screen.getByRole('button', { name: 'Photo shown' })).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByRole('link', { name: 'Open detail' })).toBeVisible();
  await fireEvent.press(screen.getByRole('link', { name: 'Open detail' }));
  expect(screen.getByRole('button', { name: 'Show photo' })).toBeVisible();
});
