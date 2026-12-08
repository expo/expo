import { act, cleanup, fireEvent, renderHook, screen } from '@testing-library/react-native';
import { Suspense, memo, use, useState } from 'react';
import { Button, Text } from 'react-native';

import { router, useCanDismiss, usePathname, useRouter } from '../../exports';
import Stack from '../../layouts/Stack';
import Tabs from '../../layouts/Tabs';
import { renderRouter } from '../../testing-library';

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('can dismiss on the first render of a screen pushed into a stack', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    detail: function Detail() {
      const canDismiss = useCanDismiss();
      const [firstCanDismiss] = useState(canDismiss);
      return (
        <>
          <Text>Detail first dismissible {String(firstCanDismiss)}</Text>
          <Text>Detail dismissible {String(canDismiss)}</Text>
        </>
      );
    },
  });

  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail first dismissible true')).toBeVisible();
  expect(screen.getByText('Detail dismissible true')).toBeVisible();

  await act(() => router.dismiss());
  expect(screen.getByText('Home')).toBeVisible();
});

it('updates the same memoized Close control as stack history changes', async () => {
  const CloseControl = memo(function CloseControl() {
    const canDismiss = useCanDismiss();
    const { dismiss } = useRouter();
    const [marker, setMarker] = useState('Mark layout');
    return (
      <>
        <Text>Layout dismissible {String(canDismiss)}</Text>
        <Button
          title={marker}
          accessibilityLabel={marker}
          onPress={() => setMarker('Marked layout')}
        />
        {canDismiss && (
          <Button title="Close" accessibilityLabel="Close" onPress={() => dismiss()} />
        )}
      </>
    );
  });

  await renderRouter({
    _layout: () => (
      <>
        <CloseControl />
        <Stack screenOptions={{ headerShown: false }} />
      </>
    ),
    index: () => <Text>Home</Text>,
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Layout dismissible false')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Mark layout' }));

  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked layout' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Close' })).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked layout' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
});

it('counts the stack anchor on the first render after a deep link', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'index' },
        default: function Layout() {
          const canDismiss = useCanDismiss();
          const [firstCanDismiss] = useState(canDismiss);
          return (
            <>
              <Text>Stack first dismissible {String(firstCanDismiss)}</Text>
              <Text>Stack dismissible {String(canDismiss)}</Text>
              <Stack screenOptions={{ headerShown: false }} />
            </>
          );
        },
      },
      index: () => <Text>Home</Text>,
      detail: () => <Text>Detail</Text>,
    },
    { initialUrl: '/detail' }
  );

  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.getByText('Stack first dismissible true')).toBeVisible();
  expect(screen.getByText('Stack dismissible true')).toBeVisible();

  await act(() => router.dismiss());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Stack first dismissible true')).toBeVisible();
  expect(screen.getByText('Stack dismissible false')).toBeVisible();
});

it('updates the focused screen when its protected predecessor is removed', async () => {
  const Detail = memo(function Detail() {
    const canDismiss = useCanDismiss();
    const [marker, setMarker] = useState('Mark Detail');
    return (
      <>
        <Button
          title={marker}
          accessibilityLabel={marker}
          onPress={() => setMarker('Marked Detail')}
        />
        <Text>Detail dismissible {String(canDismiss)}</Text>
      </>
    );
  });

  await renderRouter({
    _layout: function Layout() {
      const [guard, setGuard] = useState(true);
      return (
        <>
          <Button
            title="Remove Home"
            accessibilityLabel="Remove Home"
            onPress={() => setGuard(false)}
          />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Protected guard={guard}>
              <Stack.Screen name="index" />
            </Stack.Protected>
            <Stack.Screen name="detail" />
          </Stack>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    detail: () => <Detail />,
  });

  await act(() => router.push('/detail'));
  await fireEvent.press(screen.getByRole('button', { name: 'Mark Detail' }));
  expect(screen.getByText('Detail dismissible true')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Remove Home' }));
  expect(screen.getByRole('button', { name: 'Marked Detail' })).toBeVisible();
  expect(screen.getByText('Detail dismissible false')).toBeVisible();
});

it('shows Close on the same layout control once a suspended push commits', async () => {
  const slow = Promise.withResolvers<string>();
  const renderSlowContent = jest.fn();

  const CloseControl = memo(function CloseControl() {
    const canDismiss = useCanDismiss();
    const [marker, setMarker] = useState('Mark layout');
    return (
      <>
        <Button
          title={marker}
          accessibilityLabel={marker}
          onPress={() => setMarker('Marked layout')}
        />
        {canDismiss && (
          <Button title="Close" accessibilityLabel="Close" onPress={() => router.dismiss()} />
        )}
      </>
    );
  });

  function SlowContent() {
    renderSlowContent();
    return <Text>{use(slow.promise)}</Text>;
  }

  function RouteContent() {
    return usePathname() === '/slow' && <SlowContent />;
  }

  await renderRouter({
    _layout: () => (
      <>
        <CloseControl />
        <Suspense fallback={<Text>Loading slow screen</Text>}>
          <Stack screenOptions={{ headerShown: false }} />
          <RouteContent />
        </Suspense>
      </>
    ),
    index: () => <Text>Home</Text>,
    slow: () => <Text>Slow screen</Text>,
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Mark layout' }));
  try {
    await act(() => router.push('/slow', { inTransition: true }));
    expect(renderSlowContent).toHaveBeenCalled();
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Marked layout' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  } finally {
    await act(() => slow.resolve('Slow content'));
  }

  expect(screen.getByText('Slow screen')).toBeVisible();
  expect(screen.getByText('Slow content')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked layout' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Close' })).toBeVisible();
});

it('does not count a prefetched screen as stack history', async () => {
  await renderRouter({
    _layout: function Layout() {
      const canDismiss = useCanDismiss();
      return (
        <>
          <Text>Layout dismissible {String(canDismiss)}</Text>
          <Stack screenOptions={{ headerShown: false }} />
        </>
      );
    },
    index: () => <Text>Home</Text>,
    detail: () => <Text>Detail</Text>,
  });

  await act(() => router.prefetch('/detail'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Layout dismissible false')).toBeVisible();
});

it.skip('excludes tab Back history from dismissibility on the first render of a deep link', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'a' },
        default: () => (
          <Tabs backBehavior="initialRoute">
            <Tabs.Screen name="a" />
            <Tabs.Screen name="b" />
          </Tabs>
        ),
      },
      a: () => <Text>A Home</Text>,
      b: function B() {
        const canDismiss = useCanDismiss();
        const [firstCanDismiss] = useState(canDismiss);
        return (
          <>
            <Text testID="first-dismissibility">B first dismissible {String(firstCanDismiss)}</Text>
            <Text>B dismissible {String(canDismiss)}</Text>
          </>
        );
      },
    },
    { initialUrl: '/b' }
  );

  expect(screen.getByText('B dismissible false')).toBeVisible();
  expect(screen.getByTestId('first-dismissibility')).toHaveTextContent('B first dismissible false');

  await act(() => router.back());
  expect(screen.getByText('A Home')).toBeVisible();
});

it('throws when rendered outside an Expo Router root', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(renderHook(useCanDismiss)).rejects.toThrow(
    new Error(
      '`useCanDismiss` was called from a component rendered outside the Expo Router root. Render the component inside `ExpoRoot`.'
    )
  );
});
