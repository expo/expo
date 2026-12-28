import { act, cleanup, screen } from '@testing-library/react-native';
import { act as reactAct, use } from 'react';
import { Text } from 'react-native';

import { unstable_useIsNavigating, usePathname } from '../../exports';
import Stack from '../../layouts/StackClient';
import { CommonActions } from '../../react-navigation/routers';
import { renderRouter } from '../../testing-library';
import { internalNavigationEvents } from '../internalNavigationEvents';
import { navigationRef } from '../navigationRef';
import { router } from '../router';

afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
});

function createDeferred() {
  let resolve!: (value: string) => void;
  const promise = new Promise<string>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function PendingStackLayout() {
  const isNavigating = unstable_useIsNavigating();
  return (
    <>
      <Text testID="is-navigating">{String(isNavigating)}</Text>
      <Stack />
    </>
  );
}

it('commits two queued navigations in one transition', async () => {
  const committedPaths: string[] = [];

  function Layout() {
    committedPaths.push(usePathname());
    return <Stack />;
  }

  await renderRouter({
    _layout: Layout,
    index: () => <Text>Index</Text>,
    first: () => <Text>First</Text>,
    second: () => <Text>Second</Text>,
  });

  await act(async () => {
    router.push('/first', { inTransition: true });
    router.push('/second', { inTransition: true });
  });

  expect(screen).toHavePathname('/second');
  expect(committedPaths).not.toContain('/first');
});

it('processes each intent once when one is queued during a pending transition', async () => {
  const deferred = createDeferred();
  const dispatchedActions: string[] = [];

  function SlowScreen() {
    const content = use(deferred.promise);
    return <Text testID="slow">{content}</Text>;
  }

  await renderRouter({
    _layout: PendingStackLayout,
    index: () => <Text testID="index">Index</Text>,
    slow: SlowScreen,
    sync: () => <Text testID="sync">Sync</Text>,
  });
  const unsubscribe = internalNavigationEvents.addListener('actionDispatched', (event) =>
    dispatchedActions.push(event.actionType)
  );

  try {
    const navigationAct = reactAct(() => router.push('/slow', { inTransition: true }));
    expect(screen.getByTestId('is-navigating')).toHaveTextContent('true');
    expect(screen.getByTestId('index')).toBeVisible();

    await act(async () => {
      router.push('/sync');
    });

    deferred.resolve('Slow');
    await navigationAct;

    expect(screen.getByTestId('sync')).toBeVisible();
    expect(screen).toHavePathname('/sync');
    expect(dispatchedActions).toHaveLength(2);
  } finally {
    unsubscribe();
  }
});

it('preserves action order when a synchronous dispatch interrupts a transition', async () => {
  const deferred = createDeferred();

  function SlowScreen() {
    const content = use(deferred.promise);
    return <Text testID="slow">{content}</Text>;
  }

  await renderRouter({
    _layout: PendingStackLayout,
    index: () => <Text testID="index">Index</Text>,
    sync: () => <Text testID="sync">Sync</Text>,
    slow: SlowScreen,
  });

  const navigationAct = reactAct(() => router.push('/slow', { inTransition: true }));
  expect(screen.getByTestId('is-navigating')).toHaveTextContent('true');

  await act(() => navigationRef.current?.dispatchSync(CommonActions.navigate('sync')));

  deferred.resolve('Slow');
  await navigationAct;

  expect(screen.getByTestId('sync')).toBeVisible();
  expect(screen).toHavePathname('/sync');
});
