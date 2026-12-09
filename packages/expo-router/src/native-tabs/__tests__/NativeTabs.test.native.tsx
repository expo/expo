import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';
import { Tabs } from 'react-native-screens';

import { useRouter } from '../../hooks';
import { router } from '../../imperative-api';
import Stack from '../../layouts/StackClient';
import { Link } from '../../link/Link';
import { renderRouter } from '../../testing-library';
import { NativeTabTrigger, NativeTabs } from '../index';

jest.mock('react-native-screens', () => jest.requireActual('./mockScreens'));

const host = jest.mocked(Tabs.Host);
const tab = jest.mocked(Tabs.Screen);

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('keeps the deprecated entry point as an alias and warns how to migrate', () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const manifest = jest.requireActual<{ exports: Record<string, unknown> }>(
    '../../../package.json'
  );
  const legacy = jest.requireActual<typeof import('../../unstable-native-tabs')>(
    '../../unstable-native-tabs'
  );

  expect(manifest.exports['./native-tabs']).toMatchObject({
    'expo-source': './src/native-tabs/index.ts',
    default: './build/native-tabs/index.js',
  });
  expect(manifest.exports['./unstable-native-tabs']).toMatchObject({
    'expo-source': './src/unstable-native-tabs.ts',
    default: './build/unstable-native-tabs.js',
  });
  expect(legacy.NativeTabs).toBe(NativeTabs);
  expect(legacy.NativeTabTrigger).toBe(NativeTabTrigger);
  expect(warn).toHaveBeenCalledWith(
    '`expo-router/unstable-native-tabs` is deprecated. Use `expo-router/native-tabs` instead.'
  );
});

it('keeps Trigger order when cold-linking to a tab and then selecting another tab', async () => {
  await renderRouter(
    {
      _layout: () => (
        <NativeTabs>
          <NativeTabs.Trigger name="settings" />
          <NativeTabs.Trigger name="index" />
          <NativeTabs.Trigger name="messages" />
        </NativeTabs>
      ),
      index: () => <Text>Home</Text>,
      settings: () => <Text>Settings</Text>,
      messages: () => <Text>Messages</Text>,
    },
    { initialUrl: '/messages' }
  );

  expect(
    screen
      .getAllByTestId(/^native-tab:/, { includeHiddenElements: true })
      .map((item) => item.props.testID)
  ).toEqual(['native-tab:settings', 'native-tab:index', 'native-tab:messages']);
  expect(host.mock.lastCall?.[0].navStateRequest?.selectedScreenKey).toBe('messages');
  expect(screen.getByText('Messages')).toBeVisible();

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'index',
      provenance: 1,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });

  expect(host.mock.lastCall?.[0].navStateRequest?.selectedScreenKey).toBe('index');
  expect(screen.getByText('Home')).toBeVisible();
  expect(
    screen
      .getAllByTestId(/^native-tab:/, { includeHiddenElements: true })
      .map((item) => item.props.testID)
  ).toEqual(['native-tab:settings', 'native-tab:index', 'native-tab:messages']);
});

it('selects the pressed native tab and acknowledges its provenance', async () => {
  const tabPress = jest.fn();
  await renderRouter({
    _layout: () => (
      <NativeTabs screenListeners={{ tabPress }}>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="settings" />
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(tabPress).not.toHaveBeenCalled();

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'settings',
      provenance: 7,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });

  expect(screen.getByText('Settings')).toBeVisible();
  expect(screen.queryByText('Home')).toBeNull();
  expect(tabPress).toHaveBeenCalledTimes(1);
  expect(tabPress.mock.lastCall?.[0].data.isPrevented).toBe(false);
  expect(host.mock.lastCall?.[0].navStateRequest).toEqual({
    selectedScreenKey: 'settings',
    baseProvenance: 7,
  });

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'index',
      provenance: 8,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(tabPress).toHaveBeenCalledTimes(2);
  expect(host.mock.lastCall?.[0].navStateRequest).toEqual({
    selectedScreenKey: 'index',
    baseProvenance: 8,
  });
});

it('ignores a JavaScript selection echo without suppressing the next native press', async () => {
  const tabPress = jest.fn();
  await renderRouter({
    _layout: () => (
      <NativeTabs screenListeners={{ tabPress }}>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="settings" />
      </NativeTabs>
    ),
    index: function Home() {
      const router = useRouter();
      return (
        <Button
          title="Open settings"
          accessibilityLabel="Open settings"
          onPress={() => router.navigate('/settings')}
        />
      );
    },
    settings: () => <Text>Settings</Text>,
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Open settings' }));
  expect(screen.getByText('Settings')).toBeVisible();

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'index',
      provenance: 1,
      actionOrigin: 'programmatic-js',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });

  expect(screen.getByText('Settings')).toBeVisible();
  expect(tabPress).not.toHaveBeenCalled();

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'index',
      provenance: 2,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });

  expect(screen.getByRole('button', { name: 'Open settings' })).toBeVisible();
  expect(tabPress).toHaveBeenCalledTimes(1);
});

it('ignores a native selection for an unknown screen key', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const tabPress = jest.fn();
  await renderRouter({
    _layout: () => (
      <NativeTabs screenListeners={{ tabPress }}>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="settings" />
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'unknown',
      provenance: 1,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });

  expect(warn).toHaveBeenCalledWith(
    'NativeTabs received a native tab change for an unknown tab (key: "unknown"), so the change was ignored. This is most likely a bug in expo-router. Please report it at https://github.com/expo/expo/issues.'
  );
  expect(screen.getByText('Home')).toBeVisible();
  expect(tabPress).not.toHaveBeenCalled();

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'settings',
      provenance: 2,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });

  expect(screen.getByText('Settings')).toBeVisible();
  expect(tabPress).toHaveBeenCalledTimes(1);
});

it('notifies the disabled tab of a prevented press and lets a Link select it', async () => {
  const homePress = jest.fn();
  const settingsPress = jest.fn();
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" listeners={{ tabPress: homePress }} />
        <NativeTabs.Trigger name="settings" disabled listeners={{ tabPress: settingsPress }} />
      </NativeTabs>
    ),
    index: () => <Link href="/settings">Open settings</Link>,
    settings: () => <Text>Settings</Text>,
  });

  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'settings')?.[0].preventNativeSelection
  ).toBe(true);

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelectionPrevented', {
    nativeEvent: {
      selectedScreenKey: 'index',
      preventedScreenKey: 'settings',
      provenance: 7,
    },
  });

  expect(screen.getByText('Open settings')).toBeVisible();
  expect(screen.queryByText('Settings')).toBeNull();
  expect(settingsPress).toHaveBeenCalledTimes(1);
  expect(settingsPress.mock.lastCall?.[0].data.isPrevented).toBe(true);
  expect(homePress).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText('Open settings'));

  expect(screen.getByText('Settings')).toBeVisible();
  expect(host.mock.lastCall?.[0].navStateRequest).toEqual({
    selectedScreenKey: 'settings',
    baseProvenance: 0,
  });
  expect(settingsPress).toHaveBeenCalledTimes(1);
  expect(homePress).not.toHaveBeenCalled();
});

it('notifies a repeated native press without popping the nested stack in JavaScript', async () => {
  const browsePress = jest.fn();
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="browse" listeners={{ tabPress: browsePress }} />
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    'browse/_layout': () => <Stack />,
    'browse/index': () => (
      <Link href="/browse/detail" push>
        Open detail
      </Link>
    ),
    'browse/detail': function Detail() {
      const [marker, setMarker] = useState('Draft');
      return (
        <>
          <Text>{marker}</Text>
          <Button
            title="Edit detail"
            accessibilityLabel="Edit detail"
            onPress={() => setMarker('Edited detail')}
          />
        </>
      );
    },
  });

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'browse',
      provenance: 1,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  await fireEvent.press(screen.getByText('Open detail'));
  await fireEvent.press(screen.getByRole('button', { name: 'Edit detail' }));

  expect(screen.getByText('Edited detail')).toBeVisible();
  expect(browsePress).toHaveBeenCalledTimes(1);

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'browse',
      provenance: 2,
      actionOrigin: 'user',
      isRepeated: true,
      hasTriggeredSpecialEffect: false,
    },
  });

  expect(browsePress).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Edited detail')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Open detail')).toBeVisible();
  expect(screen.queryByText('Edited detail')).toBeNull();
});

it('hides and shows the bar while retaining the selected tab and its local state', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [hidden, setHidden] = useState(false);
      return (
        <>
          <Button
            title="Toggle tab bar"
            accessibilityLabel="Toggle tab bar"
            onPress={() => setHidden(!hidden)}
          />
          <NativeTabs hidden={hidden}>
            <NativeTabs.Trigger name="index" />
            <NativeTabs.Trigger name="settings" />
          </NativeTabs>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    settings: function Settings() {
      const [marker, setMarker] = useState('Draft settings');
      return (
        <>
          <Text>{marker}</Text>
          <Button
            title="Edit settings"
            accessibilityLabel="Edit settings"
            onPress={() => setMarker('Edited settings')}
          />
        </>
      );
    },
  });

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'settings',
      provenance: 1,
      actionOrigin: 'user',
    },
  });
  await fireEvent.press(screen.getByRole('button', { name: 'Edit settings' }));

  expect(screen.getByText('Edited settings')).toBeVisible();
  expect(host.mock.lastCall?.[0].tabBarHidden).toBe(false);

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle tab bar' }));
  expect(host.mock.lastCall?.[0].tabBarHidden).toBe(true);
  expect(host.mock.lastCall?.[0].navStateRequest?.selectedScreenKey).toBe('settings');
  expect(screen.getByText('Edited settings')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle tab bar' }));
  expect(host.mock.lastCall?.[0].tabBarHidden).toBe(false);
  expect(host.mock.lastCall?.[0].navStateRequest?.selectedScreenKey).toBe('settings');
  expect(screen.getByText('Edited settings')).toBeVisible();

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

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'settings',
      provenance: 3,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  expect(screen.getByText('Edited settings')).toBeVisible();
});

it('redirects a Link to a hidden Trigger to Home and keeps the visible tab selectable', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="settings" />
        <NativeTabs.Trigger name="hidden" hidden />
      </NativeTabs>
    ),
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/hidden">Open hidden route from Home</Link>
      </>
    ),
    settings: () => <Link href="/hidden">Open hidden route</Link>,
    hidden: () => <Text>Hidden route</Text>,
  });

  expect(screen.queryByTestId('native-tab:hidden', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByText('Open hidden route from Home'));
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
  await fireEvent.press(screen.getByText('Open hidden route'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Hidden route', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('native-tab:hidden', { includeHiddenElements: true })).toBeNull();

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'settings',
      provenance: 2,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  expect(screen.getByText('Open hidden route')).toBeVisible();
});

it('remounts the remaining tab when the focused Trigger is hidden and when it returns', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: function Layout() {
      const [hidden, setHidden] = useState(false);
      return (
        <>
          <Button
            title="Toggle Settings tab"
            accessibilityLabel="Toggle Settings tab"
            onPress={() => setHidden(!hidden)}
          />
          <NativeTabs>
            <NativeTabs.Trigger name="index" />
            <NativeTabs.Trigger name="settings" hidden={hidden} />
          </NativeTabs>
        </>
      );
    },
    index: function Home() {
      const [marker, setMarker] = useState('Home draft');
      return (
        <>
          <Text>{marker}</Text>
          <Button
            title="Edit Home"
            accessibilityLabel="Edit Home"
            onPress={() => setMarker('Edited Home')}
          />
        </>
      );
    },
    settings: () => <Text>Settings</Text>,
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Edit Home' }));
  expect(screen.getByText('Edited Home')).toBeVisible();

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

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle Settings tab' }));
  expect(screen.getByText('Home draft')).toBeVisible();
  expect(screen.queryByText('Edited Home', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('native-tab:settings', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Edit Home' }));
  expect(screen.getByText('Edited Home')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle Settings tab' }));
  expect(screen.getByText('Home draft')).toBeVisible();
  expect(screen.queryByText('Edited Home', { includeHiddenElements: true })).toBeNull();

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'settings',
      provenance: 2,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  expect(screen.getByText('Settings')).toBeVisible();
  expect(warn).toHaveBeenCalledWith(
    'NativeTabs remounted and reset all tab state because the visible tabs changed from [index, settings] to [index]. To keep tab state, keep the same visible tabs, or move the condition to a parent layout, for example a `Protected` guard around the tabs layout.'
  );
});

it('updates the containing tab label from a screen-mode Trigger and ignores its name', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label>Home tab</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="settings">
          <NativeTabs.Trigger.Label>Settings tab</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    settings: function Settings() {
      const [label, setLabel] = useState('Profile tab');
      return (
        <>
          <NativeTabs.Trigger name="index">
            <NativeTabs.Trigger.Label>{label}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
          <Button
            title="Rename settings tab"
            accessibilityLabel="Rename settings tab"
            onPress={() => setLabel('Preferences tab')}
          />
        </>
      );
    },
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
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].title).toBe(
    'Home tab'
  );
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'settings')?.[0].title).toBe(
    'Profile tab'
  );

  await fireEvent.press(screen.getByRole('button', { name: 'Rename settings tab' }));
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].title).toBe(
    'Home tab'
  );
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'settings')?.[0].title).toBe(
    'Preferences tab'
  );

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

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'settings',
      provenance: 3,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  expect(screen.getByRole('button', { name: 'Rename settings tab' })).toBeVisible();
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].title).toBe(
    'Home tab'
  );
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'settings')?.[0].title).toBe(
    'Preferences tab'
  );
});

it('uses an empty native title for a hidden label without text', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label hidden />
        </NativeTabs.Trigger>
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(tab.mock.lastCall?.[0].title).toBe('');
});

it('uses the hidden label text for accessibility unless the Trigger supplies a label', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label hidden>Home tab</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="settings" accessibilityLabel="Open preferences">
          <NativeTabs.Trigger.Label hidden>Settings tab</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0]).toMatchObject({
    title: '',
    tabBarItemAccessibilityLabel: 'Home tab',
  });
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'settings')?.[0]).toMatchObject({
    title: '',
    tabBarItemAccessibilityLabel: 'Open preferences',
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
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0]).toMatchObject({
    title: '',
    tabBarItemAccessibilityLabel: 'Home tab',
  });
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'settings')?.[0]).toMatchObject({
    title: '',
    tabBarItemAccessibilityLabel: 'Open preferences',
  });
});

it('distinguishes a text badge, an empty dot badge, and an omitted badge', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="settings">
          <NativeTabs.Trigger.Badge />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="messages">
          <NativeTabs.Trigger.Badge>9+</NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
    messages: () => <Text>Messages</Text>,
  });

  expect(
    tab.mock.calls.findLast(([props]) => props.screenKey === 'index')?.[0].badgeValue
  ).toBeUndefined();
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'settings')?.[0].badgeValue).toBe(
    ' '
  );
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'messages')?.[0].badgeValue).toBe(
    '9+'
  );

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'messages',
      provenance: 1,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });

  expect(screen.getByText('Messages')).toBeVisible();
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'settings')?.[0].badgeValue).toBe(
    ' '
  );
  expect(tab.mock.calls.findLast(([props]) => props.screenKey === 'messages')?.[0].badgeValue).toBe(
    '9+'
  );
});

it.skip('clears and restores the text badge controlled by a layout Trigger', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [hidden, setHidden] = useState(false);
      return (
        <>
          <Button
            title="Toggle badge"
            accessibilityLabel="Toggle badge"
            onPress={() => setHidden(!hidden)}
          />
          <NativeTabs>
            <NativeTabs.Trigger name="index" />
            <NativeTabs.Trigger name="messages">
              <NativeTabs.Trigger.Badge hidden={hidden}>9+</NativeTabs.Trigger.Badge>
            </NativeTabs.Trigger>
          </NativeTabs>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    messages: () => <Text>Messages</Text>,
  });

  const initialBadge = tab.mock.calls.findLast(([props]) => props.screenKey === 'messages')?.[0]
    .badgeValue;

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle badge' }));
  const hiddenBadge = tab.mock.calls.findLast(([props]) => props.screenKey === 'messages')?.[0]
    .badgeValue;

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle badge' }));
  const restoredBadge = tab.mock.calls.findLast(([props]) => props.screenKey === 'messages')?.[0]
    .badgeValue;

  expect(initialBadge).toBe('9+');
  expect(restoredBadge).toBe('9+');
  expect(hiddenBadge).toBe(undefined);
});

it.skip('clears and restores the text badge controlled by a mounted screen Trigger', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="messages" />
      </NativeTabs>
    ),
    index: () => <Text>Home</Text>,
    messages: function Messages() {
      const [hidden, setHidden] = useState(false);
      return (
        <>
          <NativeTabs.Trigger>
            <NativeTabs.Trigger.Badge hidden={hidden}>9+</NativeTabs.Trigger.Badge>
          </NativeTabs.Trigger>
          <Button
            title="Toggle badge"
            accessibilityLabel="Toggle badge"
            onPress={() => setHidden(!hidden)}
          />
        </>
      );
    },
  });

  await fireEvent(screen.getByTestId('native-tabs-host'), 'onTabSelected', {
    nativeEvent: {
      selectedScreenKey: 'messages',
      provenance: 1,
      actionOrigin: 'user',
      isRepeated: false,
      hasTriggeredSpecialEffect: false,
    },
  });
  const initialBadge = tab.mock.calls.findLast(([props]) => props.screenKey === 'messages')?.[0]
    .badgeValue;

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle badge' }));
  const hiddenBadge = tab.mock.calls.findLast(([props]) => props.screenKey === 'messages')?.[0]
    .badgeValue;

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle badge' }));
  const restoredBadge = tab.mock.calls.findLast(([props]) => props.screenKey === 'messages')?.[0]
    .badgeValue;

  expect(initialBadge).toBe('9+');
  expect(restoredBadge).toBe('9+');
  expect(hiddenBadge).toBe(undefined);
});
