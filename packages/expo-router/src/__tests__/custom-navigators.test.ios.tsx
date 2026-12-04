import { act, fireEvent, screen } from '@testing-library/react-native';
import type { ComponentProps } from 'react';
import { Text } from 'react-native';

import { Navigator } from '../index';
import JSStack from '../layouts/JSStack';
import { Tabs } from '../layouts/Tabs';
import { renderRouter } from '../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

// The cast simulates a stale prop supplied by untyped JavaScript.
it('JS Stack uses the configured anchor instead of a stale JavaScript prop', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="inner" />
      </Tabs>
    ),
    index: () => <Text testID="root-index" />,
    'inner/_layout': {
      unstable_settings: { initialRouteName: 'two' },
      default: () => (
        <JSStack {...({ initialRouteName: 'index' } as ComponentProps<typeof JSStack>)} />
      ),
    },
    'inner/index': () => <Text testID="index" />,
    'inner/two': () => <Text testID="two" />,
  });

  await act(() => fireEvent.press(screen.getByLabelText('inner, tab, 2 of 2')));

  expect(screen.getByTestId('two')).toBeVisible();
});

it('throws for an invalid configured anchor', async () => {
  await expect(
    async () =>
      await renderRouter(
        {
          _layout: () => (
            <Tabs>
              <Tabs.Screen name="index" />
              <Tabs.Screen name="inner" />
            </Tabs>
          ),
          index: () => <Text testID="root-index" />,
          'inner/_layout': {
            unstable_settings: { initialRouteName: 'missing' },
            default: () => <Navigator />,
          },
          'inner/index': () => <Text testID="index" />,
          'inner/two': () => <Text testID="two" />,
        },
        { initialUrl: '/inner' }
      )
  ).rejects.toThrow(
    'The initial route name "missing" was not found in the layout at "./inner/_layout.js". Available routes are: "index", "two". Set `unstable_settings.anchor` to the name of a route in this layout.'
  );
});
