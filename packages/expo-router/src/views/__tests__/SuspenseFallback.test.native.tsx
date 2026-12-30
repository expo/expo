import { act, render, screen } from '@testing-library/react-native';
import { Suspense, use } from 'react';
import { Animated, Text } from 'react-native';

import { Slot, SuspenseFallback, type SuspenseFallbackProps } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('inherits a fallback through a layout without its own export', async () => {
  const item = Promise.withResolvers<string>();

  await renderRouter(
    {
      _layout: {
        default: () => (
          <>
            <Text>Root shell</Text>
            <Slot />
          </>
        ),
        SuspenseFallback: ({ params }: SuspenseFallbackProps) => (
          <Text>Root loading {JSON.stringify(params)}</Text>
        ),
      },
      'shop/_layout': () => (
        <>
          <Text>Shop shell</Text>
          <Stack screenOptions={{ headerShown: false }} />
        </>
      ),
      'shop/item': function Item() {
        return <Text>{use(item.promise)}</Text>;
      },
    },
    { initialUrl: '/shop/item' }
  );

  expect(screen.getByText('Root shell')).toBeVisible();
  expect(screen.getByText('Shop shell')).toBeVisible();
  expect(screen.getByText('Root loading {}')).toBeVisible();
  expect(screen.queryByText('Item', { includeHiddenElements: true })).toBeNull();

  await act(() => item.resolve('Item'));

  expect(screen.getByText('Item')).toBeVisible();
  expect(screen.getByText('Root shell')).toBeVisible();
  expect(screen.getByText('Shop shell')).toBeVisible();
  expect(screen.queryByText('Root loading {}', { includeHiddenElements: true })).toBeNull();
});

it('uses the closest layout fallback when both layouts export one', async () => {
  const item = Promise.withResolvers<string>();

  await renderRouter(
    {
      _layout: {
        default: () => (
          <>
            <Text>Root shell</Text>
            <Slot />
          </>
        ),
        SuspenseFallback: () => <Text>Root loading</Text>,
      },
      'shop/_layout': {
        default: () => (
          <>
            <Text>Shop shell</Text>
            <Slot />
          </>
        ),
        ErrorBoundary: () => <Text>Shop error</Text>,
        SuspenseFallback: () => <Text>Shop loading</Text>,
      },
      'shop/item': function Item() {
        return <Text>{use(item.promise)}</Text>;
      },
    },
    { initialUrl: '/shop/item' }
  );

  expect(screen.getByText('Root shell')).toBeVisible();
  expect(screen.getByText('Shop shell')).toBeVisible();
  expect(screen.getByText('Shop loading')).toBeVisible();
  expect(screen.queryByText('Root loading', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Item', { includeHiddenElements: true })).toBeNull();

  await act(() => item.resolve('Item'));

  expect(screen.getByText('Item')).toBeVisible();
  expect(screen.getByText('Root shell')).toBeVisible();
  expect(screen.getByText('Shop shell')).toBeVisible();
  expect(screen.queryByText('Shop loading', { includeHiddenElements: true })).toBeNull();
});

it('supplies the suspended route context key and URL params', async () => {
  const profile = Promise.withResolvers<string>();

  await renderRouter(
    {
      '(app)/_layout': {
        default: () => <Slot />,
        SuspenseFallback: ({ route, params }: SuspenseFallbackProps) => (
          <>
            <Text>{route}</Text>
            <Text>{JSON.stringify(params, Object.keys(params).sort())}</Text>
          </>
        ),
      },
      '(app)/profile/[id]/[...rest]': function Profile() {
        return <Text>{use(profile.promise)}</Text>;
      },
    },
    { initialUrl: '/profile/123/one/two?tab=activity' }
  );

  expect(screen.getByText('./(app)/profile/[id]/[...rest].js')).toBeVisible();
  expect(screen.getByText('{"id":"123","rest":["one","two"],"tab":"activity"}')).toBeVisible();
  expect(screen.queryByText('Profile', { includeHiddenElements: true })).toBeNull();

  await act(() => profile.resolve('Profile'));

  expect(screen.getByText('Profile')).toBeVisible();
  expect(
    screen.queryByText('./(app)/profile/[id]/[...rest].js', { includeHiddenElements: true })
  ).toBeNull();
});

it('shows the built-in development fallback when no layout exports one', async () => {
  const content = Promise.withResolvers<string>();
  const timing = Animated.timing;
  // Run the fade on the JS clock because Jest cannot advance the native driver.
  jest
    .spyOn(Animated, 'timing')
    .mockImplementation((value, config) => timing(value, { ...config, useNativeDriver: false }));

  await renderRouter({
    _layout: () => <Slot />,
    index: function Index() {
      return <Text>{use(content.promise)}</Text>;
    },
  });

  await act(() => jest.advanceTimersByTime(200));

  expect(screen.getByText('Bundling...')).toBeVisible();
  expect(screen.getByText('app/index.js')).toBeVisible();
  expect(screen.queryByText('Ready', { includeHiddenElements: true })).toBeNull();

  await act(() => content.resolve('Ready'));

  expect(screen.getByText('Ready')).toBeVisible();
  expect(screen.queryByText('Bundling...', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('app/index.js', { includeHiddenElements: true })).toBeNull();
});

it('renders the public fallback inside an explicit Suspense boundary', async () => {
  const widget = Promise.withResolvers<string>();
  const timing = Animated.timing;
  // Run the fade on the JS clock because Jest cannot advance the native driver.
  jest
    .spyOn(Animated, 'timing')
    .mockImplementation((value, config) => timing(value, { ...config, useNativeDriver: false }));

  await renderRouter({
    _layout: {
      default: () => <Slot />,
      SuspenseFallback: () => <Text>Root loading</Text>,
    },
    index: function Dashboard() {
      return (
        <>
          <Text>Dashboard</Text>
          <Suspense fallback={<SuspenseFallback route="./widgets/summary.tsx" params={{}} />}>
            <Widget />
          </Suspense>
        </>
      );
    },
  });

  function Widget() {
    return <Text>{use(widget.promise)}</Text>;
  }

  await act(() => jest.advanceTimersByTime(200));

  expect(screen.getByText('Dashboard')).toBeVisible();
  expect(screen.getByText('Bundling...')).toBeVisible();
  expect(screen.getByText('app/widgets/summary.tsx')).toBeVisible();
  expect(screen.queryByText('Root loading', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Summary', { includeHiddenElements: true })).toBeNull();

  await act(() => widget.resolve('Summary'));

  expect(screen.getByText('Dashboard')).toBeVisible();
  expect(screen.getByText('Summary')).toBeVisible();
  expect(screen.queryByText('Bundling...', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('app/widgets/summary.tsx', { includeHiddenElements: true })).toBeNull();
});

it('renders no loading UI in production', async () => {
  const originalDev = __DEV__;
  try {
    Object.defineProperty(globalThis, '__DEV__', { value: false });
    await render(<SuspenseFallback route="./index.tsx" params={{}} />);

    expect(screen.toJSON()).toBeNull();
  } finally {
    Object.defineProperty(globalThis, '__DEV__', { value: originalDev });
  }
});
