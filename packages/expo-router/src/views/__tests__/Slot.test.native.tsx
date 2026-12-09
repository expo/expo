import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { expectTypeOf } from 'expect-type';
import { useEffect, useState, type ComponentProps } from 'react';
import { Button, Text, View } from 'react-native';

import {
  Navigator,
  Slot,
  TabRouter,
  router,
  useNavigationContainerRef,
  type ErrorBoundaryProps,
} from '../../exports';
import Tabs from '../../layouts/Tabs';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('renders the selected child inside the layout outlet', async () => {
  await renderRouter({
    _layout: () => (
      <View>
        <Text>App header</Text>
        <View testID="outlet">
          <Slot />
        </View>
        <Text>App footer</Text>
      </View>
    ),
    index: () => <Text>Home</Text>,
    profile: () => <Text>Profile</Text>,
  });

  expect(screen.getByText('App header')).toBeVisible();
  expect(within(screen.getByTestId('outlet')).getByText('Home')).toBeVisible();
  expect(screen.getByText('App footer')).toBeVisible();

  await act(() => router.push('/profile'));

  expect(screen.getByText('App header')).toBeVisible();
  expect(within(screen.getByTestId('outlet')).getByText('Profile')).toBeVisible();
  expect(screen.queryByText('Home', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('App footer')).toBeVisible();

  await act(() => router.back());

  expect(within(screen.getByTestId('outlet')).getByText('Home')).toBeVisible();
  expect(screen.queryByText('Profile', { includeHiddenElements: true })).toBeNull();
});

it('renders without a navigator header or Back button', async () => {
  await renderRouter({
    _layout: () => (
      <>
        <Text>App header</Text>
        <Slot screenOptions={{ headerShown: true, title: 'Generated title' }} />
      </>
    ),
    index: () => <Text>Home</Text>,
    profile: () => <Text>Profile</Text>,
  });

  expect(screen.getByText('App header')).toBeVisible();
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Generated title', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/profile'));

  expect(screen.getByText('App header')).toBeVisible();
  expect(screen.getByText('Profile')).toBeVisible();
  expect(screen.queryByText('Generated title', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByRole('button', { name: /back/i, includeHiddenElements: true })).toBeNull();
});

it('selects the matching descendant in a child layout under a custom navigator', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Navigator>
          <Text>App header</Text>
          <View testID="root-outlet">
            <Slot />
          </View>
        </Navigator>
      ),
      index: () => <Text>Home</Text>,
      'account/_layout': () => (
        <>
          <Text>Account header</Text>
          <View testID="account-outlet">
            <Slot />
          </View>
        </>
      ),
      'account/index': () => <Text>Account overview</Text>,
      'account/settings': () => <Text>Account settings</Text>,
    },
    { initialUrl: '/account/settings' }
  );

  expect(screen.getByText('App header')).toBeVisible();
  const rootOutlet = within(screen.getByTestId('root-outlet'));
  expect(rootOutlet.getByText('Account header')).toBeVisible();
  expect(
    within(rootOutlet.getByTestId('account-outlet')).getByText('Account settings')
  ).toBeVisible();
  expect(screen.queryByText('Home')).toBeNull();
  expect(screen.queryByText('Account overview')).toBeNull();

  await act(() => router.navigate('/account'));

  expect(screen.getByText('App header')).toBeVisible();
  expect(rootOutlet.getByText('Account header')).toBeVisible();
  expect(
    within(rootOutlet.getByTestId('account-outlet')).getByText('Account overview')
  ).toBeVisible();
  expect(screen.queryByText('Account settings')).toBeNull();

  await act(() => router.replace('/'));

  expect(rootOutlet.getByText('Home')).toBeVisible();
  expect(screen.queryByTestId('account-outlet', { includeHiddenElements: true })).toBeNull();
});

it('preserves layout state when selecting sibling routes', async () => {
  await renderRouter(
    {
      _layout: () => <Slot />,
      index: () => <Text>Home</Text>,
      'social/_layout': function SocialLayout() {
        const [status, setStatus] = useState('Layout unmarked');
        return (
          <>
            <Button
              testID="mark-layout"
              title="Mark layout"
              onPress={() => setStatus('Layout marked')}
            />
            <Text>{status}</Text>
            <Slot />
          </>
        );
      },
      'social/index': () => <Text>Social index</Text>,
      'social/feed': () => <Text>Feed</Text>,
      'social/profile': () => <Text>Social profile</Text>,
    },
    { initialUrl: '/social' }
  );

  expect(screen.getByText('Social index')).toBeVisible();
  expect(screen.getByText('Layout unmarked')).toBeVisible();
  await act(() => fireEvent.press(screen.getByTestId('mark-layout')));
  expect(screen.getByText('Layout marked')).toBeVisible();

  await act(() => router.navigate('/social/feed'));

  expect(screen.getByText('Feed')).toBeVisible();
  expect(screen.getByText('Layout marked')).toBeVisible();

  await act(() => router.navigate('/social/profile'));

  expect(screen.getByText('Social profile')).toBeVisible();
  expect(screen.getByText('Layout marked')).toBeVisible();
});

it('preserves selected child state when the layout rerenders', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [count, setCount] = useState(0);
      return (
        <>
          <Button
            testID="update-layout"
            title="Update layout"
            onPress={() => setCount(count + 1)}
          />
          <Text>Layout updates: {count}</Text>
          <Slot />
        </>
      );
    },
    index: function Home() {
      const [count, setCount] = useState(0);
      return (
        <>
          <Button testID="edit-draft" title="Edit draft" onPress={() => setCount(count + 1)} />
          <Text>Draft edits: {count}</Text>
        </>
      );
    },
    about: () => <Text>About</Text>,
  });

  expect(screen.getByText('Layout updates: 0')).toBeVisible();
  expect(screen.getByText('Draft edits: 0')).toBeVisible();
  await act(() => fireEvent.press(screen.getByTestId('edit-draft')));
  expect(screen.getByText('Draft edits: 1')).toBeVisible();

  await act(() => fireEvent.press(screen.getByTestId('update-layout')));

  expect(screen.getByText('Layout updates: 1')).toBeVisible();
  expect(screen.getByText('Draft edits: 1')).toBeVisible();

  await act(() => fireEvent.press(screen.getByTestId('update-layout')));
  await act(() => fireEvent.press(screen.getByTestId('edit-draft')));

  expect(screen.getByText('Layout updates: 2')).toBeVisible();
  expect(screen.getByText('Draft edits: 2')).toBeVisible();
});

it('returns to the previous sibling on Back after an explicit push', async () => {
  await renderRouter({
    _layout: () => <Slot />,
    index: () => <Text>Home</Text>,
    'social/_layout': () => <Slot />,
    'social/index': () => <Text>Social index</Text>,
    'social/feed': () => <Text>Feed</Text>,
  });

  await act(() => router.push('/social'));
  expect(screen.getByText('Social index')).toBeVisible();

  await act(() => router.push('/social/feed'));
  expect(screen.getByText('Feed')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Social index')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

// TODO(SDK 59): In a `Slot`, `navigate` replaces the current child; an explicit `push` still pushes.
it.skip('replaces the current sibling visit on ordinary navigation', async () => {
  await renderRouter({
    _layout: () => <Slot />,
    index: () => <Text>Home</Text>,
    'social/_layout': () => <Slot />,
    'social/index': () => <Text>Social index</Text>,
    'social/feed': () => <Text>Feed</Text>,
  });

  await act(() => router.push('/social'));
  expect(screen.getByText('Social index')).toBeVisible();

  await act(() => router.navigate('/social/feed'));
  expect(screen.getByText('Feed')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('uses the generated outlet when the root layout is omitted', async () => {
  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      'docs/guide': () => <Text>Guide</Text>,
      about: () => <Text>About</Text>,
    },
    { initialUrl: '/docs/guide' }
  );

  expect(screen.getByText('Guide')).toBeVisible();
  expect(screen.queryByText('docs/guide', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Home', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/about'));

  expect(screen.getByText('About')).toBeVisible();
  expect(screen.queryByText('Guide', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByRole('button', { name: /back/i, includeHiddenElements: true })).toBeNull();

  await act(() => router.back());

  expect(screen.getByText('Guide')).toBeVisible();
  expect(screen.queryByText('About', { includeHiddenElements: true })).toBeNull();
});

it('applies screen options to the selected child', async () => {
  await renderRouter({
    _layout: function Layout() {
      const navigation = useNavigationContainerRef();
      const [options, setOptions] = useState<object>();
      return (
        <>
          <Button
            testID="read-screen-options"
            title="Read screen options"
            onPress={() => setOptions(navigation.getCurrentOptions())}
          />
          {options && 'title' in options && typeof options.title === 'string' && (
            <Text>{options.title}</Text>
          )}
          <Slot screenOptions={({ route }) => ({ title: `Slot ${route.name}` })} />
        </>
      );
    },
    index: () => <Text>Home</Text>,
    profile: () => <Text>Profile</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  await act(() => fireEvent.press(screen.getByTestId('read-screen-options')));
  expect(screen.getByText('Slot index')).toBeVisible();

  await act(() => router.navigate('/profile'));

  expect(screen.getByText('Profile')).toBeVisible();
  await act(() => fireEvent.press(screen.getByTestId('read-screen-options')));
  expect(screen.getByText('Slot profile')).toBeVisible();
});

it('uses the supplied screen error boundary and leaves the layout interactive', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await renderRouter({
    _layout: () => (
      <>
        <Text>App header</Text>
        <Button testID="return-home" title="Return home" onPress={() => router.back()} />
        <Slot
          unstable_screenErrorBoundary={function Boundary({ error }: ErrorBoundaryProps) {
            return <Text>Screen error: {error.message}</Text>;
          }}
        />
      </>
    ),
    index: () => <Text>Home</Text>,
    broken: () => {
      throw new Error('Broken route');
    },
  });

  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.push('/broken'));

  expect(screen.getByText('Screen error: Broken route')).toBeVisible();
  expect(screen.getByText('App header')).toBeVisible();

  await act(() => fireEvent.press(screen.getByTestId('return-home')));

  expect(screen.getByText('Home')).toBeVisible();
  expect(
    screen.queryByText('Screen error: Broken route', { includeHiddenElements: true })
  ).toBeNull();
});

it('pauses and resumes an opted-in child while its layout stays mounted', async () => {
  const startEffect = jest.fn();
  const stopEffect = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="(home)" options={{ tabBarButtonTestID: 'home-tab' }} />
        <Tabs.Screen name="other" options={{ tabBarButtonTestID: 'other-tab' }} />
      </Tabs>
    ),
    '(home)/_layout': () => <Slot activityEnabled />,
    '(home)/index': function Home() {
      const [draft, setDraft] = useState('Empty draft');
      useEffect(() => {
        startEffect();
        return () => stopEffect();
      }, []);
      return (
        <>
          <Button testID="edit-draft" title="Edit draft" onPress={() => setDraft('Saved draft')} />
          <Text>{draft}</Text>
        </>
      );
    },
    other: () => <Text>Other tab</Text>,
  });

  expect(screen.getByText('Empty draft')).toBeVisible();
  expect(startEffect).toHaveBeenCalledTimes(1);
  expect(stopEffect).toHaveBeenCalledTimes(0);
  await act(() => fireEvent.press(screen.getByTestId('edit-draft')));
  expect(screen.getByText('Saved draft')).toBeVisible();

  await act(() => fireEvent.press(screen.getByTestId('other-tab')));

  expect(screen.getByText('Other tab')).toBeVisible();
  expect(screen.getByText('Saved draft', { includeHiddenElements: true })).not.toBeVisible();
  expect(startEffect).toHaveBeenCalledTimes(1);
  expect(stopEffect).toHaveBeenCalledTimes(1);

  await act(() => fireEvent.press(screen.getByTestId('home-tab')));

  expect(screen.getByText('Saved draft')).toBeVisible();
  expect(startEffect).toHaveBeenCalledTimes(2);
  expect(stopEffect).toHaveBeenCalledTimes(1);
});

it('keeps the child effect active on tab switch when activity is disabled', async () => {
  const startEffect = jest.fn();
  const stopEffect = jest.fn();

  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="(home)" />
        <Tabs.Screen name="other" options={{ tabBarButtonTestID: 'other-tab' }} />
      </Tabs>
    ),
    '(home)/_layout': () => <Slot activityEnabled={false} />,
    '(home)/index': function Home() {
      useEffect(() => {
        startEffect();
        return () => stopEffect();
      }, []);
      return <Text>Home</Text>;
    },
    other: () => <Text>Other tab</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(startEffect).toHaveBeenCalledTimes(1);

  await act(() => fireEvent.press(screen.getByTestId('other-tab')));

  expect(screen.getByText('Other tab')).toBeVisible();
  expect(stopEffect).toHaveBeenCalledTimes(0);
});

it('uses the configured anchor when untyped JavaScript supplies a stale prop', async () => {
  const staleProps = { initialRouteName: 'removed', activityEnabled: false };

  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="inner" options={{ tabBarButtonTestID: 'inner-tab' }} />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    'inner/_layout': {
      unstable_settings: { anchor: 'two' },
      default: () => <Slot {...staleProps} />,
    },
    'inner/index': () => <Text>Inner index</Text>,
    'inner/two': () => <Text>Inner two</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  await act(() => fireEvent.press(screen.getByTestId('inner-tab')));
  expect(screen.getByText('Inner two')).toBeVisible();

  await act(() => router.push('/inner'));
  expect(screen.getByText('Inner index')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Inner two')).toBeVisible();
});

it('types the activity option and excludes the initial route prop', () => {
  type SlotProps = ComponentProps<typeof Slot>;
  expectTypeOf<SlotProps['activityEnabled']>().toEqualTypeOf<boolean | undefined>();
  expectTypeOf<SlotProps>().not.toHaveProperty('initialRouteName');
});

it('uses the enclosing custom navigator to select content in the same layout', async () => {
  await renderRouter({
    _layout: () => (
      <Navigator router={TabRouter}>
        <Slot />
      </Navigator>
    ),
    index: () => <Text>Index</Text>,
    b: () => <Text>B</Text>,
    c: () => <Text>C</Text>,
  });

  expect(screen.getByText('Index')).toBeVisible();

  await act(() => router.navigate('/c'));
  expect(screen.getByText('C')).toBeVisible();

  await act(() => router.navigate('/b'));
  expect(screen.getByText('B')).toBeVisible();
  expect(screen.queryByText('C')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Index')).toBeVisible();
});
