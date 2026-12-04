import { act, fireEvent, screen, userEvent } from '@testing-library/react-native';
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Button, ScrollView, Text } from 'react-native';

import { useNavigation, useRouter, useScrollToTop } from '../../../exports';
import { Stack } from '../../../layouts/Stack';
import { Tabs } from '../../../layouts/Tabs';
import { renderRouter } from '../../../testing-library';
import type { BottomTabNavigationProp } from '../../bottom-tabs';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('scrolls to the top once per re-press of the focused tab', async () => {
  const scrollTo = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home tab' }} />
      </Tabs>
    ),
    index: function Home() {
      const ref = useRef({ scrollTo });
      useScrollToTop(ref);
      return <Text>Home screen</Text>;
    },
  });

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(scrollTo).not.toHaveBeenCalled();

  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenNthCalledWith(1, { y: 0, animated: true });

  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(scrollTo).toHaveBeenCalledTimes(2);
  expect(scrollTo).toHaveBeenNthCalledWith(2, { y: 0, animated: true });
});

it('scrolls a mounted inactive tab only after it has been selected and pressed again', async () => {
  const scrollTo = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" />
        <Tabs.Screen
          name="second"
          activityEnabled={false}
          options={{ lazy: false, tabBarAccessibilityLabel: 'Second tab' }}
        />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    second: function Second() {
      const ref = useRef({ scrollTo });
      useScrollToTop(ref);
      return <Text>Second screen</Text>;
    },
  });

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(screen.getByText('Second screen', { includeHiddenElements: true })).not.toBeVisible();

  await userEvent.press(screen.getByLabelText('Second tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('Second screen')).toBeVisible();
  expect(scrollTo).not.toHaveBeenCalled();

  await userEvent.press(screen.getByLabelText('Second tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
});

it('scrolls the nested stack root only on a re-press while the root is focused', async () => {
  const scrollRoot = jest.fn();
  const scrollDetails = jest.fn();

  await renderRouter(
    {
      _layout: () => (
        <Tabs screenOptions={{ headerShown: false }}>
          <Tabs.Screen name="one" options={{ tabBarAccessibilityLabel: 'One tab' }} />
          <Tabs.Screen name="two" />
        </Tabs>
      ),
      'one/_layout': () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
      'one/feed': function Root() {
        const router = useRouter();
        const ref = useRef({ scrollTo: scrollRoot });
        useScrollToTop(ref);
        return (
          <>
            <Text>One screen</Text>
            <Button
              title="Open details"
              accessibilityLabel="Open details"
              onPress={() => router.push('/one/details')}
            />
          </>
        );
      },
      'one/details': function Details() {
        const ref = useRef({ scrollTo: scrollDetails });
        useScrollToTop(ref);
        return <Text>Details screen</Text>;
      },
      two: () => <Text>Two screen</Text>,
    },
    { initialUrl: '/one/feed' }
  );

  expect(screen.getByText('One screen')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Open details' }));
  expect(screen.getByText('Details screen')).toBeVisible();

  await userEvent.press(screen.getByLabelText('One tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('One screen')).toBeVisible();
  expect(scrollRoot).not.toHaveBeenCalled();
  expect(scrollDetails).not.toHaveBeenCalled();

  await userEvent.press(screen.getByLabelText('One tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('One screen')).toBeVisible();
  expect(scrollRoot).toHaveBeenCalledTimes(1);
  expect(scrollRoot).toHaveBeenCalledWith({ y: 0, animated: true });
  expect(scrollDetails).not.toHaveBeenCalled();
});

it('honors cancellation by a tab press listener registered after the hook', async () => {
  const scrollTo = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home tab' }} />
      </Tabs>
    ),
    index: function Home() {
      const navigation = useNavigation<BottomTabNavigationProp<{ index: undefined }>>();
      const ref = useRef({ scrollTo });
      useScrollToTop(ref);

      useEffect(() => {
        const unsubscribe = navigation.addListener('tabPress', (event) => {
          event.preventDefault();
          unsubscribe();
        });
        return unsubscribe;
      }, [navigation]);

      return <Text>Home screen</Text>;
    },
  });

  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(scrollTo).not.toHaveBeenCalled();

  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
});

it('calls a custom scrollToTop handle without arguments', async () => {
  const scrollToTop = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home tab' }} />
      </Tabs>
    ),
    index: function Home() {
      const ref = useRef({ scrollToTop });
      useScrollToTop(ref);
      return <Text>Home screen</Text>;
    },
  });

  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(scrollToTop).toHaveBeenCalledTimes(1);
  expect(scrollToTop).toHaveBeenCalledWith();
});

it('calls scrollToOffset directly when the list also exposes getNode', async () => {
  const scrollToOffset = jest.fn();
  const scrollTo = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home tab' }} />
      </Tabs>
    ),
    index: function Home() {
      const ref = useRef({ scrollToOffset, getNode: () => ({ scrollTo }) });
      useScrollToTop(ref);
      return <Text>Home screen</Text>;
    },
  });

  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(scrollToOffset).toHaveBeenCalledTimes(1);
  expect(scrollToOffset).toHaveBeenCalledWith({ offset: 0, animated: true });
  expect(scrollTo).not.toHaveBeenCalled();
});

it('calls scrollResponderScrollTo with an animated zero vertical offset', async () => {
  const scrollResponderScrollTo = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home tab' }} />
      </Tabs>
    ),
    index: function Home() {
      const ref = useRef({ scrollResponderScrollTo });
      useScrollToTop(ref);
      return <Text>Home screen</Text>;
    },
  });

  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(scrollResponderScrollTo).toHaveBeenCalledTimes(1);
  expect(scrollResponderScrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
});

it('scrolls the ScrollView returned by getScrollResponder when it becomes available', async () => {
  const scrollView: RefObject<ComponentRef<typeof ScrollView> | null> = { current: null };
  const getScrollResponder = jest.fn().mockReturnValue(null);

  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home tab' }} />
      </Tabs>
    ),
    index: function Home() {
      const ref = useRef({ getScrollResponder });
      useScrollToTop(ref);
      return (
        <ScrollView ref={scrollView}>
          <Text>Home screen</Text>
        </ScrollView>
      );
    },
  });

  const scrollTo = jest.spyOn(scrollView.current!, 'scrollTo').mockImplementation(() => {});

  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(scrollTo).not.toHaveBeenCalled();

  getScrollResponder.mockReturnValue(scrollView.current);

  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
});

it('scrolls the node returned by getNode', async () => {
  const scrollTo = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home tab' }} />
      </Tabs>
    ),
    index: function Home() {
      const ref = useRef({ getNode: () => ({ scrollTo }) });
      useScrollToTop(ref);
      return <Text>Home screen</Text>;
    },
  });

  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
});

it('scrolls after a handle is attached to the existing ref', async () => {
  const scrollTo = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home tab' }} />
      </Tabs>
    ),
    index: function Home() {
      const ref = useRef<{ scrollTo: typeof scrollTo } | null>(null);
      useScrollToTop(ref);
      return (
        <Button
          title="Attach scroll handle"
          accessibilityLabel="Attach scroll handle"
          onPress={() => {
            ref.current = { scrollTo };
          }}
        />
      );
    },
  });

  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByRole('button', { name: 'Attach scroll handle' })).toBeVisible();
  expect(scrollTo).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole('button', { name: 'Attach scroll handle' }));
  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
});

it('uses a direct scroll method before the deprecated getNode wrapper', async () => {
  const scrollTo = jest.fn();
  const getNode = jest.fn(() => ({ scrollTo: jest.fn() }));

  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home tab' }} />
      </Tabs>
    ),
    index: function Home() {
      const ref = useRef({ scrollTo, getNode });
      useScrollToTop(ref);
      return <Text>Home screen</Text>;
    },
  });

  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
  expect(getNode).not.toHaveBeenCalled();
});

it('scrolls the focused screen when either its own tab or an ancestor tab is pressed again', async () => {
  const scrollTo = jest.fn();

  await renderRouter(
    {
      _layout: () => (
        <Tabs screenOptions={{ headerShown: false }}>
          <Tabs.Screen name="one" options={{ tabBarAccessibilityLabel: 'Outer tab' }} />
        </Tabs>
      ),
      'one/_layout': () => (
        <Tabs screenOptions={{ headerShown: false }}>
          <Tabs.Screen name="index" />
          <Tabs.Screen name="feed" options={{ tabBarAccessibilityLabel: 'Inner tab' }} />
        </Tabs>
      ),
      'one/index': () => <Text>Sibling screen</Text>,
      'one/feed': function Inner() {
        const ref = useRef({ scrollTo });
        useScrollToTop(ref);
        return <Text>Inner screen</Text>;
      },
    },
    { initialUrl: '/one' }
  );

  expect(screen.getByText('Sibling screen')).toBeVisible();

  await userEvent.press(screen.getByLabelText('Inner tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('Inner screen')).toBeVisible();
  expect(scrollTo).not.toHaveBeenCalled();

  await userEvent.press(screen.getByLabelText('Inner tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('Inner screen')).toBeVisible();
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenNthCalledWith(1, { y: 0, animated: true });

  await userEvent.press(screen.getByLabelText('Outer tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByText('Inner screen')).toBeVisible();
  expect(scrollTo).toHaveBeenCalledTimes(2);
  expect(scrollTo).toHaveBeenNthCalledWith(2, { y: 0, animated: true });
});

it('scrolls only the new ref after the hook switches between two live refs', async () => {
  const scrollFirst = jest.fn();
  const scrollSecond = jest.fn();
  const firstRef = { current: { scrollTo: scrollFirst } };
  const secondRef = { current: { scrollTo: scrollSecond } };

  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home tab' }} />
      </Tabs>
    ),
    index: function Home() {
      const [ref, setRef] = useState(firstRef);
      useScrollToTop(ref);
      return (
        <Button
          title="Switch scroll target"
          accessibilityLabel="Switch scroll target"
          onPress={() => setRef(secondRef)}
        />
      );
    },
  });

  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(scrollFirst).toHaveBeenCalledTimes(1);
  expect(scrollFirst).toHaveBeenCalledWith({ y: 0, animated: true });
  expect(scrollSecond).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole('button', { name: 'Switch scroll target' }));
  await userEvent.press(screen.getByLabelText('Home tab'));
  await act(() => jest.runOnlyPendingTimers());

  expect(screen.getByRole('button', { name: 'Switch scroll target' })).toBeVisible();
  expect(scrollFirst).toHaveBeenCalledTimes(1);
  expect(scrollSecond).toHaveBeenCalledTimes(1);
  expect(scrollSecond).toHaveBeenCalledWith({ y: 0, animated: true });
});
