import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { router, useRouter } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { HrefPreview } from '../../link/preview/HrefPreview';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it('throws the imperative router error before the first render', () => {
  expect(() => router.reload()).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );
});

it('throws the client error and preserves the current screen and back history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [draft, setDraft] = useState('Empty home draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button title="Save home draft" onPress={() => setDraft('Saved home draft')} />
        </>
      );
    },
    detail: function Detail() {
      const [draft, setDraft] = useState('Empty detail draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button title="Save detail draft" onPress={() => setDraft('Saved detail draft')} />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: /^save home draft$/i }));
  expect(screen.getByText('Saved home draft')).toBeVisible();
  await act(() => router.push('/detail'));
  await fireEvent.press(screen.getByRole('button', { name: /^save detail draft$/i }));
  expect(screen.getByText('Saved detail draft')).toBeVisible();

  let thrown: unknown;
  await act(() => {
    try {
      router.reload();
    } catch (error) {
      thrown = error;
    }
  });

  expect(thrown).toBeInstanceOf(Error);
  expect(thrown).toHaveProperty(
    'message',
    'The reload method is not implemented in the client-side router yet.'
  );
  expect(screen.getByText('Saved detail draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Saved home draft')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('throws the client error when a screen calls useRouter().reload', async () => {
  await renderRouter({
    index: function Home() {
      const screenRouter = useRouter();
      return (
        <Button
          title="Reload"
          onPress={() => {
            screenRouter.reload();
          }}
        />
      );
    },
  });

  await expect(fireEvent.press(screen.getByRole('button', { name: /^reload$/i }))).rejects.toThrow(
    new Error('The reload method is not implemented in the client-side router yet.')
  );
  await act(async () => {});
  expect(screen.getByRole('button', { name: /^reload$/i })).toBeVisible();
});

it('warns without throwing when a previewed screen calls useRouter().reload', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  try {
    await renderRouter({
      index: () => (
        <>
          <Text>Home</Text>
          <HrefPreview href="/preview" />
        </>
      ),
      preview: function Preview() {
        const previewRouter = useRouter();
        return <Button title="Reload in preview" onPress={() => previewRouter.reload()} />;
      },
      detail: () => <Text>Detail</Text>,
    });

    await fireEvent.press(screen.getByRole('button', { name: /^reload in preview$/i }));

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      "router.reload should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'."
    );
    expect(screen.getByText('Home')).toBeVisible();
    await act(() => router.push('/detail'));
    expect(screen.getByText('Detail')).toBeVisible();
  } finally {
    warn.mockRestore();
  }
});
