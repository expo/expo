import { act, cleanup, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text, View } from 'react-native';

import { router, useCanGoBack, useRouter } from '../../exports';
import Stack from '../../layouts/Stack';
import { HrefPreview } from '../../link/preview/HrefPreview';
import { renderRouter } from '../../testing-library';

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it.skip('keeps Back disabled inside a link preview when its host can go back', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    host: function Host() {
      const canGoBack = useCanGoBack();
      return (
        <View>
          <Text>Host</Text>
          <Button title="Host Back" disabled={!canGoBack} onPress={() => router.back()} />
          <HrefPreview href="/preview" />
        </View>
      );
    },
    preview: function Preview() {
      const canGoBack = useCanGoBack();
      const previewRouter = useRouter();
      const [answer, setAnswer] = useState('Unread');
      return (
        <>
          <Text>Preview router Back: {answer}</Text>
          <Button
            title="Read preview router Back"
            onPress={() => setAnswer(String(previewRouter.canGoBack()))}
          />
          <Button title="Preview Back" disabled={!canGoBack} onPress={() => previewRouter.back()} />
        </>
      );
    },
  });

  await act(() => router.push('/host'));
  expect(screen.getByText('Host')).toBeVisible();
  expect(router.canGoBack()).toBe(true);

  await fireEvent.press(screen.getByRole('button', { name: 'Read preview router Back' }));
  expect(screen.getByText('Preview router Back: false')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Host Back' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Preview Back' })).toBeDisabled();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});
