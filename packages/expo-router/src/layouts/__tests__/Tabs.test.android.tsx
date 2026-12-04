import { Text } from 'react-native';

import { renderRouter, screen } from '../../testing-library';
import { Tabs } from '../Tabs';

afterEach(() => {
  jest.useRealTimers();
});

it('exposes the declared tab buttons by role and accessible name', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home' }} />
        <Tabs.Screen name="second" options={{ tabBarAccessibilityLabel: 'Second' }} />
      </Tabs>
    ),
    index: () => <Text>Home screen</Text>,
    second: () => <Text>Second screen</Text>,
  });

  expect(screen.getByRole('tab', { name: 'Home' })).toBeVisible();
  expect(screen.getByRole('tab', { name: 'Second' })).toBeVisible();
});
