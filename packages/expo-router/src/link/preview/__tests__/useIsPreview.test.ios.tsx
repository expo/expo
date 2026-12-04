import { useState } from 'react';
import { Button, Text } from 'react-native';

import { Link, Stack, useIsPreview, useRouter } from '../../../index';
import { act, fireEvent, renderRouter, screen, within } from '../../../testing-library';
import {
  NativeLinkPreview,
  type NativeLinkPreviewContentProps,
  type NativeLinkPreviewProps,
} from '../native';

jest.mock('../native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ...jest.requireActual<typeof import('../native')>('../native'),
    NativeLinkPreview: jest.fn(({ children }: NativeLinkPreviewProps) => <View>{children}</View>),
    NativeLinkPreviewContent: jest.fn(({ children }: NativeLinkPreviewContentProps) => (
      <View testID="preview-content">{children}</View>
    )),
  };
});

const nativePreview = jest.mocked(NativeLinkPreview);

afterEach(() => {
  nativePreview.mockClear();
  jest.useRealTimers();
});

it('keeps preview status local to the rendered subtree', async () => {
  function PreviewStatus({ label }: { label: string }) {
    const isPreview = useIsPreview();
    const [refreshes, setRefreshes] = useState(0);
    return (
      <>
        <Text>
          {label} preview: {String(isPreview)}
        </Text>
        <Text>
          {label} refreshes: {refreshes}
        </Text>
        <Button title={`Refresh ${label}`} onPress={() => setRefreshes(refreshes + 1)} />
      </>
    );
  }

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <PreviewStatus label="Home" />
        <Link href="/detail">
          <Link.Trigger>Preview detail</Link.Trigger>
          <Link.Preview />
        </Link>
        <Link href="/detail">Open detail</Link>
      </>
    ),
    detail: function Detail() {
      const router = useRouter();
      return (
        <>
          <PreviewStatus label="Detail" />
          <Button title="Close detail" onPress={() => router.back()} />
        </>
      );
    },
  });

  expect(screen.getByText('Home preview: false')).toBeVisible();
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.getByText('Detail preview: true')).toBeVisible();
  expect(screen.getByText('Home preview: false')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Refresh Home' }));
  expect(screen.getByText('Home refreshes: 1')).toBeVisible();
  expect(screen.getByText('Home preview: false')).toBeVisible();
  expect(popup.getByText('Detail preview: true')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());
  expect(screen.queryByText('Detail preview: true', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByText('Detail preview: false')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Close detail' }));
  expect(screen.getByText('Home preview: false')).toBeVisible();
});

it('keeps the host outside preview mode when a route previews itself', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const isPreview = useIsPreview();
      const [refreshes, setRefreshes] = useState(0);
      return (
        <>
          <Button
            title={`Home preview: ${isPreview}, refreshes: ${refreshes}`}
            onPress={() => setRefreshes(refreshes + 1)}
          />
          <Link href="/">
            <Link.Trigger>Preview home</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      );
    },
  });

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.getByRole('button', { name: 'Home preview: true, refreshes: 0' })).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Home preview: false, refreshes: 0' }));
  expect(screen.getByRole('button', { name: 'Home preview: false, refreshes: 1' })).toBeVisible();
  expect(popup.getByRole('button', { name: 'Home preview: true, refreshes: 0' })).toBeVisible();
});
