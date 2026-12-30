import { act, cleanup, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text, View } from 'react-native';

import { router, useRouter } from '../../exports';
import Stack from '../../layouts/Stack';
import { HrefPreview } from '../../link/preview/HrefPreview';
import { renderRouter } from '../../testing-library';

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('returns false in a preview when its host can go back', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    host: () => (
      <View>
        <Text>Host</Text>
        <HrefPreview href="/preview" />
      </View>
    ),
    preview: function Preview() {
      const { canGoBack } = useRouter();
      const [answer, setAnswer] = useState('Unread');
      return (
        <>
          <Text>Preview Back: {answer}</Text>
          <Button
            title="Read Preview Back"
            accessibilityLabel="Read Preview Back"
            onPress={() => setAnswer(String(canGoBack()))}
          />
        </>
      );
    },
  });

  await act(() => router.push('/host'));
  expect(screen.getByText('Host')).toBeVisible();
  expect(screen.getByText('Preview Back: Unread')).toBeVisible();
  expect(router.canGoBack()).toBe(true);

  await fireEvent.press(screen.getByLabelText('Read Preview Back'));
  expect(screen.getByText('Preview Back: false')).toBeVisible();
  expect(screen.getByText('Host')).toBeVisible();
  expect(warn.mock.calls).toEqual([
    [
      "router.canGoBack should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'.",
    ],
  ]);

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});
