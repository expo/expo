import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { useLocalSearchParams } from '../../hooks';
import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';
import { Link } from '../Link';
import {
  NativeLinkPreview,
  type NativeLinkPreviewContentProps,
  type NativeLinkPreviewProps,
} from '../preview/native';

jest.mock('react-native', () => {
  const actual = jest.requireActual<typeof import('react-native')>('react-native');
  Object.defineProperty(actual.Platform, 'isPad', { configurable: true, value: true });
  return actual;
});

jest.mock('../preview/native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ...jest.requireActual<typeof import('../preview/native')>('../preview/native'),
    NativeLinkPreview: jest.fn(({ children }: NativeLinkPreviewProps) => <View>{children}</View>),
    NativeLinkPreviewContent: ({ children }: NativeLinkPreviewContentProps) => (
      <View testID="preview-content">{children}</View>
    ),
  };
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('commits a tapped preview only after it finishes closing on iPad', async () => {
  const nativePreview = jest.mocked(NativeLinkPreview);
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="detail" dangerouslySingular={(_, params) => params.mode?.toString()} />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    host: function Host() {
      const [mode, setMode] = useState('read');
      return (
        <>
          <Text>Host</Text>
          <Button title="Change to edit" onPress={() => setMode('edit')} />
          <Link href={{ pathname: '/detail', params: { mode } }}>
            <Link.Trigger>Open detail</Link.Trigger>
            <Link.Preview />
          </Link>
        </>
      );
    },
    detail: function Detail() {
      const { mode } = useLocalSearchParams();
      const [initialMode] = useState(mode);
      return <Text>Mounted as {initialMode}</Text>;
    },
  });

  await act(() => router.push('/host'));
  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  const popup = within(screen.getByTestId('preview-content'));
  expect(popup.getByText('Mounted as read')).toBeVisible();

  await waitFor(() => {
    expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key).toEqual(
      expect.any(String)
    );
  });
  const screenId = nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key;
  await fireEvent.press(screen.getByText('Change to edit'));

  await act(() =>
    nativePreview.mock.lastCall?.[0].onPreviewTapped?.({ nativeEvent: { screenId } })
  );

  expect(screen.getByText('Host')).toBeVisible();
  expect(popup.getByText('Mounted as read')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());

  expect(popup.queryByText('Mounted as read')).toBeNull();
  expect(screen.getByText('Host')).toBeVisible();
  expect(screen.queryByText('Mounted as read')).toBeNull();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());

  expect(screen.getByText('Mounted as read')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Host')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());

  expect(popup.getByText('Mounted as edit')).toBeVisible();

  await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
  await act(() => nativePreview.mock.lastCall?.[0].onPreviewDidClose?.());

  expect(popup.queryByText('Mounted as edit')).toBeNull();
  expect(screen.getByText('Host')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
});
