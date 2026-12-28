import { act, render } from '@testing-library/react-native';
import * as React from 'react';
import { View } from 'react-native';

import { router } from '../../imperative-api';
import JSStack from '../../layouts/JSStack';
import Stack from '../../layouts/Stack';
import Tabs from '../../layouts/Tabs';
import { NativeTabs } from '../../native-tabs';
import { CommonActions, StackRouter, useNavigation, useRoute } from '../../react-navigation/native';
import {
  createStandardRouterNavigator,
  type NavigatorContentProps,
} from '../../standard-navigation';
import { renderRouter, screen } from '../../testing-library';
import { TabList, TabSlot, TabTrigger, Tabs as HeadlessTabs } from '../../ui';
import {
  NavigationAwareActivity,
  useActivityMode,
  type ActivityMode,
} from '../NavigationAwareActivity';

jest.mock('../ActivityContents', () => ({
  ActivityContents: ({ children, mode }: React.ActivityProps) => {
    const React = require('react') as typeof import('react');
    const { View } = require('react-native') as typeof import('react-native');
    return (
      <View testID="activity-contents" accessibilityLabel={mode}>
        <React.Activity mode={mode}>{children}</React.Activity>
      </View>
    );
  },
}));

jest.mock('react-native-screens', () => {
  const { View } = jest.requireActual('react-native') as typeof import('react-native');
  const actualScreens = jest.requireActual(
    'react-native-screens'
  ) as typeof import('react-native-screens');
  return {
    ...actualScreens,
    Tabs: {
      ...actualScreens.Tabs,
      Host: jest.fn(({ children }) => <View>{children}</View>),
      Screen: jest.fn(({ children }) => <View>{children}</View>),
    },
  };
});

function EmptyScreen() {
  return null;
}

function getActivityModes(testID: string) {
  const modes: ActivityMode[] = [];
  let node = screen.getByTestId(testID, { includeHiddenElements: true });

  while (node.parent) {
    node = node.parent;
    if (node.props.testID === 'activity-contents') {
      modes.push(node.props.accessibilityLabel);
    }
  }

  return modes;
}

function expectActivityModes(expected: Record<string, ActivityMode[]>) {
  for (const [testID, modes] of Object.entries(expected)) {
    expect(getActivityModes(testID)).toEqual(modes);
  }
}

const ActivityStack = createStandardRouterNavigator(
  ({ state, descriptors }: NavigatorContentProps<object>) =>
    state.routes.map((route) => (
      <React.Fragment key={route.key}>{descriptors[route.key]?.render()}</React.Fragment>
    )),
  StackRouter,
  { activityDefaultThreshold: 1 }
);

async function renderModes({
  tabs = false,
  threshold,
}: { tabs?: boolean; threshold?: number } = {}) {
  const modes: Record<string, ActivityMode> = {};

  function ModeReporter() {
    const route = useRoute();
    modes[route.name] = useActivityMode(threshold);
    return null;
  }

  await renderRouter({
    _layout: () =>
      tabs ? (
        <Tabs>
          <Tabs.Screen name="index" />
          <Tabs.Screen name="b" />
          <Tabs.Screen name="c" />
          <Tabs.Screen name="d" />
          <Tabs.Screen name="e" />
        </Tabs>
      ) : (
        <Stack />
      ),
    index: ModeReporter,
    b: ModeReporter,
    c: ModeReporter,
    d: ModeReporter,
    e: ModeReporter,
  });

  return modes;
}

test('hides stack screens at the default depth', async () => {
  const modes = await renderModes();

  await act(() => router.push('/b'));
  await act(() => router.push('/c'));
  await act(() => router.push('/d'));
  await act(() => router.push('/e'));

  expect(modes).toEqual({
    index: 'hidden',
    b: 'hidden',
    c: 'hidden',
    d: 'visible',
    e: 'visible',
  });

  await act(() => router.back());

  expect(modes).toEqual({
    index: 'hidden',
    b: 'hidden',
    c: 'visible',
    d: 'visible',
    e: 'visible',
  });
});

test.each([
  {
    threshold: 1,
    navigate: () => {
      router.push('/b');
      router.push('/c');
    },
    expected: { index: 'hidden', b: 'hidden', c: 'visible' },
  },
  {
    threshold: 3,
    navigate: () => {
      router.push('/b');
      router.push('/c');
      router.push('/d');
    },
    expected: { index: 'hidden', b: 'visible', c: 'visible', d: 'visible' },
  },
] as const)('supports stack depth $threshold', async ({ threshold, navigate, expected }) => {
  const modes = await renderModes({ threshold });

  await act(navigate);

  expect(modes).toEqual(expected);
});

test.each([
  {
    threshold: 1,
    expected: {
      index: 'hidden',
      b: 'hidden',
      c: 'hidden',
      d: 'hidden',
      e: 'visible',
    },
  },
  {
    threshold: 2,
    expected: {
      index: 'visible',
      b: 'visible',
      c: 'visible',
      d: 'visible',
      e: 'visible',
    },
  },
] as const)('uses depth $threshold for tabs', async ({ threshold, expected }) => {
  const modes = await renderModes({ tabs: true, threshold });

  await act(() => router.navigate('/b'));
  await act(() => router.navigate('/c'));
  await act(() => router.navigate('/d'));
  await act(() => router.navigate('/e'));

  expect(modes).toEqual(expected);

  if (threshold === 1) {
    await act(() => router.navigate('/b'));
    expect(modes.index).toBe('hidden');
    expect(modes.b).toBe('visible');
  }
});

test('keeps preloaded stack routes visible', async () => {
  const modes: Record<string, ActivityMode> = {};
  let preload = () => {};

  function ModeReporter() {
    const navigation = useNavigation();
    const route = useRoute();
    modes[route.name] = useActivityMode();

    if (route.name === 'index') {
      preload = () => navigation.dispatch(CommonActions.preload('b'));
    }

    return null;
  }

  await renderRouter({ _layout: () => <JSStack />, index: ModeReporter, b: ModeReporter });

  await act(preload);

  expect(modes.b).toBe('visible');
});

test('automatically wraps screens when enabled on a navigator', async () => {
  await renderRouter({
    _layout: () => <JSStack activityEnabled />,
    index: () => <View testID="index" />,
    b: () => <View testID="b" />,
    c: () => <View testID="c" />,
  });

  expectActivityModes({ index: ['visible'] });

  await act(() => router.push('/b'));
  expectActivityModes({ index: ['visible'], b: ['visible'] });

  await act(() => router.push('/c'));
  expectActivityModes({ index: ['hidden'], b: ['visible'], c: ['visible'] });
});

test('uses the navigator activity default threshold', async () => {
  await renderRouter({
    _layout: () => <ActivityStack activityEnabled />,
    index: () => <View testID="index" />,
    b: () => <View testID="b" />,
  });

  expectActivityModes({ index: ['visible'] });

  await act(() => router.push('/b'));
  expectActivityModes({ index: ['hidden'], b: ['visible'] });
});

describe('invalid activity threshold', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  test.each([0, -1, NaN])('disables activity for %s', async (activityEnabled) => {
    await renderRouter({
      _layout: () => <JSStack activityEnabled={activityEnabled} />,
      index: () => <View testID="index" />,
    });

    expectActivityModes({ index: [] });
    expect(warn).toHaveBeenCalledWith(
      `activityEnabled must be a positive number. Received ${activityEnabled}; disabling React Activity.`
    );
  });
});

test('counts screens above only in the current navigator', async () => {
  await renderRouter(
    {
      _layout: () => <JSStack activityEnabled />,
      '(tabs)/_layout': () => (
        <Tabs activityEnabled>
          <Tabs.Screen name="home" />
          <Tabs.Screen name="other" />
        </Tabs>
      ),
      '(tabs)/home/_layout': () => <JSStack activityEnabled />,
      '(tabs)/home/index': () => <View testID="home-index" />,
      '(tabs)/home/details': () => <View testID="home-details" />,
      '(tabs)/other': () => <View testID="other" />,
      modal: () => <View testID="modal" />,
    },
    { initialUrl: '/home' }
  );

  expectActivityModes({ 'home-index': ['visible'] });

  await act(() => router.push('/home/details'));
  expectActivityModes({ 'home-index': ['visible'], 'home-details': ['visible'] });

  await act(() => router.navigate('/other'));
  expectActivityModes({
    'home-index': ['hidden'],
    'home-details': ['hidden'],
    other: ['visible'],
  });

  await act(() => router.push('/modal'));
  expectActivityModes({
    'home-index': ['hidden'],
    'home-details': ['hidden'],
    other: ['hidden'],
    modal: ['visible'],
  });
});

test('uses the nearest navigator or screen activity setting', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs activityEnabled>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="inherited" />
        <Tabs.Screen name="disabled" activityEnabled={false} />
      </Tabs>
    ),
    index: () => <View testID="index" />,
    inherited: () => <View testID="inherited" />,
    disabled: () => <View testID="disabled" />,
  });

  expectActivityModes({ index: ['visible'] });

  await act(() => router.navigate('/inherited'));
  expectActivityModes({ index: ['hidden'], inherited: ['visible'] });

  await act(() => router.navigate('/disabled'));
  expectActivityModes({ index: ['hidden'], inherited: ['hidden'], disabled: [] });
});

test('wraps nested navigator screens when a parent navigator enables activity', async () => {
  await renderRouter(
    {
      _layout: () => <JSStack activityEnabled />,
      '(tabs)/_layout': () => (
        <Tabs>
          <Tabs.Screen name="index" />
        </Tabs>
      ),
      '(tabs)/index': () => <View testID="index" />,
    },
    { initialUrl: '/' }
  );

  expectActivityModes({ index: ['visible'] });
});

test('uses NativeTabs trigger activity settings', async () => {
  await renderRouter({
    _layout: () => (
      <NativeTabs activityEnabled>
        <NativeTabs.Trigger name="index" activityEnabled />
        <NativeTabs.Trigger name="disabled" activityEnabled={false} />
      </NativeTabs>
    ),
    index: () => <View testID="index" />,
    disabled: () => <View testID="disabled" />,
  });

  expectActivityModes({ index: ['visible'] });

  await act(() => router.navigate('/disabled'));
  expectActivityModes({ index: ['hidden'], disabled: [] });
});

test('uses headless tab trigger activity settings', async () => {
  await renderRouter({
    _layout: () => (
      <HeadlessTabs activityEnabled>
        <TabSlot />
        <TabList>
          <TabTrigger name="index" href="/" activityEnabled />
          <TabTrigger name="disabled" href="/disabled" activityEnabled={false} />
        </TabList>
      </HeadlessTabs>
    ),
    index: () => <View testID="index" />,
    disabled: () => <View testID="disabled" />,
  });

  expectActivityModes({ index: ['visible'] });

  await act(() => router.navigate('/disabled'));
  expectActivityModes({ index: ['hidden'], disabled: [] });
});

test('hides screens of a nested stack in a hidden NativeTabs tab', async () => {
  const effect = jest.fn();
  const cleanup = jest.fn();
  const renderedValues: number[] = [];
  let setValue: React.Dispatch<React.SetStateAction<number>> = () => {};

  function StatefulScreen() {
    const [value, updateValue] = React.useState(0);
    setValue = updateValue;
    renderedValues.push(value);

    React.useEffect(() => {
      effect();
      return cleanup;
    }, []);

    return <View testID="more-index" />;
  }

  await renderRouter(
    {
      _layout: () => (
        <NativeTabs activityEnabled>
          <NativeTabs.Trigger name="index" />
          <NativeTabs.Trigger name="more" />
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
      'more/_layout': () => <Stack />,
      'more/index': StatefulScreen,
    },
    { initialUrl: '/more' }
  );

  expectActivityModes({ 'more-index': ['visible'] });

  await act(() => setValue(1));
  await act(() => router.navigate('/'));

  expectActivityModes({ 'more-index': ['hidden'] });
  expect(cleanup).toHaveBeenCalledTimes(1);

  await act(() => router.navigate('/more'));

  expectActivityModes({ 'more-index': ['visible'] });
  expect(effect).toHaveBeenCalledTimes(2);
  expect(renderedValues.at(-1)).toBe(1);
});

test('hides screens of a nested stack in a hidden JavaScript tab', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs activityEnabled>
          <Tabs.Screen name="index" />
          <Tabs.Screen name="more" />
        </Tabs>
      ),
      index: () => <View testID="index" />,
      'more/_layout': () => <Stack />,
      'more/index': () => <View testID="more-index" />,
    },
    { initialUrl: '/more' }
  );

  expectActivityModes({ 'more-index': ['visible'] });

  await act(() => router.navigate('/'));
  expectActivityModes({ 'more-index': ['hidden'] });
});

test('hides every screen of a nested stack route that loses focus with depth 1', async () => {
  await renderRouter(
    {
      _layout: () => <Stack activityEnabled={1} />,
      'nested/_layout': () => <Stack />,
      'nested/index': () => <View testID="nested-index" />,
      'nested/details': () => <View testID="nested-details" />,
      other: () => <View testID="other" />,
    },
    { initialUrl: '/nested' }
  );

  await act(() => router.push('/nested/details'));
  expectActivityModes({ 'nested-index': ['visible'], 'nested-details': ['visible'] });

  await act(() => router.push('/other'));
  expectActivityModes({
    'nested-index': ['hidden'],
    'nested-details': ['hidden'],
    other: ['visible'],
  });
});

test('hides screens of a nested stack route at the default stack depth', async () => {
  await renderRouter(
    {
      _layout: () => <Stack activityEnabled />,
      'nested/_layout': () => <Stack />,
      'nested/index': () => <View testID="nested-index" />,
      b: () => <View testID="b" />,
      c: () => <View testID="c" />,
    },
    { initialUrl: '/nested' }
  );

  await act(() => router.push('/b'));
  expectActivityModes({ 'nested-index': ['visible'] });

  await act(() => router.push('/c'));
  expectActivityModes({ 'nested-index': ['hidden'] });
});

test('does not hide screens of a nested stack with activity disabled', async () => {
  await renderRouter(
    {
      _layout: () => (
        <NativeTabs activityEnabled>
          <NativeTabs.Trigger name="index" />
          <NativeTabs.Trigger name="home" />
          <NativeTabs.Trigger name="player" />
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
      'home/_layout': () => <Stack />,
      'home/index': () => <View testID="home-index" />,
      'player/_layout': () => <Stack activityEnabled={false} />,
      'player/index': () => <View testID="player-index" />,
      'player/details': () => <View testID="player-details" />,
    },
    { initialUrl: '/home' }
  );

  await act(() => router.navigate('/player'));
  await act(() => router.push('/player/details'));
  await act(() => router.navigate('/'));

  expectActivityModes({
    'home-index': ['hidden'],
    'player-index': [],
    'player-details': [],
  });
});

test('does not hide a nested stack screen with activity disabled', async () => {
  await renderRouter(
    {
      _layout: () => (
        <NativeTabs activityEnabled>
          <NativeTabs.Trigger name="index" />
          <NativeTabs.Trigger name="home" />
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
      'home/_layout': () => (
        <Stack>
          <Stack.Screen name="index" />
          <Stack.Screen name="player" activityEnabled={false} />
        </Stack>
      ),
      'home/index': () => <View testID="home-index" />,
      'home/player': () => <View testID="home-player" />,
    },
    { initialUrl: '/home' }
  );

  await act(() => router.push('/home/player'));
  await act(() => router.navigate('/'));

  expectActivityModes({ 'home-index': ['hidden'], 'home-player': [] });
});

test('applies only the deeper navigator rule below a navigator with activity disabled', async () => {
  await renderRouter(
    {
      _layout: () => (
        <NativeTabs activityEnabled>
          <NativeTabs.Trigger name="index" />
          <NativeTabs.Trigger name="home" />
          <NativeTabs.Trigger name="player" />
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
      'home/_layout': () => <Stack />,
      'home/index': () => <View testID="home-index" />,
      'player/_layout': () => <Stack activityEnabled={false} />,
      'player/queue/_layout': () => <JSStack activityEnabled />,
      'player/queue/index': () => <View testID="queue-index" />,
      'player/queue/details': () => <View testID="queue-details" />,
      'player/queue/more': () => <View testID="queue-more" />,
    },
    { initialUrl: '/home' }
  );

  await act(() => router.navigate('/player/queue'));
  await act(() => router.push('/player/queue/details'));
  await act(() => router.push('/player/queue/more'));
  await act(() => router.navigate('/'));

  expectActivityModes({
    'home-index': ['hidden'],
    'queue-index': ['hidden'],
    'queue-details': ['visible'],
    'queue-more': ['visible'],
  });
});

test('wraps route modules but not layout modules', async () => {
  await renderRouter(
    {
      _layout: () => (
        <View testID="root-layout">
          <JSStack activityEnabled />
        </View>
      ),
      'nested/_layout': () => (
        <View testID="nested-layout">
          <JSStack activityEnabled />
        </View>
      ),
      'nested/index': () => <View testID="route" />,
    },
    { initialUrl: '/nested' }
  );

  expectActivityModes({
    'root-layout': [],
    'nested-layout': [],
    route: ['visible'],
  });
});

test('manual activity only counts screens above in the current navigator', async () => {
  await renderRouter(
    {
      _layout: () => <JSStack />,
      '(tabs)/_layout': () => (
        <Tabs>
          <Tabs.Screen name="home" />
          <Tabs.Screen name="other" />
        </Tabs>
      ),
      '(tabs)/home/_layout': () => <JSStack />,
      '(tabs)/home/index': () => (
        <NavigationAwareActivity>
          <View testID="home-index" />
        </NavigationAwareActivity>
      ),
      '(tabs)/home/details': EmptyScreen,
      '(tabs)/other': EmptyScreen,
    },
    { initialUrl: '/home' }
  );

  expectActivityModes({ 'home-index': ['visible'] });

  await act(() => router.push('/home/details'));
  expectActivityModes({ 'home-index': ['visible'] });

  await act(() => router.navigate('/other'));
  expectActivityModes({ 'home-index': ['visible'] });
});

test('cleans up effects while preserving local state', async () => {
  const effect = jest.fn();
  const cleanup = jest.fn();
  const renderedValues: number[] = [];
  let setValue: React.Dispatch<React.SetStateAction<number>> = () => {};

  function StatefulScreen() {
    const [value, updateValue] = React.useState(0);
    setValue = updateValue;
    renderedValues.push(value);

    React.useEffect(() => {
      effect();
      return cleanup;
    }, []);

    return null;
  }

  await renderRouter({
    _layout: () => <JSStack />,
    index: () => (
      <NavigationAwareActivity>
        <StatefulScreen />
      </NavigationAwareActivity>
    ),
    b: EmptyScreen,
    c: EmptyScreen,
  });

  await act(() => setValue(1));
  await act(() => router.push('/b'));
  await act(() => router.push('/c'));

  expect(cleanup).toHaveBeenCalledTimes(1);

  await act(async () => router.back());

  expect(effect).toHaveBeenCalledTimes(2);
  expect(renderedValues.at(-1)).toBe(1);
});

describe('modals', () => {
  test('keep the tab below a modal visible', async () => {
    await renderRouter({
      _layout: () => (
        <Stack activityEnabled>
          <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
        </Stack>
      ),
      '(tabs)/_layout': () => (
        <Tabs activityEnabled>
          <Tabs.Screen name="index" />
          <Tabs.Screen name="other" />
        </Tabs>
      ),
      '(tabs)/index': () => <View testID="index" />,
      '(tabs)/other': () => <View testID="other" />,
      modal: () => <View testID="modal" />,
    });
    await act(() => router.navigate('/other'));
    await act(() => router.push('/modal'));

    expectActivityModes({ index: ['hidden'], other: ['visible'], modal: ['visible'] });
  });

  test('keep the tab below stacked modals visible', async () => {
    await renderRouter({
      _layout: () => (
        <Stack activityEnabled>
          <Stack.Screen name="a" options={{ presentation: 'formSheet' }} />
        </Stack>
      ),
      '(tabs)/_layout': () => (
        <Tabs activityEnabled>
          <Tabs.Screen name="index" />
        </Tabs>
      ),
      '(tabs)/index': () => <View testID="index" />,
      a: () => <View testID="a" />,
      b: () => <View testID="b" />,
    });
    await act(() => router.push('/a'));
    await act(() => router.push('/b'));

    expectActivityModes({ index: ['visible'], a: ['visible'], b: ['visible'] });
  });

  test('do not count toward the stack depth', async () => {
    await renderRouter({
      _layout: () => (
        <Stack activityEnabled>
          <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
        </Stack>
      ),
      index: () => <View testID="index" />,
      b: () => <View testID="b" />,
      c: () => <View testID="c" />,
      modal: () => <View testID="modal" />,
    });
    await act(() => router.push('/b'));
    await act(() => router.push('/modal'));
    expectActivityModes({ index: ['visible'], b: ['visible'], modal: ['visible'] });

    await act(() => router.back());
    await act(() => router.push('/c'));
    await act(() => router.push('/modal'));
    expectActivityModes({ index: ['hidden'], b: ['visible'], c: ['visible'], modal: ['visible'] });
  });

  test('hide the tab below when they cover the full screen', async () => {
    await renderRouter({
      _layout: () => (
        <Stack activityEnabled>
          <Stack.Screen name="modal" options={{ presentation: 'fullScreenModal' }} />
        </Stack>
      ),
      '(tabs)/_layout': () => (
        <Tabs activityEnabled>
          <Tabs.Screen name="index" />
        </Tabs>
      ),
      '(tabs)/index': () => <View testID="index" />,
      modal: () => <View testID="modal" />,
    });
    await act(() => router.push('/modal'));

    expectActivityModes({ index: ['hidden'], modal: ['visible'] });
  });

  test('keep the screen below a JavaScript stack modal visible', async () => {
    await renderRouter({
      _layout: () => (
        <JSStack activityEnabled={1}>
          <JSStack.Screen name="modal" options={{ presentation: 'modal', animation: 'none' }} />
        </JSStack>
      ),
      index: () => <View testID="index" />,
      modal: () => <View testID="modal" />,
    });
    await act(() => router.push('/modal'));

    expectActivityModes({ index: ['visible'], modal: ['visible'] });
  });
});

test('throws outside a screen', async () => {
  await expect(
    async () => await render(<NavigationAwareActivity>content</NavigationAwareActivity>)
  ).rejects.toThrow('NavigationAwareActivity must be rendered inside a screen component.');
});

test('throws when wrapping a layout navigator', async () => {
  await expect(
    async () =>
      await renderRouter({
        _layout: () => (
          <NavigationAwareActivity>
            <Stack />
          </NavigationAwareActivity>
        ),
        index: EmptyScreen,
      })
  ).rejects.toThrow('NavigationAwareActivity must be rendered inside a screen component.');
});
