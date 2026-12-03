import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import { expectTypeOf } from 'expect-type';
import { memo, useState } from 'react';
import { Button, Text } from 'react-native';

import { router, useIsFocused } from '../exports';
import { Stack } from '../layouts/Stack';
import { renderRouter } from '../testing-library';
import { TabList, TabSlot, TabTrigger, Tabs } from '../ui';

afterEach(() => {
  jest.useRealTimers();
});

it('updates a memoized child when its screen blurs and refocuses', async () => {
  const HomeFocus = memo(function HomeFocus() {
    return <Text>{`Home focused: ${useIsFocused()}`}</Text>;
  });

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const [draft, setDraft] = useState('New draft');

      return (
        <>
          <HomeFocus />
          <Button
            title={draft}
            accessibilityLabel={draft}
            onPress={() => setDraft('Saved draft')}
          />
        </>
      );
    },
    details: function Details() {
      return <Text>{`Details focused: ${useIsFocused()}`}</Text>;
    },
  });

  expect(screen.getByText('Home focused: true')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'New draft' }));
  expect(screen.getByRole('button', { name: 'Saved draft' })).toBeVisible();

  await act(() => router.push('/details'));

  expect(screen.getByText('Details focused: true')).toBeVisible();
  expect(
    screen.getByText('Home focused: false', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Home focused: true')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Saved draft' })).toBeVisible();
});

it('reports focus on the first render of opened and prefetched screens', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    first: function First() {
      const focused = useIsFocused();
      const [initialFocus] = useState(focused);

      return (
        <>
          <Text>{`First initial: ${initialFocus}`}</Text>
          <Text>{`First current: ${focused}`}</Text>
        </>
      );
    },
    second: function Second() {
      const focused = useIsFocused();
      const [initialFocus] = useState(focused);

      return (
        <>
          <Text>{`Second initial: ${initialFocus}`}</Text>
          <Text>{`Second current: ${focused}`}</Text>
        </>
      );
    },
  });

  await act(() => router.push('/first'));

  expect(screen.getByText('First initial: true')).toBeVisible();
  expect(screen.getByText('First current: true')).toBeVisible();

  await act(() => router.prefetch('/second'));

  expect(screen.getByText('First current: true')).toBeVisible();
  expect(
    screen.getByText('Second initial: false', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(
    screen.getByText('Second current: false', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.push('/second'));

  expect(screen.getByText('Second initial: false')).toBeVisible();
  expect(screen.getByText('Second current: true')).toBeVisible();
  expect(
    screen.getByText('First initial: true', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(
    screen.getByText('First current: false', { includeHiddenElements: true })
  ).not.toBeVisible();
});

it('tracks focus separately for two visits to the same URL', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    card: function Card() {
      const [label, setLabel] = useState('New card');
      const focused = useIsFocused();

      return (
        <>
          <Text>{`${label} focused: ${focused}`}</Text>
          <Button
            title="Mark card"
            accessibilityLabel="Mark card"
            onPress={() => setLabel('Marked card')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/card'));
  expect(screen.getByText('New card focused: true')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Mark card' }));
  expect(screen.getByText('Marked card focused: true')).toBeVisible();

  await act(() => router.push('/card'));

  expect(screen.getByText('New card focused: true')).toBeVisible();
  expect(
    screen.getByText('Marked card focused: false', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Marked card focused: true')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
});

it('follows the parent tab focus inside a nested stack', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <TabSlot />
          <TabList>
            <TabTrigger name="catalog" href="/catalog">
              <Text>Open catalog</Text>
            </TabTrigger>
            <TabTrigger name="settings" href="/settings">
              <Text>Open settings</Text>
            </TabTrigger>
          </TabList>
        </Tabs>
      ),
      'catalog/_layout': function CatalogLayout() {
        return (
          <>
            <Text>{`Catalog layout focused: ${useIsFocused()}`}</Text>
            <Stack screenOptions={{ headerShown: false }} />
          </>
        );
      },
      'catalog/index': function CatalogIndex() {
        return <Text>{`Catalog index focused: ${useIsFocused()}`}</Text>;
      },
      'catalog/item': function Item() {
        const [draft, setDraft] = useState('New item draft');
        const focused = useIsFocused();

        return (
          <>
            <Text>{`Item focused: ${focused}`}</Text>
            <Button
              title={draft}
              accessibilityLabel={draft}
              onPress={() => setDraft('Saved item draft')}
            />
          </>
        );
      },
      settings: function Settings() {
        return <Text>{`Settings focused: ${useIsFocused()}`}</Text>;
      },
    },
    { initialUrl: '/catalog' }
  );

  expect(screen.getByText('Catalog layout focused: true')).toBeVisible();
  expect(screen.getByText('Catalog index focused: true')).toBeVisible();

  await act(() => router.push('/catalog/item'));

  expect(screen.getByText('Catalog layout focused: true')).toBeVisible();
  expect(screen.getByText('Item focused: true')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'New item draft' }));
  await fireEvent.press(screen.getByText('Open settings'));

  expect(screen.getByText('Settings focused: true')).toBeVisible();
  expect(
    screen.getByText('Catalog layout focused: false', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(
    screen.getByText('Item focused: false', { includeHiddenElements: true })
  ).not.toBeVisible();

  await fireEvent.press(screen.getByText('Open catalog'));

  expect(screen.getByText('Catalog layout focused: true')).toBeVisible();
  expect(screen.getByText('Item focused: true')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Saved item draft' })).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Catalog index focused: true')).toBeVisible();
});

it('focuses a fallback tab when the active trigger is removed', async () => {
  await renderRouter(
    {
      _layout: function TabLayout() {
        const [showOrange, setShowOrange] = useState(true);

        return (
          <Tabs>
            <TabList>
              <TabTrigger name="apple" href="/apple" />
              {showOrange && (
                <TabTrigger name="orange" href="/orange">
                  <Text>Open orange</Text>
                </TabTrigger>
              )}
            </TabList>
            <TabSlot />
            <Button
              title="Remove orange"
              accessibilityLabel="Remove orange"
              onPress={() => setShowOrange(false)}
            />
            <Button
              title="Restore orange"
              accessibilityLabel="Restore orange"
              onPress={() => setShowOrange(true)}
            />
          </Tabs>
        );
      },
      apple: function Apple() {
        return <Text testID="apple-focus">{`Apple focused: ${useIsFocused()}`}</Text>;
      },
      orange: function Orange() {
        return <Text>{`Orange focused: ${useIsFocused()}`}</Text>;
      },
    },
    { initialUrl: '/orange' }
  );

  expect(screen.getByText('Orange focused: true')).toBeVisible();
  expect(screen.queryByTestId('apple-focus', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Remove orange' }));

  expect(screen.getByText('Apple focused: true')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Restore orange' }));
  await fireEvent.press(screen.getByText('Open orange'));

  expect(screen.getByText('Orange focused: true')).toBeVisible();
  expect(
    screen.getByText('Apple focused: false', { includeHiddenElements: true })
  ).not.toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Remove orange' }));

  expect(screen.getByText('Apple focused: true')).toBeVisible();
});

it('throws without focus context and returns true inside a focused route', async () => {
  await expect(renderHook(useIsFocused)).rejects.toThrow(
    new Error(
      "Couldn't find a focus context. Make sure the component is rendered inside your app's route tree. This is most likely a bug in expo-router. Please report it at https://github.com/expo/expo/issues."
    )
  );

  await renderRouter({
    index: function Home() {
      return <Text>{`Home focused: ${useIsFocused()}`}</Text>;
    },
  });

  expect(screen.getByText('Home focused: true')).toBeVisible();
});

it('returns a boolean', () => {
  expectTypeOf<ReturnType<typeof useIsFocused>>().toEqualTypeOf<boolean>();
});

it('updates focus for a screen hidden by React Activity', async () => {
  await renderRouter({
    _layout: () => <Stack activityEnabled={1} screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const [draft, setDraft] = useState('New draft');
      const focused = useIsFocused();

      return (
        <>
          <Text>{`Home focused: ${focused}`}</Text>
          <Button
            title={draft}
            accessibilityLabel={draft}
            onPress={() => setDraft('Saved draft')}
          />
        </>
      );
    },
    details: () => <Text>Details</Text>,
  });

  expect(screen.getByText('Home focused: true')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'New draft' }));

  await act(() => router.push('/details'));

  expect(screen.getByText('Details')).toBeVisible();
  expect(
    screen.getByText('Home focused: false', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Home focused: true')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Saved draft' })).toBeVisible();
});
