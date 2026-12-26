import { act, fireEvent, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';
import { Link } from '../Link';
import { NativeLinkPreview, NativeLinkPreviewAction } from '../preview/native';

jest.mock('../preview/native', () => {
  const actual = jest.requireActual<typeof import('../preview/native')>('../preview/native');
  return {
    ...actual,
    NativeLinkPreview: jest.fn(actual.NativeLinkPreview),
    NativeLinkPreviewAction: jest.fn(actual.NativeLinkPreviewAction),
  };
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('opens the destination without registering a native menu on Android', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail" asChild>
          <Link.Trigger>
            <Pressable>
              <Text>Open detail</Text>
            </Pressable>
          </Link.Trigger>
          <Link.Menu>
            <Link.MenuAction>Copy</Link.MenuAction>
          </Link.Menu>
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(NativeLinkPreview).not.toHaveBeenCalled();
  expect(NativeLinkPreviewAction).not.toHaveBeenCalled();

  const trigger = screen.getByRole('link', { name: 'Open detail' });
  expect(trigger).toBeVisible();
  await fireEvent.press(trigger);
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.queryByText('Home')).toBeNull();
});

it('omits custom preview content on Android and opens the destination on press', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    host: () => (
      <>
        <Text>Host</Text>
        <Link href="/detail">
          <Link.Trigger>Open detail</Link.Trigger>
          <Link.Preview>
            <Text>Custom card</Text>
          </Link.Preview>
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  await act(() => router.push('/host'));

  expect(screen.getByText('Host')).toBeVisible();
  expect(screen.queryByText('Custom card', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByText('Open detail'));

  expect(screen.getByText('Detail')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Host')).toBeVisible();
  expect(screen.queryByText('Custom card', { includeHiddenElements: true })).toBeNull();
});

it('opens the destination from an asChild trigger on Android when zoom is requested', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail" asChild>
          <Link.Trigger withAppleZoom>
            <Pressable accessibilityLabel="Open detail">
              <Text>Open detail</Text>
            </Pressable>
          </Link.Trigger>
          <Link.Preview />
          <Link.Menu>
            <Link.MenuAction title="Share" onPress={() => {}} />
          </Link.Menu>
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  const trigger = screen.getByRole('link', { name: 'Open detail' });
  expect(trigger).toBeVisible();
  await fireEvent.press(trigger);
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.queryByText('Home')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Open detail' })).toBeVisible();
});
