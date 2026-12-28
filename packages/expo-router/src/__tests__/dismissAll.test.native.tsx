import { act, fireEvent, screen } from '@testing-library/react-native';
import { _emitGlobalEvent } from 'expo/dom/global';
import { Suspense, use, useState } from 'react';
import { Alert, Button, Text } from 'react-native';

import { unstable_useIsNavigating, usePreventRemove } from '../exports';
import { useLocalSearchParams, usePathname, useRouter } from '../hooks';
import { router } from '../imperative-api';
import Stack from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { HrefPreview } from '../link/preview/HrefPreview';
import { renderRouter } from '../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
});

it('returns to the original first visit when the same URL was pushed again', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      'account/[id]': function Account() {
        const { id, tab } = useLocalSearchParams();
        const [marker, setMarker] = useState('mark-account');
        return (
          <>
            <Text>Account {id}</Text>
            <Text>Tab {tab}</Text>
            <Button title="Mark" testID={marker} onPress={() => setMarker('marked-account')} />
          </>
        );
      },
      'item/[id]': function Item() {
        const { id } = useLocalSearchParams();
        return <Text>Item {id}</Text>;
      },
      settings: () => <Text>Settings</Text>,
    },
    { initialUrl: '/account/42?tab=overview' }
  );

  await act(() => fireEvent.press(screen.getByTestId('mark-account')));
  await act(() => router.push('/item/1'));
  await act(() => router.push('/item/2'));
  await act(() => router.push('/account/42?tab=overview'));
  expect(screen.getByTestId('mark-account')).toBeVisible();
  expect(screen.getByTestId('marked-account', { includeHiddenElements: true })).not.toBeVisible();
  await act(() => router.push('/settings'));
  expect(screen.getByText('Settings')).toBeVisible();
  expect(screen.getByText('Item 1', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByText('Item 2', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.dismissAll());

  expect(screen.getByTestId('marked-account')).toBeVisible();
  expect(screen.getByText('Account 42')).toBeVisible();
  expect(screen.getByText('Tab overview')).toBeVisible();
  expect(screen).toHavePathnameWithParams('/account/42?tab=overview');
  expect(screen.queryByTestId('mark-account', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Item 1', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Item 2', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Settings', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(false);
  expect(router.canDismiss()).toBe(false);

  await act(() => router.push('/item/2'));
  await act(() => router.back());
  expect(screen.getByTestId('marked-account')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('dismisses the child stack from a screen handler and keeps the parent history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    'flow/_layout': () => <Stack />,
    'flow/index': () => <Text>Flow</Text>,
    'flow/middle': () => <Text>Middle</Text>,
    'flow/end': function End() {
      const router = useRouter();
      return (
        <Button
          testID="dismiss-from-end"
          title="Dismiss all from End"
          onPress={() => router.dismissAll()}
        />
      );
    },
  });

  await act(() => router.push('/before'));
  await act(() => router.push('/flow'));
  await act(() => router.push('/flow/middle'));
  await act(() => router.push('/flow/end'));
  expect(screen.getByTestId('dismiss-from-end')).toBeVisible();
  expect(screen.getByText('Middle', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => fireEvent.press(screen.getByTestId('dismiss-from-end')));

  expect(screen.getByText('Flow')).toBeVisible();
  expect(screen.queryByText('Middle', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('dismiss-from-end', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Before')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('dismisses the focused child stack from a root layout control', async () => {
  await renderRouter({
    _layout: function Layout() {
      const router = useRouter();
      return (
        <>
          <Button
            testID="dismiss-from-layout"
            title="Dismiss all from layout"
            onPress={() => router.dismissAll()}
          />
          <Stack />
        </>
      );
    },
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    'flow/_layout': () => <Stack />,
    'flow/index': () => <Text>Flow</Text>,
    'flow/end': () => <Text>End</Text>,
  });

  await act(() => router.push('/before'));
  await act(() => router.push('/flow'));
  await act(() => router.push('/flow/end'));
  expect(screen.getByText('End')).toBeVisible();

  await act(() => fireEvent.press(screen.getByTestId('dismiss-from-layout')));

  expect(screen.getByText('Flow')).toBeVisible();
  expect(screen.queryByText('End', { includeHiddenElements: true })).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Before')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('dismisses the parent stack after the child has reached its first screen', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    'flow/_layout': () => <Stack />,
    'flow/index': () => <Text>Flow</Text>,
    'flow/end': () => <Text>End</Text>,
  });

  await act(() => router.push('/before'));
  await act(() => router.push('/flow'));
  await act(() => router.push('/flow/end'));
  expect(screen.getByText('End')).toBeVisible();

  await act(() => router.dismissAll());
  expect(screen.getByText('Flow')).toBeVisible();
  await act(() => router.dismissAll());

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Before', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Flow', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(false);
});

it('dismisses the child and then the parent when two calls are queued together', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    'flow/_layout': () => <Stack />,
    'flow/index': () => <Text>Flow</Text>,
    'flow/end': function End() {
      const router = useRouter();
      return (
        <Button
          testID="dismiss-both-stacks"
          title="Dismiss both stacks"
          onPress={() => {
            router.dismissAll();
            router.dismissAll();
          }}
        />
      );
    },
  });

  await act(() => router.push('/before'));
  await act(() => router.push('/flow'));
  await act(() => router.push('/flow/end'));
  expect(screen.getByTestId('dismiss-both-stacks')).toBeVisible();

  await act(() => fireEvent.press(screen.getByTestId('dismiss-both-stacks')));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Before', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Flow', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(false);
});

it('dismisses through a tab navigator to an ancestor stack', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    'tabs/_layout': () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="a" />
        <Tabs.Screen name="b" />
      </Tabs>
    ),
    'tabs/a': () => <Text>Tab A</Text>,
    'tabs/b': () => (
      <Button
        testID="dismiss-from-tab-b"
        title="Dismiss from Tab B"
        onPress={() => router.dismissAll()}
      />
    ),
  });

  await act(() => router.push('/before'));
  await act(() => router.push('/tabs/a'));
  await act(() => router.navigate('/tabs/b'));
  expect(screen.getByTestId('dismiss-from-tab-b')).toBeVisible();

  await act(() => fireEvent.press(screen.getByTestId('dismiss-from-tab-b')));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Before', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('dismiss-from-tab-b', { includeHiddenElements: true })).toBeNull();
  await act(() => router.push('/before'));
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the nested history and screen state of the first stack entry', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'feed/_layout': () => <Stack />,
      'feed/index': () => <Text>Feed</Text>,
      'feed/post': function Post() {
        const [marker, setMarker] = useState('mark-post');
        return <Button title="Mark" testID={marker} onPress={() => setMarker('marked-post')} />;
      },
      compose: () => <Text>Compose</Text>,
      review: () => <Text>Review</Text>,
    },
    { initialUrl: '/feed' }
  );

  await act(() => router.push('/feed/post'));
  await act(() => fireEvent.press(screen.getByTestId('mark-post')));
  await act(() => router.push('/compose'));
  await act(() => router.push('/review'));
  expect(screen.getByText('Review')).toBeVisible();
  expect(screen.getByTestId('marked-post', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.dismissAll());

  expect(screen.getByTestId('marked-post')).toBeVisible();
  expect(screen.queryByText('Compose', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Review', { includeHiddenElements: true })).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Feed')).toBeVisible();
  expect(screen.queryByTestId('marked-post', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the inactive tab stack and tab visit', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="a" />
          <Tabs.Screen name="b" />
        </Tabs>
      ),
      'a/_layout': () => <Stack />,
      'a/index': () => <Text>A Index</Text>,
      'a/detail': function ADetail() {
        const [marker, setMarker] = useState('mark-a-detail');
        return <Button title="Mark" testID={marker} onPress={() => setMarker('marked-a-detail')} />;
      },
      'b/_layout': () => <Stack />,
      'b/index': () => <Text>B Index</Text>,
      'b/detail': () => <Text>B Detail</Text>,
    },
    { initialUrl: '/a' }
  );

  await act(() => router.push('/a/detail'));
  await act(() => fireEvent.press(screen.getByTestId('mark-a-detail')));
  await act(() => router.navigate('/b'));
  await act(() => router.push('/b/detail'));
  expect(screen.getByText('B Detail')).toBeVisible();
  expect(screen.getByTestId('marked-a-detail', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.dismissAll());

  expect(screen.getByText('B Index')).toBeVisible();
  expect(screen.queryByText('B Detail', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(true);
  expect(router.canDismiss()).toBe(false);
  await act(() => router.back());
  expect(screen.getByTestId('marked-a-detail')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('A Index')).toBeVisible();
});

it('leaves the only screen in place on repeated calls', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [marker, setMarker] = useState('mark-home');
      return <Button title="Mark" testID={marker} onPress={() => setMarker('marked-home')} />;
    },
    other: () => <Text>Other</Text>,
  });

  await act(() => fireEvent.press(screen.getByTestId('mark-home')));
  await act(() => router.dismissAll());
  expect(screen.getByTestId('marked-home')).toBeVisible();
  await act(() => router.dismissAll());

  expect(screen.getByTestId('marked-home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
  expect(consoleError).toHaveBeenCalledTimes(2);
  expect(consoleError).toHaveBeenNthCalledWith(
    1,
    "The action 'POP_TO_TOP' was not handled by any navigator.\n\nIs there any screen to go back to?\n\nThis is a development-only warning and won't be shown in production."
  );
  expect(consoleError).toHaveBeenNthCalledWith(
    2,
    "The action 'POP_TO_TOP' was not handled by any navigator.\n\nIs there any screen to go back to?\n\nThis is a development-only warning and won't be shown in production."
  );

  await act(() => router.push('/other'));
  expect(screen.getByText('Other')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByTestId('marked-home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('leaves an inactive stack alone when the focused tab has no stack to dismiss', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="a" />
          <Tabs.Screen name="b" />
        </Tabs>
      ),
      'a/_layout': () => <Stack />,
      'a/index': () => <Text>A Index</Text>,
      'a/detail': function ADetail() {
        const [marker, setMarker] = useState('mark-a-detail');
        return <Button title="Mark" testID={marker} onPress={() => setMarker('marked-a-detail')} />;
      },
      b: function B() {
        const router = useRouter();
        return (
          <Button
            testID="dismiss-from-b"
            title="Dismiss all from B"
            onPress={() => router.dismissAll()}
          />
        );
      },
    },
    { initialUrl: '/a' }
  );

  await act(() => router.push('/a/detail'));
  await act(() => fireEvent.press(screen.getByTestId('mark-a-detail')));
  await act(() => router.navigate('/b'));
  expect(screen.getByTestId('dismiss-from-b')).toBeVisible();

  await act(() => fireEvent.press(screen.getByTestId('dismiss-from-b')));

  expect(screen.getByTestId('dismiss-from-b')).toBeVisible();
  expect(consoleError).toHaveBeenCalledWith(
    "The action 'POP_TO_TOP' was not handled by any navigator.\n\nIs there any screen to go back to?\n\nThis is a development-only warning and won't be shown in production."
  );
  await act(() => router.back());
  expect(screen.getByTestId('marked-a-detail')).toBeVisible();
});

it('preserves a preloaded screen instance when dismissing the active visits', async () => {
  let cachedLabel = 'Preloaded label';
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    middle: () => <Text>Middle</Text>,
    top: () => <Text>Top</Text>,
    cached: function Cached() {
      const [label] = useState(cachedLabel);
      return <Text>{label}</Text>;
    },
  });

  await act(() => router.push('/middle'));
  await act(() => router.push('/top'));
  await act(() => router.prefetch('/cached'));
  expect(screen.getByText('Top')).toBeVisible();
  expect(screen.getByText('Middle', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByText('Preloaded label', { includeHiddenElements: true })).not.toBeVisible();

  cachedLabel = 'Fresh label';
  await act(() => router.dismissAll());

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Middle', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Top', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('Preloaded label', { includeHiddenElements: true })).not.toBeVisible();
  await act(() => router.push('/cached'));
  expect(screen.getByText('Preloaded label')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the stack in place until an intermediate screen confirms the dismissal', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    editor: function Editor() {
      const [dirty, setDirty] = useState(false);
      usePreventRemove(dirty, ({ repeat }) => {
        Alert.alert('Discard draft?', 'Your draft has unsaved changes.', [
          {
            text: 'Discard',
            onPress: () => {
              setDirty(false);
              repeat();
            },
          },
        ]);
      });
      return (
        <>
          <Button testID="edit-draft" title="Edit draft" onPress={() => setDirty(true)} />
          {dirty && <Text>Unsaved draft</Text>}
        </>
      );
    },
    review: () => (
      <Button
        testID="dismiss-from-review"
        title="Dismiss all from Review"
        onPress={() => router.dismissAll()}
      />
    ),
  });

  await act(() => router.push('/editor'));
  await act(() => fireEvent.press(screen.getByTestId('edit-draft')));
  await act(() => router.push('/review'));
  expect(screen.getByTestId('dismiss-from-review')).toBeVisible();

  await act(() => fireEvent.press(screen.getByTestId('dismiss-from-review')));

  expect(screen.getByTestId('dismiss-from-review')).toBeVisible();
  expect(screen.getByText('Unsaved draft', { includeHiddenElements: true })).not.toBeVisible();
  expect(alert).toHaveBeenCalledTimes(1);
  expect(alert).toHaveBeenCalledWith('Discard draft?', 'Your draft has unsaved changes.', [
    { text: 'Discard', onPress: expect.any(Function) },
  ]);

  const [discard] = alert.mock.lastCall![2]!;
  await act(() => discard!.onPress!());

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByTestId('edit-draft', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('dismiss-from-review', { includeHiddenElements: true })).toBeNull();
  await act(() => router.push('/review'));
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('opts the batch into a transition under preload-only', async () => {
  const { promise, resolve } = Promise.withResolvers<string>();
  await renderRouter({
    _layout: function Layout() {
      const isOpeningSlow = usePathname() === '/slow';
      return (
        <>
          <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
          <Suspense fallback={<Text>Loading</Text>}>
            {isOpeningSlow && <WaitForSlow />}
            <Stack />
          </Suspense>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    middle: () => <Text>Middle</Text>,
    top: () => <Text>Top</Text>,
    slow: () => <Text>Slow</Text>,
  });

  function WaitForSlow() {
    use(promise);
    return null;
  }

  await act(() => router.push('/middle'));
  await act(() => router.push('/top'));
  expect(screen.getByText('Top')).toBeVisible();

  await act(() => {
    router.dismissAll({ inTransition: true });
    router.push('/slow', { inTransition: true });
  });

  expect(screen.getByTestId('pending')).toHaveTextContent('true');
  expect(screen.getByText('Top')).toBeVisible();
  expect(screen.queryByText('Loading', { includeHiddenElements: true })).toBeNull();

  await act(() => resolve('Slow'));
  expect(screen.getByText('Slow')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the batch urgent under preload-only when dismissal has no options', async () => {
  const { promise, resolve } = Promise.withResolvers<string>();
  await renderRouter({
    _layout: function Layout() {
      const isOpeningSlow = usePathname() === '/slow';
      return (
        <>
          <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
          <Suspense fallback={<Text>Loading</Text>}>
            {isOpeningSlow && <WaitForSlow />}
            <Stack />
          </Suspense>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    middle: () => <Text>Middle</Text>,
    top: () => <Text>Top</Text>,
    slow: () => <Text>Slow</Text>,
  });

  function WaitForSlow() {
    use(promise);
    return null;
  }

  await act(() => router.push('/middle'));
  await act(() => router.push('/top'));
  expect(screen.getByText('Top')).toBeVisible();

  await act(() => {
    router.dismissAll();
    router.push('/slow', { inTransition: true });
  });

  expect(screen.getByText('Loading')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');

  await act(() => resolve('Slow'));
  expect(screen.getByText('Slow')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('opts the batch out of a transition under always', async () => {
  const { promise, resolve } = Promise.withResolvers<string>();
  await renderRouter({
    _layout: function Layout() {
      const isOpeningSlow = usePathname() === '/slow';
      return (
        <>
          <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
          <Suspense fallback={<Text>Loading</Text>}>
            {isOpeningSlow && <WaitForSlow />}
            <Stack />
          </Suspense>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    middle: () => <Text>Middle</Text>,
    top: function Top() {
      const router = useRouter();
      return (
        <Button
          testID="dismiss-and-open-slow"
          title="Dismiss all and open Slow"
          onPress={() => {
            router.dismissAll({ inTransition: false });
            router.push('/slow');
          }}
        />
      );
    },
    slow: () => <Text>Slow</Text>,
  });

  function WaitForSlow() {
    use(promise);
    return null;
  }

  await act(() => router.setTransitionMode('always'));

  try {
    await act(() => router.push('/middle'));
    await act(() => router.push('/top'));
    expect(screen.getByTestId('dismiss-and-open-slow')).toBeVisible();

    await act(() => fireEvent.press(screen.getByTestId('dismiss-and-open-slow')));

    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.getByText('Loading')).toBeVisible();

    await act(() => resolve('Slow'));
    expect(screen.getByText('Slow')).toBeVisible();
    await act(() => router.back());
    expect(screen.getByText('Home')).toBeVisible();
    expect(router.canGoBack()).toBe(false);
  } finally {
    await act(() => router.setTransitionMode('preload-only'));
  }
});

it('keeps the always transition default when dismissal has no options', async () => {
  const { promise, resolve } = Promise.withResolvers<string>();
  await renderRouter({
    _layout: function Layout() {
      const isOpeningSlow = usePathname() === '/slow';
      return (
        <>
          <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
          <Suspense fallback={<Text>Loading</Text>}>
            {isOpeningSlow && <WaitForSlow />}
            <Stack />
          </Suspense>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    middle: () => <Text>Middle</Text>,
    top: function Top() {
      const router = useRouter();
      return (
        <Button
          testID="dismiss-and-open-slow"
          title="Dismiss all and open Slow"
          onPress={() => {
            router.dismissAll();
            router.push('/slow');
          }}
        />
      );
    },
    slow: () => <Text>Slow</Text>,
  });

  function WaitForSlow() {
    use(promise);
    return null;
  }

  await act(() => router.setTransitionMode('always'));

  try {
    await act(() => router.push('/middle'));
    await act(() => router.push('/top'));
    expect(screen.getByTestId('dismiss-and-open-slow')).toBeVisible();

    await act(() => fireEvent.press(screen.getByTestId('dismiss-and-open-slow')));

    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.getByTestId('dismiss-and-open-slow')).toBeVisible();
    expect(screen.queryByText('Loading', { includeHiddenElements: true })).toBeNull();

    await act(() => resolve('Slow'));
    expect(screen.getByText('Slow')).toBeVisible();
    await act(() => router.back());
    expect(screen.getByText('Home')).toBeVisible();
    expect(router.canGoBack()).toBe(false);
  } finally {
    await act(() => router.setTransitionMode('preload-only'));
  }
});

it('suppresses hook dismissal inside a link preview', async () => {
  const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: function Details() {
      const router = useRouter();
      return (
        <>
          <Text>Details</Text>
          <HrefPreview href="/preview" />
          <Button
            testID="dismiss-from-details"
            title="Dismiss from Details"
            onPress={() => router.dismissAll()}
          />
        </>
      );
    },
    preview: function Preview() {
      const router = useRouter();
      return (
        <Button
          testID="dismiss-from-preview"
          title="Dismiss from preview"
          onPress={() => router.dismissAll()}
        />
      );
    },
  });

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByTestId('dismiss-from-preview')).toBeVisible();

  await act(() => fireEvent.press(screen.getByTestId('dismiss-from-preview')));

  expect(screen.getByText('Details')).toBeVisible();
  expect(consoleWarn).toHaveBeenCalledWith(
    "router.dismissAll should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'."
  );
  await act(() => fireEvent.press(screen.getByTestId('dismiss-from-details')));
  expect(screen.getByText('Home')).toBeVisible();
});

it('throws when the singleton dismisses before the first render finishes', async () => {
  await expect(
    renderRouter({
      _layout: () => <Stack />,
      index: function Home() {
        router.dismissAll();
        return <Text>Home</Text>;
      },
    })
  ).rejects.toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );
});

it('dismisses the host stack using the transition option from a DOM event', async () => {
  const { promise, resolve } = Promise.withResolvers<string>();
  await renderRouter({
    _layout: function Layout() {
      const isOpeningSlow = usePathname() === '/slow';
      return (
        <>
          <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
          <Suspense fallback={<Text>Loading</Text>}>
            {isOpeningSlow && <WaitForSlow />}
            <Stack />
          </Suspense>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    middle: () => <Text>Middle</Text>,
    details: () => <Text>Details</Text>,
    slow: () => <Text>Slow</Text>,
  });

  function WaitForSlow() {
    use(promise);
    return null;
  }

  await act(() => router.push('/middle'));
  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();

  await act(() => {
    _emitGlobalEvent({ type: '$$router_dismissAll', data: { options: { inTransition: true } } });
    router.push('/slow', { inTransition: true });
  });

  expect(screen.getByTestId('pending')).toHaveTextContent('true');
  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.queryByText('Loading', { includeHiddenElements: true })).toBeNull();

  await act(() => resolve('Slow'));
  expect(screen.getByText('Slow')).toBeVisible();
  expect(screen.queryByText('Middle', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Details', { includeHiddenElements: true })).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('dismisses the host stack when a DOM component calls useRouter().dismissAll()', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    middle: () => <Text>Middle</Text>,
    details: function Details() {
      const router = useRouter();
      return (
        <Button
          title="Dismiss all from Details"
          testID="dismiss-from-details"
          onPress={() => router.dismissAll()}
        />
      );
    },
  });

  await act(() => router.push('/middle'));
  await act(() => router.push('/details'));
  expect(screen.getByTestId('dismiss-from-details')).toBeVisible();

  const postMessage = jest.fn<void, [string]>();
  Object.defineProperties(globalThis, {
    $$EXPO_INITIAL_PROPS: { configurable: true, value: {} },
    ReactNativeWebView: { configurable: true, value: { postMessage } },
  });
  try {
    await act(() => fireEvent.press(screen.getByTestId('dismiss-from-details')));
  } finally {
    Reflect.deleteProperty(globalThis, '$$EXPO_INITIAL_PROPS');
    Reflect.deleteProperty(globalThis, 'ReactNativeWebView');
  }

  expect(postMessage).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('dismiss-from-details')).toBeVisible();
  await act(() => _emitGlobalEvent(JSON.parse(postMessage.mock.calls[0]![0])));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Middle', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('dismiss-from-details', { includeHiddenElements: true })).toBeNull();
  await act(() => router.push('/details'));
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});
