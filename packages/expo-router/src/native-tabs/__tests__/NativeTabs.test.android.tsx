import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';
import { Tabs } from 'react-native-screens';

import { router } from '../../imperative-api';
import Stack from '../../layouts/StackClient';
import { Link } from '../../link/Link';
import { renderRouter } from '../../testing-library';
import { NativeTabs } from '../index';

jest.mock('react-native-screens', () => jest.requireActual('./mockScreens'));

const host = jest.mocked(Tabs.Host);
const tab = jest.mocked(Tabs.Screen);

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('defaults to returning to the anchor on Android Back', async () => {
  await renderRouter({
    _layout: {
      unstable_settings: { anchor: 'settings' },
      default: () => (
        <NativeTabs>
          <NativeTabs.Trigger name="index" />
          <NativeTabs.Trigger name="settings" />
          <NativeTabs.Trigger name="reports" />
        </NativeTabs>
      ),
    },
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
    reports: () => <Text>Reports</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'reports',
      provenance: 1,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  expect(screen.getByText('Reports')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Settings')).toBeVisible();
  expect(host.mock.lastCall?.[0].navStateRequest?.selectedScreenKey).toBe('settings');
  expect(router.canGoBack()).toBe(false);
});

it('returns through tab history in last-visit order without duplicate visits', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs backBehavior="history">
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="settings" />
        <NativeTabs.Trigger name="reports" />
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
    reports: () => <Text>Reports</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'settings',
      provenance: 1,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  expect(screen.getByText('Settings')).toBeVisible();

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'reports',
      provenance: 2,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  expect(screen.getByText('Reports')).toBeVisible();

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'settings',
      provenance: 3,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  expect(screen.getByText('Settings')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Reports')).toBeVisible();
  expect(host.mock.lastCall?.[0].navStateRequest?.selectedScreenKey).toBe('reports');

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(host.mock.lastCall?.[0].navStateRequest?.selectedScreenKey).toBe('index');
  expect(router.canGoBack()).toBe(false);
});

it('returns to the parent stack with one Back when backBehavior is none', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href="/tabs" push>
        Open tabs
      </Link>
    ),
    'tabs/_layout': () => (
      <NativeTabs backBehavior="none">
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="settings" />
      </NativeTabs>
    ),
    'tabs/index': () => <Text>Home tab</Text>,
    'tabs/settings': () => <Text>Settings tab</Text>,
  });

  await fireEvent.press(screen.getByText('Open tabs'));
  expect(screen.getByText('Home tab')).toBeVisible();

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'settings',
      provenance: 1,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  expect(screen.getByText('Settings tab')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Open tabs')).toBeVisible();
  expect(screen.queryByText('Settings tab')).toBeNull();
});

it('prefers the default and selected Android drawable icons over src', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Icon
            drawable={{ default: 'home_outline', selected: 'home_filled' }}
            src={{ uri: 'file:///fallback.png' }}
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="settings" />
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].android
  ).toMatchObject({
    icon: { type: 'drawableResource', name: 'home_outline' },
    selectedIcon: { type: 'drawableResource', name: 'home_filled' },
  });

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'settings',
      provenance: 1,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  expect(screen.getByText('Settings')).toBeVisible();

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'index',
      provenance: 2,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  expect(screen.getByText('Home')).toBeVisible();
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].android
  ).toMatchObject({
    icon: { type: 'drawableResource', name: 'home_outline' },
    selectedIcon: { type: 'drawableResource', name: 'home_filled' },
  });
});

it.skip('keeps the newer VectorIcon when the previous glyph resolves later', async () => {
  const home = Promise.withResolvers<{ uri: string }>();
  const star = Promise.withResolvers<{ uri: string }>();
  const sources = { home: home.promise, star: star.promise };
  const family = { getImageSource: jest.fn((name: 'home' | 'star') => sources[name]) };
  await renderRouter({
    _layout: function Layout() {
      const [glyph, setGlyph] = useState<'home' | 'star'>('home');
      return (
        <>
          <Button
            title="Show star"
            accessibilityLabel="Show star"
            onPress={() => setGlyph('star')}
          />
          <NativeTabs>
            <NativeTabs.Trigger name="index">
              <NativeTabs.Trigger.Icon
                src={<NativeTabs.Trigger.VectorIcon family={family} name={glyph} />}
              />
            </NativeTabs.Trigger>
          </NativeTabs>
        </>
      );
    },
    index: () => <Text>Home</Text>,
  });

  expect(family.getImageSource).toHaveBeenLastCalledWith('home', 24, 'white');
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].android?.icon
  ).toBeUndefined();

  await fireEvent.press(screen.getByRole('button', { name: 'Show star' }));
  expect(family.getImageSource).toHaveBeenLastCalledWith('star', 24, 'white');

  await act(() => star.resolve({ uri: 'file:///star.png' }));
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].android?.icon
  ).toMatchObject({
    type: 'imageSource',
    imageSource: { uri: 'file:///star.png' },
  });

  await act(() => home.resolve({ uri: 'file:///home.png' }));
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].android?.icon
  ).toMatchObject({
    type: 'imageSource',
    imageSource: { uri: 'file:///star.png' },
  });
});

it('updates Android IME insets without changing the selected tab', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [respectsInsets, setRespectsInsets] = useState<boolean>();
      return (
        <>
          <Button
            title="Enable IME insets"
            accessibilityLabel="Enable IME insets"
            onPress={() => setRespectsInsets(true)}
          />
          <Button
            title="Disable IME insets"
            accessibilityLabel="Disable IME insets"
            onPress={() => setRespectsInsets(false)}
          />
          <NativeTabs tabBarRespectsIMEInsets={respectsInsets}>
            <NativeTabs.Trigger name="index" />
            <NativeTabs.Trigger name="settings" />
          </NativeTabs>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  expect(host.mock.lastCall?.[0].android?.tabBarRespectsIMEInsets).toBe(false);
  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'settings',
      provenance: 1,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  expect(screen.getByText('Settings')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Enable IME insets' }));
  expect(host.mock.lastCall?.[0].android?.tabBarRespectsIMEInsets).toBe(true);
  expect(screen.getByText('Settings')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Disable IME insets' }));
  expect(host.mock.lastCall?.[0].android?.tabBarRespectsIMEInsets).toBe(false);
  expect(screen.getByText('Settings')).toBeVisible();
});
