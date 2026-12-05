import { Text } from 'react-native';

import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { act, renderRouter, screen } from '../../testing-library';
import { TabList, TabSlot, TabTrigger, Tabs } from '../index';

it('does not warn when the layout sets an anchor without a backBehavior', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  try {
    await renderRouter(
      {
        _layout: {
          unstable_settings: { anchor: 'index' },
          default: () => (
            <Tabs>
              <TabList>
                <TabTrigger name="index" href="/" />
                <TabTrigger name="second" href="/second" />
              </TabList>
              <TabSlot />
            </Tabs>
          ),
        },
        index: () => <Text testID="index">Index</Text>,
        second: () => <Text testID="second">Second</Text>,
      },
      { initialUrl: '/second' }
    );

    expect(warn).not.toHaveBeenCalled();
  } finally {
    warn.mockRestore();
  }
});

it('keeps a trigger with an absolute href mounted when a route outside the tabs is pushed', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Stack>
          <Stack.Protected guard={false}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
          <Stack.Protected guard>
            <Stack.Screen name="(tabs)" />
          </Stack.Protected>
        </Stack>
      ),
      '(auth)/index': () => <Text testID="sign-in">Sign in</Text>,
      '(tabs)/_layout': () => (
        <Tabs>
          <TabList>
            <TabTrigger name="home" href="/" />
            <TabTrigger name="settings" href="/settings" />
          </TabList>
          <TabSlot />
        </Tabs>
      ),
      '(tabs)/index': () => <Text testID="home">Home</Text>,
      '(tabs)/settings': () => <Text testID="settings">Settings</Text>,
      'play/[id]': () => <Text testID="player">Player</Text>,
    },
    { initialUrl: '/' }
  );

  expect(screen).toHaveSegments(['(tabs)']);

  await act(() => router.push('/play/1'));

  expect(screen).toHaveSegments(['play', '[id]']);
  expect(screen.getByTestId('player')).toBeVisible();
});
