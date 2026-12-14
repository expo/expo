import { act, cleanup, screen, userEvent } from '@testing-library/react-native';
import { act as reactAct, use, useLayoutEffect, type PropsWithChildren } from 'react';
import { Button, Text } from 'react-native';

import {
  router,
  unstable_useIsNavigating,
  useNavigation,
  usePathname,
  useRouter,
} from '../../exports';
import { Stack } from '../../layouts/Stack';
import { CommonActions } from '../../react-navigation/routers';
import { renderRouter } from '../../testing-library';

afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
});

it('reports pending inside Router, but not outside it, while a suspended navigation keeps Home visible', async () => {
  const details = Promise.withResolvers<string>();

  function OutsideStatus() {
    return <Text testID="outside-pending">{String(unstable_useIsNavigating())}</Text>;
  }

  await renderRouter(
    {
      _layout: {
        default: function Layout() {
          return (
            <>
              <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
              <Stack screenOptions={{ headerShown: false }} />
            </>
          );
        },
        SuspenseFallback: () => <Text>Loading screen</Text>,
      },
      index: () => <Text>Home screen</Text>,
      details: function Details() {
        return <Text>{use(details.promise)}</Text>;
      },
    },
    {
      wrapper: function Wrapper({ children }: PropsWithChildren) {
        return (
          <>
            <OutsideStatus />
            {children}
          </>
        );
      },
    }
  );

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');

  const navigation = reactAct(() => router.push('/details', { inTransition: true }));
  try {
    expect(screen.getByText('Home screen')).toBeVisible();
    expect(screen.getByTestId('pending')).toBeVisible();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.getByTestId('outside-pending')).toBeVisible();
    expect(screen.getByTestId('outside-pending')).toHaveTextContent('false');
    expect(screen.queryByText('Loading screen')).toBeNull();
    expect(screen.queryByText('Details screen')).toBeNull();
  } finally {
    await act(() => details.resolve('Details screen'));
    await navigation;
  }

  expect(screen.getByText('Details screen')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');

  await act(() => router.back());

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
});

it('reports pending on Home when a push is queued without a transition', async () => {
  const commits: { pathname: string; isNavigating: boolean }[] = [];

  await renderRouter({
    _layout: function Layout() {
      const isNavigating = unstable_useIsNavigating();
      const pathname = usePathname();
      useLayoutEffect(() => {
        commits.push({ pathname, isNavigating });
      }, [pathname, isNavigating]);

      return (
        <>
          <Text testID="pending">{String(isNavigating)}</Text>
          <Stack screenOptions={{ headerShown: false }} />
        </>
      );
    },
    index: function Home() {
      const router = useRouter();
      return (
        <Button
          title="Open details"
          accessibilityLabel="Open details"
          onPress={() => router.push('/details', { inTransition: false })}
        />
      );
    },
    details: function Details() {
      const router = useRouter();
      return (
        <>
          <Text>Details screen</Text>
          <Button
            title="Back to Home"
            accessibilityLabel="Back to Home"
            onPress={() => router.back({ inTransition: false })}
          />
        </>
      );
    },
  });

  expect(screen.getByRole('button', { name: 'Open details' })).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');

  await userEvent.press(screen.getByRole('button', { name: 'Open details' }));

  expect(commits).toEqual([
    { pathname: '/', isNavigating: false },
    { pathname: '/', isNavigating: true },
    { pathname: '/details', isNavigating: false },
  ]);
  expect(screen.getByText('Details screen')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');

  await userEvent.press(screen.getByRole('button', { name: 'Back to Home' }));

  expect(screen.getByRole('button', { name: 'Open details' })).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
});

it('stays idle during synchronous dispatch and reports pending for queued Back', async () => {
  const commits: boolean[] = [];

  await renderRouter({
    _layout: function Layout() {
      const isNavigating = unstable_useIsNavigating();
      useLayoutEffect(() => {
        commits.push(isNavigating);
      }, [isNavigating]);

      return (
        <>
          <Text testID="pending">{String(isNavigating)}</Text>
          <Stack screenOptions={{ headerShown: false }} />
        </>
      );
    },
    index: function Home() {
      const navigation = useNavigation();
      return (
        <Button
          title="Open details"
          accessibilityLabel="Open details"
          onPress={() => navigation.dispatchSync(CommonActions.navigate('details'))}
        />
      );
    },
    details: function Details() {
      const router = useRouter();
      return (
        <>
          <Text>Details screen</Text>
          <Button
            title="Back to Home"
            accessibilityLabel="Back to Home"
            onPress={() => router.back({ inTransition: false })}
          />
        </>
      );
    },
  });

  expect(screen.getByRole('button', { name: 'Open details' })).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');

  await userEvent.press(screen.getByRole('button', { name: 'Open details' }));

  expect(screen.getByText('Details screen')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  expect(commits).toEqual([false]);

  await userEvent.press(screen.getByRole('button', { name: 'Back to Home' }));

  expect(screen.getByRole('button', { name: 'Open details' })).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  expect(commits).toEqual([false, true, false]);
});
