import { act, cleanup, fireEvent, renderHook, screen } from '@testing-library/react-native';
import { Suspense, memo, use, useState, type PropsWithChildren } from 'react';
import { Button, Text } from 'react-native';

import {
  ExpoRoot,
  Navigator,
  RouterActionHandling,
  Slot,
  StackRouter,
  extendRouterActions,
  router,
  useCanGoBack,
  useNavigation,
  usePathname,
  useRootNavigationState,
  useRouter,
} from '../../exports';
import { Drawer } from '../../layouts/Drawer';
import Stack from '../../layouts/Stack';
import Tabs from '../../layouts/Tabs';
import { DrawerActions, StackActions } from '../../react-navigation/native';
import { getMockContext, renderRouter } from '../../testing-library';

jest.mock('react-native-drawer-layout', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const actual = jest.requireActual<typeof import('react-native-drawer-layout')>(
    'react-native-drawer-layout'
  );
  return {
    ...actual,
    Drawer: ({
      children,
      open,
      renderDrawerContent,
    }: React.ComponentProps<typeof actual.Drawer>) => (
      <View>
        {children}
        {open && renderDrawerContent()}
      </View>
    ),
  };
});

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('updates the same memoized layout control as stack history changes', async () => {
  const BackControl = memo(function BackControl() {
    const canGoBack = useCanGoBack();
    const [marker, setMarker] = useState('Unmarked');
    return (
      <>
        <Button
          title="Back"
          accessibilityLabel="Back"
          disabled={!canGoBack}
          onPress={() => router.back()}
        />
        <Button title={marker} accessibilityLabel={marker} onPress={() => setMarker('Marked')} />
      </>
    );
  });

  await renderRouter({
    _layout: () => (
      <>
        <BackControl />
        <Stack screenOptions={{ headerShown: false }} />
      </>
    ),
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  await fireEvent.press(screen.getByRole('button', { name: 'Unmarked' }));

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  expect(router.canGoBack()).toBe(false);
});

it('enables Back after firstRoute tabs initialize from an unanchored deep link', async () => {
  const values: boolean[] = [];

  await renderRouter(
    {
      _layout: function Layout() {
        const canGoBack = useCanGoBack();
        values.push(canGoBack);
        return (
          <>
            <Button
              title="Back"
              accessibilityLabel="Back"
              disabled={!canGoBack}
              onPress={() => router.back()}
            />
            <Tabs backBehavior="firstRoute">
              <Tabs.Screen name="index" />
              <Tabs.Screen name="second" />
            </Tabs>
          </>
        );
      },
      index: () => <Text>Home</Text>,
      second: () => <Text>Second screen</Text>,
    },
    { initialUrl: '/second' }
  );

  expect(values).toEqual([false, true]);
  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  expect(router.canGoBack()).toBe(false);
});

it('keeps Back disabled on a history tab opened directly with no previous visit', async () => {
  const values: boolean[] = [];

  await renderRouter(
    {
      _layout: function Layout() {
        const canGoBack = useCanGoBack();
        values.push(canGoBack);
        return (
          <>
            <Button
              title="Back"
              accessibilityLabel="Back"
              disabled={!canGoBack}
              onPress={() => router.back()}
            />
            <Tabs backBehavior="history">
              <Tabs.Screen name="index" />
              <Tabs.Screen name="second" />
            </Tabs>
          </>
        );
      },
      index: () => <Text>Home</Text>,
      second: () => <Text>Second screen</Text>,
    },
    { initialUrl: '/second' }
  );

  expect(values).toEqual([false]);
  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  expect(router.canGoBack()).toBe(false);
});

it('enables Back to the configured initial tab after a deep link', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'third' },
        default: function Layout() {
          const canGoBack = useCanGoBack();
          return (
            <>
              <Button
                title="Back"
                accessibilityLabel="Back"
                disabled={!canGoBack}
                onPress={() => router.back()}
              />
              <Tabs backBehavior="initialRoute">
                <Tabs.Screen name="index" />
                <Tabs.Screen name="second" />
                <Tabs.Screen name="third" />
              </Tabs>
            </>
          );
        },
      },
      index: () => <Text>Home</Text>,
      second: () => <Text>Second screen</Text>,
      third: () => <Text>Third screen</Text>,
    },
    { initialUrl: '/second' }
  );

  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Third screen')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  expect(router.canGoBack()).toBe(false);
});

it('reads retained stack history only when its tab is focused', async () => {
  await renderRouter({
    _layout: function Layout() {
      const canGoBack = useCanGoBack();
      return (
        <>
          <Button
            title="Back"
            accessibilityLabel="Back"
            disabled={!canGoBack}
            onPress={() => router.back()}
          />
          <Tabs backBehavior="none" screenOptions={{ headerShown: false }}>
            <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
            <Tabs.Screen name="nested" options={{ tabBarButtonTestID: 'nested-tab' }} />
          </Tabs>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    'nested/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'nested/index': () => <Text>Nested home</Text>,
    'nested/details': () => <Text>Nested details</Text>,
  });

  await fireEvent.press(screen.getByTestId('nested-tab'));
  expect(screen.getByText('Nested home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();

  await act(() => router.push('/nested/details'));
  expect(screen.getByText('Nested details')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByTestId('home-tab'));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();

  await fireEvent.press(screen.getByTestId('nested-tab'));
  expect(screen.getByText('Nested details')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Nested home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  expect(router.canGoBack()).toBe(false);
});

it('keeps Back disabled until a prefetched screen is pushed', async () => {
  await renderRouter({
    _layout: function Layout() {
      const canGoBack = useCanGoBack();
      return (
        <>
          <Button
            title="Back"
            accessibilityLabel="Back"
            disabled={!canGoBack}
            onPress={() => router.back()}
          />
          <Stack screenOptions={{ headerShown: false }} />
        </>
      );
    },
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  await act(() => router.prefetch('/details'));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Details', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  expect(router.canGoBack()).toBe(false);
});

it('keeps Back enabled until all repeated fullHistory tab visits are undone', async () => {
  await renderRouter({
    _layout: function Layout() {
      const canGoBack = useCanGoBack();
      return (
        <>
          <Button
            title="Back"
            accessibilityLabel="Back"
            disabled={!canGoBack}
            onPress={() => router.back()}
          />
          <Tabs backBehavior="fullHistory">
            <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'home-tab' }} />
            <Tabs.Screen name="second" options={{ tabBarButtonTestID: 'second-tab' }} />
          </Tabs>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    second: () => <Text>Second screen</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();

  await fireEvent.press(screen.getByTestId('second-tab'));
  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByTestId('home-tab'));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByTestId('second-tab'));
  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  expect(router.canGoBack()).toBe(false);
});

it('enables Back to reopen a drawer that is open by default', async () => {
  await renderRouter({
    _layout: function Layout() {
      const canGoBack = useCanGoBack();
      return (
        <>
          <Button
            title="Back"
            accessibilityLabel="Back"
            disabled={!canGoBack}
            onPress={() => router.back()}
          />
          <Drawer
            backBehavior="none"
            defaultStatus="open"
            drawerContent={() => <Text>Drawer menu</Text>}>
            <Drawer.Screen name="index" />
          </Drawer>
        </>
      );
    },
    index: function Home() {
      const navigation = useNavigation();
      return (
        <>
          <Text>Home</Text>
          <Button
            title="Close menu"
            accessibilityLabel="Close menu"
            onPress={() => navigation.dispatch(DrawerActions.closeDrawer())}
          />
        </>
      );
    },
  });

  expect(screen.getByText('Drawer menu')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Close menu' }));
  expect(screen.queryByText('Drawer menu')).toBeNull();
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Drawer menu')).toBeVisible();
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  expect(router.canGoBack()).toBe(false);
});

it('enables Back inside a single-screen modal stack with parent history', async () => {
  await renderRouter({
    _layout: () => (
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
      </Stack>
    ),
    index: function Home() {
      const canGoBack = useCanGoBack();
      return (
        <>
          <Text>Home</Text>
          <Button
            title="Back"
            accessibilityLabel="Back"
            disabled={!canGoBack}
            onPress={() => router.back()}
          />
        </>
      );
    },
    'modal/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
    'modal/index': function Modal() {
      const canGoBack = useCanGoBack();
      return (
        <>
          <Text>Modal</Text>
          <Button
            title="Close modal"
            accessibilityLabel="Close modal"
            disabled={!canGoBack}
            onPress={() => router.back()}
          />
        </>
      );
    },
  });

  await act(() => router.push('/modal'));
  expect(screen.getByText('Modal')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Close modal' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Close modal' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  expect(router.canGoBack()).toBe(false);
});

it('enables Back only after a suspended push commits', async () => {
  const slow = Promise.withResolvers<string>();
  const renderSlowContent = jest.fn();

  function SlowContent() {
    renderSlowContent();
    return <Text>{use(slow.promise)}</Text>;
  }

  function RouteContent() {
    return usePathname() === '/slow' && <SlowContent />;
  }

  await renderRouter({
    _layout: function Layout() {
      const canGoBack = useCanGoBack();
      return (
        <>
          <Button
            title="Back"
            accessibilityLabel="Back"
            disabled={!canGoBack}
            onPress={() => router.back()}
          />
          <Suspense fallback={<Text>Loading slow screen</Text>}>
            <Stack screenOptions={{ headerShown: false }} />
            <RouteContent />
          </Suspense>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    slow: () => <Text>Slow screen</Text>,
  });

  try {
    await act(() => router.push('/slow', { inTransition: true }));
    expect(renderSlowContent).toHaveBeenCalled();
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  } finally {
    await act(() => slow.resolve('Slow content'));
  }

  expect(screen.getByText('Slow screen')).toBeVisible();
  expect(screen.getByText('Slow content')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  expect(router.canGoBack()).toBe(false);
});

it('updates Back when suspended history rebases under an urgent replace', async () => {
  const slow = Promise.withResolvers<string>();
  const renderSlowContent = jest.fn();

  function SlowContent() {
    renderSlowContent();
    return <Text>{use(slow.promise)}</Text>;
  }

  function RouteContent() {
    const rootState = useRootNavigationState();
    const stack = rootState.routes[rootState.index]?.state;
    // The rebased route still needs the pending content when Home remains in its history.
    return usePathname() !== '/' && stack?.routes[0]?.name === 'index' && <SlowContent />;
  }

  await renderRouter({
    _layout: function Layout() {
      const canGoBack = useCanGoBack();
      return (
        <>
          <Button
            title="Back"
            accessibilityLabel="Back"
            disabled={!canGoBack}
            onPress={() => router.back()}
          />
          <Suspense fallback={<Text>Loading slow screen</Text>}>
            <Stack screenOptions={{ headerShown: false }} />
            <RouteContent />
          </Suspense>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    slow: () => <Text>Slow screen</Text>,
    other: () => <Text>Other screen</Text>,
  });

  try {
    await act(() => router.push('/slow', { inTransition: true }));
    expect(renderSlowContent).toHaveBeenCalled();
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();

    await act(() => router.replace('/other', { inTransition: false }));
    expect(screen.getByText('Other screen')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  } finally {
    await act(() => slow.resolve('Slow content'));
  }

  expect(screen.getByText('Other screen')).toBeVisible();
  expect(screen.getByText('Slow content')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  expect(router.canGoBack()).toBe(false);
});

it('updates Back when tab declarations reorder without changing the focused tab', async () => {
  await renderRouter(
    {
      _layout: function Layout() {
        const canGoBack = useCanGoBack();
        const [names, setNames] = useState(['index', 'second']);
        return (
          <>
            <Button
              title="Back"
              accessibilityLabel="Back"
              disabled={!canGoBack}
              onPress={() => router.back()}
            />
            <Button
              title="Put Second first"
              accessibilityLabel="Put Second first"
              onPress={() => setNames(['second', 'index'])}
            />
            <Button
              title="Put Home first"
              accessibilityLabel="Put Home first"
              onPress={() => setNames(['index', 'second'])}
            />
            <Tabs backBehavior="firstRoute">
              {names.map((name) => (
                <Tabs.Screen key={name} name={name} />
              ))}
            </Tabs>
          </>
        );
      },
      index: () => <Text>Home</Text>,
      second: () => <Text>Second screen</Text>,
    },
    { initialUrl: '/second' }
  );

  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Put Second first' }));
  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Put Home first' }));
  expect(screen.getByText('Second screen')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  expect(router.canGoBack()).toBe(false);
});

it('does not re-render a memoized consumer after an unrelated parameter change', async () => {
  const renderBackControl = jest.fn();
  const BackControl = memo(function BackControl() {
    const canGoBack = useCanGoBack();
    renderBackControl();
    return (
      <Button
        title="Back"
        accessibilityLabel="Back"
        disabled={!canGoBack}
        onPress={() => router.back()}
      />
    );
  });

  await renderRouter({
    _layout: () => (
      <>
        <BackControl />
        <Stack screenOptions={{ headerShown: false }} />
      </>
    ),
    index: () => <Text>Home</Text>,
  });

  renderBackControl.mockClear();
  await act(() => router.setParams({ filter: 'recent' }));
  expect(renderBackControl).toHaveBeenCalledTimes(0);
  expect(router.canGoBack()).toBe(false);
});

it('throws when rendered outside an Expo Router root', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(renderHook(useCanGoBack)).rejects.toThrow(
    new Error(
      '`useCanGoBack` was called from a component rendered outside the Expo Router root. Render the component inside `ExpoRoot`.'
    )
  );
});

it.skip('enables Back when a custom router handles it on its only screen', async () => {
  const ConfirmRouter = extendRouterActions(
    StackRouter,
    (state, action, { baseRouter, routeNames, routeGetIdList }) => {
      switch (action.type) {
        case 'GO_BACK':
          switch (state.routes[state.index]?.name) {
            case 'confirm':
              return baseRouter.getStateForAction(state, StackActions.replace('edit'), {
                routeNames,
                routeGetIdList,
              });
          }
      }

      return RouterActionHandling.Delegate;
    }
  );

  await renderRouter(
    {
      _layout: function Layout() {
        const canGoBack = useCanGoBack();
        return (
          <>
            <Button
              title="Back"
              accessibilityLabel="Back"
              disabled={!canGoBack}
              onPress={() => router.back()}
            />
            <Navigator router={ConfirmRouter}>
              <Slot />
            </Navigator>
          </>
        );
      },
      confirm: () => <Text>Confirm</Text>,
      edit: () => <Text>Edit</Text>,
    },
    { initialUrl: '/confirm' }
  );

  expect(screen.getByText('Confirm')).toBeVisible();
  expect(router.canGoBack()).toBe(true);
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Edit')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  expect(router.canGoBack()).toBe(false);
});

it('reads the history of the root that owns each control when two roots overlap', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const newContext = getMockContext({
    _layout: function NewLayout() {
      const canGoBack = useCanGoBack();
      const { back } = useRouter();
      return (
        <>
          <Button
            title="New Back"
            accessibilityLabel="New Back"
            disabled={!canGoBack}
            onPress={() => back()}
          />
          <Stack screenOptions={{ headerShown: false }} />
        </>
      );
    },
    index: function NewHome() {
      const { push } = useRouter();
      return (
        <>
          <Text>New home</Text>
          <Button
            title="Open new detail"
            accessibilityLabel="Open new detail"
            onPress={() => push('/detail')}
          />
        </>
      );
    },
    detail: () => <Text>New detail</Text>,
  });

  await renderRouter(
    {
      _layout: function Layout() {
        const canGoBack = useCanGoBack();
        const { back } = useRouter();
        return (
          <>
            <Button
              title="Old Back"
              accessibilityLabel="Old Back"
              disabled={!canGoBack}
              onPress={() => back()}
            />
            <Stack screenOptions={{ headerShown: false }} />
          </>
        );
      },
      index: () => <Text>Old home</Text>,
      detail: () => <Text>Old detail</Text>,
    },
    {
      // Both roots must share a Testing Library container to interact with either one.
      wrapper: function OverlappingRoots({ children }: PropsWithChildren) {
        const [showNewRoot, setShowNewRoot] = useState(false);
        return (
          <>
            {children}
            <Button
              title="Mount new root"
              accessibilityLabel="Mount new root"
              onPress={() => setShowNewRoot(true)}
            />
            {showNewRoot && <ExpoRoot context={newContext} location="/" />}
          </>
        );
      },
    }
  );

  await act(() => router.push('/detail'));
  expect(screen.getByText('Old detail')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Old Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Mount new root' }));
  expect(screen.getByText('New home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'New Back' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Old Back' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Old Back' }));
  expect(screen.getByText('Old home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Old Back' })).toBeDisabled();
  expect(screen.getByText('New home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'New Back' })).toBeDisabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Open new detail' }));
  expect(screen.getByText('New detail')).toBeVisible();
  expect(screen.getByRole('button', { name: 'New Back' })).toBeEnabled();
  expect(screen.getByText('Old home')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Old Back' })).toBeDisabled();
});
