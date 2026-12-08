import { act, fireEvent, renderHook, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';
import { Tabs } from 'react-native-screens';

import { renderRouter } from '../../testing-library';
import { NativeTabs } from '../index';

jest.mock('react-native-screens', () => jest.requireActual('./mockScreens'));

const host = jest.mocked(Tabs.Host);
const tab = jest.mocked(Tabs.Screen);

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('disables only pop-to-top when disablePopToTop is set on a Trigger', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" disablePopToTop />
        <NativeTabs.Trigger name="settings" />
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].specialEffects
      ?.repeatedTabSelection
  ).toEqual({
    popToRoot: false,
    scrollToTop: true,
  });
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'settings')?.[0].specialEffects
      ?.repeatedTabSelection?.popToRoot
  ).toBe(true);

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
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].specialEffects
      ?.repeatedTabSelection
  ).toEqual({
    popToRoot: false,
    scrollToTop: true,
  });
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'settings')?.[0].specialEffects
      ?.repeatedTabSelection?.popToRoot
  ).toBe(true);
});

it('disables only scroll-to-top when disableScrollToTop is set on a Trigger', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" disableScrollToTop />
        <NativeTabs.Trigger name="settings" />
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].specialEffects
      ?.repeatedTabSelection
  ).toEqual({
    popToRoot: true,
    scrollToTop: false,
  });
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'settings')?.[0].specialEffects
      ?.repeatedTabSelection?.scrollToTop
  ).toBe(true);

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
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].specialEffects
      ?.repeatedTabSelection
  ).toEqual({
    popToRoot: true,
    scrollToTop: false,
  });
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'settings')?.[0].specialEffects
      ?.repeatedTabSelection?.scrollToTop
  ).toBe(true);
});

it('prefers the default and selected iOS SF Symbols over src', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Icon
            sf={{ default: 'house', selected: 'house.fill' }}
            src={{ uri: 'file:///fallback.png' }}
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="settings" />
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].ios).toMatchObject({
    icon: { type: 'sfSymbol', name: 'house' },
    selectedIcon: { type: 'sfSymbol', name: 'house.fill' },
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
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].ios).toMatchObject({
    icon: { type: 'sfSymbol', name: 'house' },
    selectedIcon: { type: 'sfSymbol', name: 'house.fill' },
  });
});

it('loads a VectorIcon into the iOS item after its image source resolves', async () => {
  const { promise, resolve } = Promise.withResolvers<{ uri: string }>();
  const family = { getImageSource: jest.fn(() => promise) };
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Icon
            src={<NativeTabs.Trigger.VectorIcon family={family} name="home" />}
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="settings" />
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  expect(family.getImageSource).toHaveBeenLastCalledWith('home', 24, 'white');
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].ios?.icon
  ).toBeUndefined();

  await act(() => resolve({ uri: 'file:///home.png' }));
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].ios?.icon
  ).toMatchObject({
    type: 'imageSource',
    imageSource: { uri: 'file:///home.png' },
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
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].ios?.icon
  ).toMatchObject({
    type: 'imageSource',
    imageSource: { uri: 'file:///home.png' },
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
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].ios?.icon
  ).toBeUndefined();

  await fireEvent.press(screen.getByRole('button', { name: 'Show star' }));
  expect(family.getImageSource).toHaveBeenLastCalledWith('star', 24, 'white');

  await act(() => star.resolve({ uri: 'file:///star.png' }));
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].ios?.icon
  ).toMatchObject({
    type: 'imageSource',
    imageSource: { uri: 'file:///star.png' },
  });

  await act(() => home.resolve({ uri: 'file:///home.png' }));
  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].ios?.icon
  ).toMatchObject({
    type: 'imageSource',
    imageSource: { uri: 'file:///star.png' },
  });
});

it('renders both bottom accessory placements and shares updates from parent state', async () => {
  function Player({ status, onPlay }: { status: string; onPlay: () => void }) {
    const placement = NativeTabs.BottomAccessory.usePlacement();
    return (
      <>
        <Text>
          {placement} player: {status}
        </Text>
        <Button title="Play" onPress={onPlay} />
      </>
    );
  }

  await renderRouter({
    _layout: function Layout() {
      const [status, setStatus] = useState('Paused');
      return (
        <NativeTabs>
          <NativeTabs.Trigger name="index" />
          <NativeTabs.BottomAccessory>
            <Player status={status} onPlay={() => setStatus('Playing')} />
          </NativeTabs.BottomAccessory>
        </NativeTabs>
      );
    },
    index: () => <Text>Home</Text>,
  });

  const regular = within(screen.getByTestId('regular-accessory'));
  const inline = within(screen.getByTestId('inline-accessory'));

  expect(regular.getByText('regular player: Paused')).toBeVisible();
  expect(inline.getByText('inline player: Paused')).toBeVisible();

  await fireEvent.press(regular.getByRole('button', { name: 'Play' }));

  expect(regular.getByText('regular player: Playing')).toBeVisible();
  expect(inline.getByText('inline player: Playing')).toBeVisible();
});

it('explains where to call usePlacement when used outside a bottom accessory', async () => {
  await expect(renderHook(NativeTabs.BottomAccessory.usePlacement)).rejects.toThrow(
    new Error('usePlacement can only be used within a <NativeTabs.BottomAccessory> component.')
  );
});

it('updates iOS host props and keeps native selection connected', async () => {
  const onMoreTabSelected = jest.fn();
  await renderRouter({
    _layout: function Layout() {
      const [direction, setDirection] = useState<'ltr' | 'rtl'>('ltr');
      return (
        <>
          <Button title="Switch to RTL" onPress={() => setDirection('rtl')} />
          <NativeTabs
            tintColor="red"
            unstable_nativeProps={{
              direction,
              colorScheme: 'dark',
              ios: { onMoreTabSelected },
              android: { tabBarRespectsIMEInsets: true },
            }}>
            <NativeTabs.Trigger name="index" />
            <NativeTabs.Trigger name="settings" />
          </NativeTabs>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  expect(host.mock.lastCall?.[0].direction).toBe('ltr');
  expect(host.mock.lastCall?.[0].colorScheme).toBe('dark');
  expect(host.mock.lastCall?.[0].ios?.tabBarTintColor).toBe('red');
  expect(host.mock.lastCall?.[0].ios?.onMoreTabSelected).toBe(onMoreTabSelected);
  expect(host.mock.lastCall?.[0].android).toBeUndefined();

  await fireEvent.press(screen.getByRole('button', { name: 'Switch to RTL' }));
  expect(host.mock.lastCall?.[0].direction).toBe('rtl');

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
  expect(host.mock.lastCall?.[0].direction).toBe('rtl');
  expect(host.mock.lastCall?.[0].ios?.onMoreTabSelected).toBe(onMoreTabSelected);
});

it.skip('applies the layout title offset to both tabs in standard and scroll-edge appearances', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs titlePositionAdjustment={{ horizontal: 5, vertical: -2 }}>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="settings" />
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  const home = tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].ios;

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
  const settings = tab.mock.calls.findLast(([props]) => props.screenKey === 'settings')?.[0].ios;

  expect({
    homeStandardStacked:
      home?.standardAppearance?.stacked?.normal?.tabBarItemTitlePositionAdjustment,
    homeStandardInline:
      home?.standardAppearance?.inline?.selected?.tabBarItemTitlePositionAdjustment,
    homeScrollEdge:
      home?.scrollEdgeAppearance?.compactInline?.normal?.tabBarItemTitlePositionAdjustment,
    settingsStandardStacked:
      settings?.standardAppearance?.stacked?.normal?.tabBarItemTitlePositionAdjustment,
    settingsStandardInline:
      settings?.standardAppearance?.inline?.selected?.tabBarItemTitlePositionAdjustment,
    settingsScrollEdge:
      settings?.scrollEdgeAppearance?.compactInline?.normal?.tabBarItemTitlePositionAdjustment,
  }).toEqual({
    homeStandardStacked: { horizontal: 5, vertical: -2 },
    homeStandardInline: { horizontal: 5, vertical: -2 },
    homeScrollEdge: { horizontal: 5, vertical: -2 },
    settingsStandardStacked: { horizontal: 5, vertical: -2 },
    settingsStandardInline: { horizontal: 5, vertical: -2 },
    settingsScrollEdge: { horizontal: 5, vertical: -2 },
  });
});
