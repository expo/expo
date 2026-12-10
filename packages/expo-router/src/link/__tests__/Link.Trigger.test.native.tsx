import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';
import { Link } from '../Link';
import type { NativeLinkPreviewProps } from '../preview/native';

jest.mock('../preview/native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ...jest.requireActual<typeof import('../preview/native')>('../preview/native'),
    NativeLinkPreview: ({ children }: NativeLinkPreviewProps) => <View>{children}</View>,
  };
});

afterEach(() => {
  jest.useRealTimers();
});

it('opens the destination from a text trigger', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail">
          <Link.Trigger>Open detail</Link.Trigger>
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByText('Open detail')).toBeVisible();
  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.queryByText('Home')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('opens the destination from content inside a trigger element', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail">
          <Link.Trigger>
            <View>
              <Text>Open detail</Text>
            </View>
          </Link.Trigger>
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByText('Open detail')).toBeVisible();
  await fireEvent.press(screen.getByText('Open detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.queryByText('Home')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('renders every child of a trigger and opens the destination from either child', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail">
          <Link.Trigger>
            <Text>Title</Text>
            <Text>Subtitle</Text>
          </Link.Trigger>
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByText('Title')).toBeVisible();
  expect(screen.getByText('Subtitle')).toBeVisible();
  await fireEvent.press(screen.getByText('Subtitle'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.queryByText('Home')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  await fireEvent.press(screen.getByText('Title'));
  expect(screen.getByText('Detail')).toBeVisible();
});

it('forwards the link to the trigger child and lets its handler cancel navigation', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [presses, setPresses] = useState(0);
      return (
        <>
          <Text>Presses: {presses}</Text>
          <Link href="/detail" asChild testID="detail-link">
            <Link.Preview />
            <Link.Trigger>
              <Pressable
                accessibilityLabel="Open detail"
                onPress={(event) => {
                  presses === 0 && event.preventDefault();
                  setPresses((count) => count + 1);
                }}>
                <Text>Open detail</Text>
              </Pressable>
            </Link.Trigger>
          </Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  const trigger = screen.getByRole('link', { name: 'Open detail' });
  expect(trigger).toHaveProp('testID', 'detail-link');
  expect(trigger).toHaveProp('href', '/detail');
  await fireEvent.press(trigger, {
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
  });
  expect(screen.getByText('Presses: 1')).toBeVisible();
  expect(screen.queryByText('Detail', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByRole('link', { name: 'Open detail' }));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.queryByText('Presses: 2')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Presses: 2')).toBeVisible();
});

it('throws when an asChild trigger contains multiple elements', async () => {
  await expect(
    renderRouter({
      index: () => (
        <Link href="/detail" asChild>
          <Link.Trigger>
            <Pressable />
            <Pressable />
          </Link.Trigger>
        </Link>
      ),
      detail: () => <Text>Detail</Text>,
    })
  ).rejects.toThrow(
    new Error(
      'When using Link.Trigger in an asChild Link, you must pass a single child element that will emit onPress event.'
    )
  );
});

it('throws when an asChild trigger contains only text', async () => {
  await expect(
    renderRouter({
      index: () => (
        <Link href="/detail" asChild>
          <Link.Trigger>Open detail</Link.Trigger>
        </Link>
      ),
      detail: () => <Text>Detail</Text>,
    })
  ).rejects.toThrow(
    new Error(
      'When using Link.Trigger in an asChild Link, you must pass a single child element that will emit onPress event.'
    )
  );
});

it('throws when an asChild trigger is empty', async () => {
  await expect(
    renderRouter({
      index: () => (
        <Link href="/detail" asChild>
          <Link.Trigger />
        </Link>
      ),
      detail: () => <Text>Detail</Text>,
    })
  ).rejects.toThrow(
    new Error(
      'When using Link.Trigger in an asChild Link, you must pass a single child element that will emit onPress event.'
    )
  );
});
