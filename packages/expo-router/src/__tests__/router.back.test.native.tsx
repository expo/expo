import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { _emitGlobalEvent } from 'expo/dom/global';
import { Suspense, use, useState } from 'react';
import { Button, Text } from 'react-native';

import {
  router,
  Slot,
  unstable_useIsNavigating,
  useCanGoBack,
  useLocalSearchParams,
  useNavigation,
  usePathname,
  usePreventRemove,
  useRouter,
} from '../exports';
import { Drawer, useDrawerStatus } from '../layouts/Drawer';
import { Stack } from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { DrawerActions } from '../react-navigation/routers/DrawerRouter';
import { renderRouter } from '../testing-library';

jest.mock('react-native-drawer-layout', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual<typeof import('react-native-drawer-layout')>(
    'react-native-drawer-layout'
  );

  return {
    ...actual,
    Drawer: ({ children }: React.PropsWithChildren) =>
      React.createElement(React.Fragment, null, children),
  };
});

beforeAll(() => {
  expect(() => router.back()).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );
});

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('restores the previous stack screen with its params and local draft through useRouter', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty user draft');
      return (
        <>
          <Text>User {id}</Text>
          <Text>Tab: {tab}</Text>
          <Text>{draft}</Text>
          <Button
            title="Edit user draft"
            accessibilityLabel="Edit user draft"
            onPress={() => setDraft('Edited user draft')}
          />
        </>
      );
    },
    settings: function Settings() {
      const { back } = useRouter();
      return (
        <>
          <Text>Settings</Text>
          <Button title="Go back" accessibilityLabel="Go back" onPress={() => back()} />
        </>
      );
    },
  });

  await act(() => router.push('/users/42?tab=activity'));
  await fireEvent.press(screen.getByLabelText('Edit user draft'));
  await act(() => router.push('/settings'));
  expect(screen.getByText('Settings')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Go back'));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Tab: activity')).toBeVisible();
  expect(screen.getByText('Edited user draft')).toBeVisible();
  expect(screen.queryByText('Settings', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('removes one stack visit at a time when two visits have the same URL', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    divider: () => <Text>Divider</Text>,
    card: function Card() {
      const [draft, setDraft] = useState('Empty card');
      return (
        <>
          <Text>{draft}</Text>
          <Button
            title="Mark first card"
            accessibilityLabel="Mark first card"
            onPress={() => setDraft('First card')}
          />
          <Button
            title="Mark second card"
            accessibilityLabel="Mark second card"
            onPress={() => setDraft('Second card')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/card'));
  await fireEvent.press(screen.getByLabelText('Mark first card'));
  await act(() => router.push('/divider'));
  await act(() => router.push('/card'));
  await fireEvent.press(screen.getByLabelText('Mark second card'));
  expect(screen.getByText('Second card')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Divider')).toBeVisible();
  expect(screen.queryByText('Second card', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('First card', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('First card')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('uses the focused tab stack before falling back to tab history', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="a" />
          <Tabs.Screen name="b" />
        </Tabs>
      ),
      'a/_layout': () => <Stack />,
      'a/index': () => <Text>A List</Text>,
      'a/detail': function Detail() {
        const [draft, setDraft] = useState('A Detail');
        return (
          <>
            <Text>{draft}</Text>
            <Button
              title="Edit A Detail"
              accessibilityLabel="Edit A Detail"
              onPress={() => setDraft('Edited A Detail')}
            />
          </>
        );
      },
      'b/_layout': () => <Stack />,
      'b/index': () => <Text>B List</Text>,
      'b/detail': () => <Text>B Detail</Text>,
    },
    { initialUrl: '/a' }
  );

  await act(() => router.push('/a/detail'));
  await fireEvent.press(screen.getByLabelText('Edit A Detail'));
  await act(() => router.navigate('/b'));
  await act(() => router.push('/b/detail'));
  expect(screen.getByText('B Detail')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('B List')).toBeVisible();
  expect(screen.queryByText('B Detail', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('Edited A Detail', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Edited A Detail')).toBeVisible();
  expect(screen.getByText('B List', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('A List')).toBeVisible();
  expect(screen.queryByText('Edited A Detail', { includeHiddenElements: true })).toBeNull();
});

it('closes a nested modal and restores the preceding sibling screen', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index" />
        <Stack.Screen name="slot" />
        <Stack.Screen name="(group)" options={{ presentation: 'modal' }} />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    'slot/_layout': () => <Slot />,
    'slot/index': function Sibling() {
      const [draft, setDraft] = useState('Empty sibling draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button
            title="Edit sibling draft"
            accessibilityLabel="Edit sibling draft"
            onPress={() => setDraft('Edited sibling draft')}
          />
        </>
      );
    },
    '(group)/_layout': () => <Slot />,
    '(group)/modal': () => <Text>Modal content</Text>,
  });

  await act(() => router.push('/slot'));
  await fireEvent.press(screen.getByLabelText('Edit sibling draft'));
  await act(() => router.push('/(group)/modal'));
  expect(screen.getByText('Modal content')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Edited sibling draft')).toBeVisible();
  expect(screen.queryByText('Modal content', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('closes an open drawer before popping the parent stack', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'menu/_layout': () => (
      <Drawer backBehavior="none" defaultStatus="closed">
        <Drawer.Screen name="index" />
      </Drawer>
    ),
    'menu/index': function Menu() {
      const navigation = useNavigation();
      const status = useDrawerStatus();
      return (
        <>
          <Text>Menu drawer: {status}</Text>
          <Button
            title="Open drawer"
            accessibilityLabel="Open drawer"
            onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
          />
        </>
      );
    },
  });

  await act(() => router.push('/menu'));
  expect(screen.getByText('Menu drawer: closed')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Open drawer'));
  expect(screen.getByText('Menu drawer: open')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Menu drawer: closed')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Menu drawer: closed', { includeHiddenElements: true })).toBeNull();
});

it('reports each unhandled Back and preserves the root screen with empty history', async () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [draft, setDraft] = useState('Empty home draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button
            title="Edit home draft"
            accessibilityLabel="Edit home draft"
            onPress={() => setDraft('Edited home draft')}
          />
          <Button
            title="Go back"
            accessibilityLabel="Go back"
            disabled={!useCanGoBack()}
            onPress={() => router.back()}
          />
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Edit home draft'));
  await act(() => router.back());
  expect(screen.getByText('Edited home draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Edited home draft')).toBeVisible();

  const message =
    "The action 'GO_BACK' was not handled by any navigator.\n\nIs there any screen to go back to?\n\nThis is a development-only warning and won't be shown in production.";
  expect(error.mock.calls).toEqual([[message], [message]]);

  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Edited home draft')).toBeVisible();
  expect(screen.getByLabelText('Go back')).toBeDisabled();
});

it('requires a mounted host root for the singleton Back', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    detail: () => <Text>Detail</Text>,
  });

  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('consumes both queued Back entries before a push in the same batch', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    a: () => <Text>Screen A</Text>,
    b: () => <Text>Screen B</Text>,
    c: () => <Text>Screen C</Text>,
  });

  await act(() => router.push('/a'));
  await act(() => router.push('/b'));
  expect(screen.getByText('Screen B')).toBeVisible();

  await act(() => {
    router.back();
    router.back();
    router.push('/c');
  });
  expect(screen.getByText('Screen C')).toBeVisible();
  expect(screen.queryByText('Screen A', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Screen B', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the current screen visible when Back suspends with inTransition true', async () => {
  const banner = Promise.withResolvers<string>();
  let showBanner = false;

  await renderRouter({
    _layout: function Layout() {
      return (
        <>
          <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
          <Suspense fallback={<Text>Loading banner</Text>}>
            <Stack />
            <Banner />
          </Suspense>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    a: () => <Text>Screen A</Text>,
    b: () => <Text>Screen B</Text>,
  });

  function Banner() {
    const path = usePathname();
    return showBanner && path === '/a' && <Text>{use(banner.promise)}</Text>;
  }

  await act(() => router.push('/a'));
  expect(screen.getByText('Screen A')).toBeVisible();
  await act(() => router.push('/b'));
  expect(screen.getByText('Screen B')).toBeVisible();
  showBanner = true;

  try {
    await act(() => router.back({ inTransition: true }));
    expect(screen.getByText('Screen B')).toBeVisible();
    expect(screen.queryByText('Loading banner', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
  } finally {
    await act(() => banner.resolve('Restored banner'));
  }

  expect(screen.getByText('Screen A')).toBeVisible();
  expect(screen.getByText('Restored banner')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('opts a hook Back and the rest of its batch out of always transitions', async () => {
  const banner = Promise.withResolvers<string>();

  await renderRouter({
    _layout: function Layout() {
      return (
        <Suspense fallback={<Text>Loading slow screen</Text>}>
          <Stack />
          <Banner />
        </Suspense>
      );
    },
    index: () => <Text>Home</Text>,
    detail: function Detail() {
      const screenRouter = useRouter();
      return (
        <>
          <Text>Detail</Text>
          <Button
            title="Go back and open Slow"
            accessibilityLabel="Go back and open Slow"
            onPress={() => {
              screenRouter.back({ inTransition: false });
              screenRouter.push('/slow');
            }}
          />
        </>
      );
    },
    slow: () => <Text>Slow</Text>,
  });

  function Banner() {
    return usePathname() === '/slow' && <Text>{use(banner.promise)}</Text>;
  }

  await act(() => router.push('/detail'));
  await act(() => router.setTransitionMode('always'));

  try {
    await fireEvent.press(screen.getByLabelText('Go back and open Slow'));
    expect(screen.getByText('Loading slow screen')).toBeVisible();
    expect(screen.queryByText('Detail')).toBeNull();

    await act(() => banner.resolve('Slow banner'));
    expect(screen.getByText('Slow')).toBeVisible();
    expect(screen.getByText('Slow banner')).toBeVisible();

    await act(() => router.back());
    expect(screen.getByText('Home')).toBeVisible();
  } finally {
    await act(() => {
      banner.resolve('Slow banner');
      router.setTransitionMode('preload-only');
    });
  }
});

it('keeps a guarded nested form visible until its removal is allowed', async () => {
  const onBlocked = jest.fn();
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'form/_layout': () => <Stack />,
    'form/index': function Form() {
      const [draft, setDraft] = useState('Empty form');
      const [dirty, setDirty] = useState(true);
      usePreventRemove(dirty, onBlocked);
      return (
        <>
          <Text>{draft}</Text>
          <Button
            title="Edit form"
            accessibilityLabel="Edit form"
            onPress={() => setDraft('Edited form')}
          />
          <Button
            title="Allow removal"
            accessibilityLabel="Allow removal"
            onPress={() => setDirty(false)}
          />
        </>
      );
    },
  });

  await act(() => router.push('/form'));
  await fireEvent.press(screen.getByLabelText('Edit form'));

  await act(() => router.back());
  expect(screen.getByText('Edited form')).toBeVisible();
  expect(onBlocked).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByLabelText('Allow removal'));
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Edited form', { includeHiddenElements: true })).toBeNull();
  expect(onBlocked).toHaveBeenCalledTimes(1);
});

it('keeps the WebView screen visible when a DOM Back transition suspends', async () => {
  const banner = Promise.withResolvers<string>();
  let showBanner = false;

  await renderRouter({
    _layout: () => (
      <Suspense fallback={<Text>Loading banner</Text>}>
        <Stack />
        <Banner />
      </Suspense>
    ),
    index: () => <Text>Home</Text>,
    list: () => <Text>List</Text>,
    web: () => <Text>WebView screen</Text>,
  });

  function Banner() {
    const path = usePathname();
    return showBanner && path === '/list' && <Text>{use(banner.promise)}</Text>;
  }

  await act(() => router.setTransitionMode('preload-only'));
  await act(() => router.push('/list'));
  await act(() => router.push('/web'));
  expect(screen.getByText('WebView screen')).toBeVisible();
  showBanner = true;

  try {
    await act(() =>
      _emitGlobalEvent({ type: '$$router_goBack', data: { options: { inTransition: true } } })
    );
    expect(screen.queryByText('Loading banner', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText('WebView screen')).toBeVisible();
  } finally {
    await act(() => banner.resolve('Restored banner'));
  }

  expect(screen.getByText('List')).toBeVisible();
  expect(screen.queryByText('WebView screen', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('posts Back messages and transition options from the DOM hook without a host root', async () => {
  const postMessage = jest.fn<void, [string]>();
  Object.defineProperties(globalThis, {
    $$EXPO_INITIAL_PROPS: { configurable: true, value: {} },
    ReactNativeWebView: { configurable: true, value: { postMessage } },
  });

  function DOMControls() {
    const { back } = useRouter();
    return (
      <>
        <Button title="DOM Back" accessibilityLabel="DOM Back" onPress={() => back()} />
        <Button
          title="DOM Back in transition"
          accessibilityLabel="DOM Back in transition"
          onPress={() => back({ inTransition: true })}
        />
      </>
    );
  }

  try {
    await render(<DOMControls />);
    await fireEvent.press(screen.getByLabelText('DOM Back'));
    expect(postMessage.mock.calls).toEqual([['{"type":"$$router_goBack","data":{}}']]);

    await fireEvent.press(screen.getByLabelText('DOM Back in transition'));
    expect(postMessage.mock.calls).toEqual([
      ['{"type":"$$router_goBack","data":{}}'],
      ['{"type":"$$router_goBack","data":{"options":{"inTransition":true}}}'],
    ]);
  } finally {
    Reflect.deleteProperty(globalThis, '$$EXPO_INITIAL_PROPS');
    Reflect.deleteProperty(globalThis, 'ReactNativeWebView');
  }
});

it('throws when the hook calls Back outside an Expo Router root', async () => {
  function OutsideRoot() {
    const { back } = useRouter();
    return <Button title="Go back" accessibilityLabel="Go back" onPress={() => back()} />;
  }

  await render(<OutsideRoot />);
  await expect(fireEvent.press(screen.getByLabelText('Go back'))).rejects.toThrow(
    new Error(
      'Attempted to navigate from a component rendered outside the Expo Router root. Render the component inside `ExpoRoot`. If this happened inside `ExpoRoot`, please report a bug at https://github.com/expo/expo/issues.'
    )
  );
});

it('starts at the deepest focused stack when the hook calls Back from the root layout', async () => {
  await renderRouter({
    _layout: function Layout() {
      const { back } = useRouter();
      return (
        <>
          <Button title="Layout Back" accessibilityLabel="Layout Back" onPress={() => back()} />
          <Stack />
        </>
      );
    },
    index: () => <Text>Home</Text>,
    'shop/_layout': () => <Stack />,
    'shop/index': function Shop() {
      const [draft, setDraft] = useState('Empty shop draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button
            title="Edit shop draft"
            accessibilityLabel="Edit shop draft"
            onPress={() => setDraft('Edited shop draft')}
          />
        </>
      );
    },
    'shop/item': () => <Text>Shop item</Text>,
  });

  await act(() => router.push('/shop'));
  await fireEvent.press(screen.getByLabelText('Edit shop draft'));
  await act(() => router.push('/shop/item'));
  expect(screen.getByText('Shop item')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Layout Back'));
  expect(screen.getByText('Edited shop draft')).toBeVisible();
  expect(screen.queryByText('Shop item', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByLabelText('Layout Back'));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Edited shop draft', { includeHiddenElements: true })).toBeNull();
});

it('bubbles past both a root-only stack and its first tab to the parent stack', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [draft, setDraft] = useState('Empty home draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button
            title="Edit home draft"
            accessibilityLabel="Edit home draft"
            onPress={() => setDraft('Edited home draft')}
          />
        </>
      );
    },
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="feed" />
        <Tabs.Screen name="profile" />
      </Tabs>
    ),
    '(tabs)/feed/_layout': () => <Stack />,
    '(tabs)/feed/index': () => <Text>Feed</Text>,
    '(tabs)/profile': () => <Text>Profile</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Edit home draft'));
  await act(() => router.push('/profile'));
  expect(screen.getByText('Profile')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Feed')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Edited home draft')).toBeVisible();
  expect(screen.queryByText('Feed', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Profile', { includeHiddenElements: true })).toBeNull();
});

it('restores the query from an earlier visit to the same tab with fullHistory', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="fullHistory">
        <Tabs.Screen name="index" />
        <Tabs.Screen name="search" />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    search: function Search() {
      const { q } = useLocalSearchParams();
      return <Text>Search query: {q}</Text>;
    },
  });

  await act(() => router.navigate('/search?q=first'));
  expect(screen.getByText('Search query: first')).toBeVisible();
  await act(() => router.navigate('/'));
  await act(() => router.navigate('/search?q=second'));
  expect(screen.getByText('Search query: second')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Search query: first')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('starts each queued Back in the branch focused by the previous action', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="a" />
          <Tabs.Screen name="b" />
        </Tabs>
      ),
      'a/_layout': () => <Stack />,
      'a/index': () => <Text>A List</Text>,
      'a/detail': () => <Text>A Detail</Text>,
      'b/_layout': () => <Stack />,
      'b/index': () => <Text>B List</Text>,
    },
    { initialUrl: '/a' }
  );

  await act(() => router.push('/a/detail'));
  await act(() => router.navigate('/b'));
  expect(screen.getByText('B List')).toBeVisible();

  await act(() => {
    router.back();
    router.back();
  });
  expect(screen.getByText('A List')).toBeVisible();
  expect(screen.queryByText('A Detail', { includeHiddenElements: true })).toBeNull();

  await act(() => router.navigate('/b'));
  await act(() => router.back());
  expect(screen.getByText('A List')).toBeVisible();
});

it('leaves a guarded form mounted when Back changes tabs without removing it', async () => {
  const onBlocked = jest.fn();
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="index" />
        <Tabs.Screen name="form" />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    form: function Form() {
      const [draft, setDraft] = useState('Empty form');
      usePreventRemove(true, onBlocked);
      return (
        <>
          <Text>{draft}</Text>
          <Button
            title="Edit form"
            accessibilityLabel="Edit form"
            onPress={() => setDraft('Edited form')}
          />
        </>
      );
    },
  });

  await act(() => router.navigate('/form'));
  await fireEvent.press(screen.getByLabelText('Edit form'));

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Edited form', { includeHiddenElements: true })).not.toBeVisible();
  expect(onBlocked).not.toHaveBeenCalled();

  await act(() => router.navigate('/form'));
  expect(screen.getByText('Edited form')).toBeVisible();
});

it('returns from a deep link to its seeded anchor and keeps it for later visits', async () => {
  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      'profile/_layout': {
        unstable_settings: { anchor: 'index' },
        default: () => <Stack />,
      },
      'profile/index': function Profile() {
        const [draft, setDraft] = useState('Empty profile draft');
        return (
          <>
            <Text>{draft}</Text>
            <Button
              title="Edit profile draft"
              accessibilityLabel="Edit profile draft"
              onPress={() => setDraft('Edited profile draft')}
            />
          </>
        );
      },
      'profile/[id]': function Detail() {
        return <Text>Profile {useLocalSearchParams().id}</Text>;
      },
    },
    { initialUrl: '/profile/42' }
  );

  expect(screen.getByText('Profile 42')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Empty profile draft')).toBeVisible();
  expect(screen.queryByText('Profile 42', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByLabelText('Edit profile draft'));
  await act(() => router.push('/profile/7'));
  expect(screen.getByText('Profile 7')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Edited profile draft')).toBeVisible();
  expect(screen.queryByText('Profile 7', { includeHiddenElements: true })).toBeNull();
});
