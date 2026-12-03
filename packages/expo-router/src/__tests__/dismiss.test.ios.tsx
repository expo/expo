import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { _emitGlobalEvent } from 'expo/dom/global';
import { Suspense, use, useEffect, useState } from 'react';
import { Alert, Button, Text } from 'react-native';

import { ExpoRoot } from '../ExpoRoot';
import { unstable_useIsNavigating, usePreventRemove } from '../exports';
import { usePathname, useRouter } from '../hooks';
import { router } from '../imperative-api';
import Stack from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { HrefPreview } from '../link/preview/HrefPreview';
import { getMockContext, renderRouter } from '../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
});

it('throws before the first render and dismisses after the router mounts', async () => {
  expect(() => router.dismiss()).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();

  await act(() => router.dismiss());

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Details', { includeHiddenElements: true })).toBeNull();
});

it('dismisses one visit by default and restores the previous instance of the same route', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    editor: function Editor() {
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button title="Save first draft" onPress={() => setDraft('First draft')} />
          <Button title="Save second draft" onPress={() => setDraft('Second draft')} />
        </>
      );
    },
  });

  await act(() => router.push('/editor'));
  await act(() => fireEvent.press(screen.getByText('Save first draft')));
  await act(() => router.push('/editor'));
  await act(() => fireEvent.press(screen.getByText('Save second draft')));
  expect(screen.getByText('Second draft')).toBeVisible();
  expect(screen.getByText('First draft', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.dismiss());

  expect(screen.getByText('First draft')).toBeVisible();
  expect(screen.queryByText('Second draft', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('dismisses exactly three visits from a screen using the hook', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
    review: () => <Text>Review</Text>,
    confirm: () => <Text>Confirm</Text>,
    receipt: function Receipt() {
      const router = useRouter();
      return <Button title="Dismiss three" onPress={() => router.dismiss(3)} />;
    },
  });

  await act(() => router.push('/details'));
  await act(() => router.push('/review'));
  await act(() => router.push('/confirm'));
  await act(() => router.push('/receipt'));

  await act(() => fireEvent.press(screen.getByText('Dismiss three')));

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.queryByText('Review', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Confirm', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Dismiss three', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('dismisses in the focused child stack when called from its layout', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    library: () => <Text>Library</Text>,
    'flow/_layout': function FlowLayout() {
      const router = useRouter();
      return (
        <>
          <Button title="Close step" onPress={() => router.dismiss()} />
          <Stack />
        </>
      );
    },
    'flow/index': () => <Text>Start</Text>,
    'flow/review': () => <Text>Review</Text>,
  });

  await act(() => router.push('/library'));
  await act(() => router.push('/flow'));
  await act(() => router.push('/flow/review'));
  expect(screen.getByText('Review')).toBeVisible();

  await act(() => fireEvent.press(screen.getByText('Close step')));

  expect(screen.getByText('Start')).toBeVisible();
  expect(screen.queryByText('Review', { includeHiddenElements: true })).toBeNull();

  await act(() => fireEvent.press(screen.getByText('Close step')));
  expect(screen.getByText('Library')).toBeVisible();
  expect(screen.queryByText('Start', { includeHiddenElements: true })).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('stops at the first visit of the closest stack when the count exceeds its history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'flow/_layout': () => <Stack />,
    'flow/index': () => <Text>Start</Text>,
    'flow/details': () => <Text>Details</Text>,
    'flow/review': () => <Text>Review</Text>,
  });

  await act(() => router.push('/flow'));
  await act(() => router.push('/flow/details'));
  await act(() => router.push('/flow/review'));
  expect(screen.getByText('Review')).toBeVisible();

  await act(() => router.dismiss(5));

  expect(screen.getByText('Start')).toBeVisible();
  expect(screen.queryByText('Details', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Review', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('dismisses a tab navigator as a stack entry even when the tabs have back history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    library: () => <Text>Library</Text>,
    'workspace/_layout': () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="feed" />
        <Tabs.Screen name="settings" />
      </Tabs>
    ),
    'workspace/feed': () => <Text>Workspace feed</Text>,
    'workspace/settings': function Settings() {
      const router = useRouter();
      return <Button title="Close workspace" onPress={() => router.dismiss()} />;
    },
  });

  await act(() => router.push('/library'));
  await act(() => router.push('/workspace/feed'));
  await act(() => router.navigate('/workspace/settings'));
  expect(screen.getByText('Workspace feed', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => fireEvent.press(screen.getByText('Close workspace')));

  expect(screen.getByText('Library')).toBeVisible();
  expect(screen.queryByText('Workspace feed', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Close workspace', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('dismisses a modal child stack with only one visit', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="flow" options={{ presentation: 'modal' }} />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    library: () => <Text>Library</Text>,
    'flow/_layout': () => <Stack />,
    'flow/index': () => <Text>Finish</Text>,
  });

  await act(() => router.push('/library'));
  await act(() => router.push('/flow'));
  expect(screen.getByText('Finish')).toBeVisible();

  await act(() => router.dismiss());

  expect(screen.getByText('Library')).toBeVisible();
  expect(screen.queryByText('Finish', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('leaves tab-only history intact when there is no stack to dismiss', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="index" />
        <Tabs.Screen name="settings" />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  await act(() => router.navigate('/settings'));

  await act(() => router.dismiss());

  expect(screen.getByText('Settings')).toBeVisible();
  expect(consoleError).toHaveBeenCalledWith(
    "The action 'POP' with payload {\"count\":1} was not handled by any navigator.\n\nIs there any screen to go back to?\n\nThis is a development-only warning and won't be shown in production."
  );

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('repeats the full counted dismissal after a covered editor confirms removal', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    library: () => <Text>Library</Text>,
    editor: function Editor() {
      const [dirty, setDirty] = useState(true);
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
      return <Text>Editor</Text>;
    },
    confirm: () => <Text>Confirm</Text>,
  });

  await act(() => router.push('/library'));
  await act(() => router.push('/editor'));
  await act(() => router.push('/confirm'));
  expect(screen.getByText('Confirm')).toBeVisible();

  await act(() => router.dismiss(2));

  expect(screen.getByText('Confirm')).toBeVisible();
  expect(screen.getByText('Editor', { includeHiddenElements: true })).not.toBeVisible();
  expect(alert).toHaveBeenCalledTimes(1);
  expect(alert).toHaveBeenCalledWith('Discard draft?', 'Your draft has unsaved changes.', [
    { text: 'Discard', onPress: expect.any(Function) },
  ]);

  const [discard] = alert.mock.lastCall![2]!;
  await act(() => discard!.onPress!());

  expect(screen.getByText('Library')).toBeVisible();
  expect(screen.queryByText('Editor', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Confirm', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('warns and leaves the current stack intact when the hook dismisses in a link preview', async () => {
  const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: () => (
      <>
        <Text>Details</Text>
        <HrefPreview href="/preview" />
      </>
    ),
    preview: function Preview() {
      const router = useRouter();
      return <Button title="Dismiss from preview" onPress={() => router.dismiss()} />;
    },
  });

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();

  await act(() => fireEvent.press(screen.getByText('Dismiss from preview')));

  expect(screen.getByText('Details')).toBeVisible();
  expect(consoleWarn).toHaveBeenCalledWith(
    "router.dismiss should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'."
  );

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('dismisses a visited screen while preserving a prefetched screen for its first visit', async () => {
  const mountHelp = jest.fn();
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    review: () => <Text>Review</Text>,
    confirm: () => <Text>Confirm</Text>,
    help: function Help() {
      useEffect(() => {
        mountHelp();
      }, []);
      return <Text>Help</Text>;
    },
  });

  await act(() => router.push('/review'));
  await act(() => router.push('/confirm'));
  await act(() => router.prefetch('/help'));
  expect(screen.getByText('Confirm')).toBeVisible();
  expect(mountHelp).toHaveBeenCalledTimes(1);

  await act(() => router.dismiss());

  expect(screen.getByText('Review')).toBeVisible();
  expect(screen.queryByText('Confirm', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('Help', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.push('/help'));
  expect(screen.getByText('Help')).toBeVisible();
  expect(mountHelp).toHaveBeenCalledTimes(1);

  await act(() => router.back());
  expect(screen.getByText('Review')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('dismisses only in the focused tab stack and preserves the other tab history', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="home" options={{ tabBarButtonTestID: 'home-tab' }} />
          <Tabs.Screen name="settings" options={{ tabBarButtonTestID: 'settings-tab' }} />
        </Tabs>
      ),
      'home/_layout': () => <Stack />,
      'home/index': () => <Text>Home list</Text>,
      'home/details': () => <Text>Details</Text>,
      'settings/_layout': () => <Stack />,
      'settings/index': () => <Text>Settings list</Text>,
      'settings/profile': () => <Text>Profile</Text>,
    },
    { initialUrl: '/home' }
  );

  await act(() => fireEvent.press(screen.getByTestId('settings-tab')));
  await act(() => router.push('/settings/profile'));
  expect(screen.getByText('Profile')).toBeVisible();
  await act(() => fireEvent.press(screen.getByTestId('home-tab')));
  await act(() => router.push('/home/details'));
  expect(screen.getByText('Details')).toBeVisible();

  await act(() => router.dismiss());

  expect(screen.getByText('Home list')).toBeVisible();
  expect(screen.queryByText('Details', { includeHiddenElements: true })).toBeNull();

  await act(() => router.dismiss());
  expect(screen.getByText('Home list')).toBeVisible();
  expect(consoleError).toHaveBeenCalledTimes(1);
  expect(consoleError).toHaveBeenCalledWith(
    "The action 'POP' with payload {\"count\":1} was not handled by any navigator.\n\nIs there any screen to go back to?\n\nThis is a development-only warning and won't be shown in production."
  );

  await act(() => fireEvent.press(screen.getByTestId('settings-tab')));
  expect(screen.getByText('Profile')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Settings list')).toBeVisible();
});

it('applies both dismissals queued in the same event', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
    review: () => <Text>Review</Text>,
    confirm: () => (
      <Button
        title="Dismiss twice"
        onPress={() => {
          router.dismiss();
          router.dismiss();
        }}
      />
    ),
  });

  await act(() => router.push('/details'));
  await act(() => router.push('/review'));
  await act(() => router.push('/confirm'));

  await act(() => fireEvent.press(screen.getByText('Dismiss twice')));

  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.queryByText('Review', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Dismiss twice', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('binds hook dismissal to its own root while the singleton dismisses in the newer root', async () => {
  const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const newRootContext = getMockContext({
    _layout: () => <Stack />,
    index: () => <Text>New Home</Text>,
    details: () => <Text>New Details</Text>,
  });

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Old Home</Text>,
      details: function Details() {
        const router = useRouter();
        return <Button title="Dismiss old details" onPress={() => router.dismiss()} />;
      },
    },
    {
      wrapper: function OverlappingRoots({ children }) {
        const [showNewRoot, setShowNewRoot] = useState(false);
        return (
          <>
            <Button title="Mount new root" onPress={() => setShowNewRoot(true)} />
            {children}
            {showNewRoot && <ExpoRoot context={newRootContext} location="/" />}
          </>
        );
      },
    }
  );

  await act(() => router.push('/details'));
  expect(screen.getByText('Dismiss old details')).toBeVisible();
  await act(() => fireEvent.press(screen.getByText('Mount new root')));
  expect(consoleWarn).toHaveBeenCalledTimes(2);
  expect(consoleWarn).toHaveBeenNthCalledWith(
    1,
    'Your app mounted a second time while the first instance was still running. This can happen during an Android Activity relaunch when a configuration change is not listed in `android:configChanges`. Expo Router keeps working, but the app state may reset.'
  );
  expect(consoleWarn).toHaveBeenNthCalledWith(
    2,
    'Your app mounted a second time while the first instance was still handling deep links. This can happen during an Android Activity relaunch when a configuration change is not listed in `android:configChanges`. Expo Router keeps working, but the app state may reset.'
  );
  await act(() => router.push('/details'));
  expect(screen.getByText('New Details')).toBeVisible();

  await act(() => fireEvent.press(screen.getByText('Dismiss old details')));

  expect(screen.getByText('Old Home')).toBeVisible();
  expect(screen.queryByText('Dismiss old details', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('New Details')).toBeVisible();

  await act(() => router.dismiss());
  expect(screen.getByText('New Home')).toBeVisible();
  expect(screen.queryByText('New Details', { includeHiddenElements: true })).toBeNull();
});

it('opts a counted dismissal into a transition under preload-only', async () => {
  const { promise, resolve } = Promise.withResolvers<string>();
  let waitForDraft = false;
  await renderRouter({
    _layout: function Layout() {
      const pathname = usePathname();
      return (
        <>
          <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
          <Suspense fallback={<Text>Loading draft</Text>}>
            {waitForDraft && pathname === '/editor' && <PendingDraft />}
            <Stack />
          </Suspense>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    editor: () => <Text>Editor</Text>,
    review: () => <Text>Review</Text>,
    confirm: () => <Text>Confirm</Text>,
  });

  function PendingDraft() {
    return <Text>{use(promise)}</Text>;
  }

  await act(() => router.push('/editor'));
  await act(() => router.push('/review'));
  await act(() => router.push('/confirm'));
  expect(screen.getByText('Confirm')).toBeVisible();

  waitForDraft = true;
  await act(() => router.dismiss(2, { inTransition: true }));

  expect(screen.getByTestId('pending')).toHaveTextContent('true');
  expect(screen.getByText('Confirm')).toBeVisible();
  expect(screen.queryByText('Loading draft', { includeHiddenElements: true })).toBeNull();

  await act(() => resolve('Draft ready'));
  expect(screen.getByText('Editor')).toBeVisible();
  expect(screen.getByText('Draft ready')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('shows the destination fallback when a counted dismissal omits options under preload-only', async () => {
  const { promise, resolve } = Promise.withResolvers<string>();
  let waitForDraft = false;
  await renderRouter({
    _layout: function Layout() {
      const pathname = usePathname();
      return (
        <>
          <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
          <Suspense fallback={<Text>Loading draft</Text>}>
            {waitForDraft && pathname === '/editor' && <PendingDraft />}
            <Stack />
          </Suspense>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    editor: () => <Text>Editor</Text>,
    review: () => <Text>Review</Text>,
    confirm: () => <Text>Confirm</Text>,
  });

  function PendingDraft() {
    return <Text>{use(promise)}</Text>;
  }

  await act(() => router.push('/editor'));
  await act(() => router.push('/review'));
  await act(() => router.push('/confirm'));
  expect(screen.getByText('Confirm')).toBeVisible();

  waitForDraft = true;
  await act(() => router.dismiss(2));

  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  expect(screen.getByText('Loading draft')).toBeVisible();

  await act(() => resolve('Draft ready'));
  expect(screen.getByText('Editor')).toBeVisible();
  expect(screen.getByText('Draft ready')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('opts a dismissal out of a transition under always', async () => {
  const { promise, resolve } = Promise.withResolvers<string>();
  let waitForDraft = false;
  await renderRouter({
    _layout: function Layout() {
      const pathname = usePathname();
      return (
        <>
          <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
          <Suspense fallback={<Text>Loading draft</Text>}>
            {waitForDraft && pathname === '/editor' && <PendingDraft />}
            <Stack />
          </Suspense>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    editor: () => <Text>Editor</Text>,
    confirm: () => <Text>Confirm</Text>,
  });

  function PendingDraft() {
    return <Text>{use(promise)}</Text>;
  }

  await act(() => router.setTransitionMode('always'));

  try {
    await act(() => router.push('/editor'));
    await act(() => router.push('/confirm'));
    expect(screen.getByText('Confirm')).toBeVisible();

    waitForDraft = true;
    await act(() => router.dismiss(undefined, { inTransition: false }));

    expect(screen.getByTestId('pending')).toHaveTextContent('false');
    expect(screen.getByText('Loading draft')).toBeVisible();

    await act(() => resolve('Draft ready'));
    expect(screen.getByText('Editor')).toBeVisible();
    expect(screen.getByText('Draft ready')).toBeVisible();

    await act(() => router.back());
    expect(screen.getByText('Home')).toBeVisible();
  } finally {
    await act(() => router.setTransitionMode('preload-only'));
  }
});

it('posts one counted dismissal from a DOM component outside the router root', async () => {
  const postMessage = jest.fn();
  Object.defineProperties(globalThis, {
    $$EXPO_INITIAL_PROPS: { configurable: true, value: {} },
    ReactNativeWebView: { configurable: true, value: { postMessage } },
  });

  function DomScreen() {
    const router = useRouter();
    return <Button title="Dismiss two" onPress={() => router.dismiss(2, { inTransition: true })} />;
  }

  try {
    await render(<DomScreen />);
    await act(() => fireEvent.press(screen.getByText('Dismiss two')));

    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(JSON.parse(postMessage.mock.lastCall![0])).toEqual({
      type: '$$router_dismiss',
      data: { count: 2, options: { inTransition: true } },
    });
  } finally {
    Reflect.deleteProperty(globalThis, '$$EXPO_INITIAL_PROPS');
    Reflect.deleteProperty(globalThis, 'ReactNativeWebView');
  }
});

it('honors the count and transition option of a DOM dismissal on the host', async () => {
  const { promise, resolve } = Promise.withResolvers<string>();
  let waitForDetails = false;
  await renderRouter({
    _layout: function Layout() {
      const pathname = usePathname();
      return (
        <>
          <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
          <Suspense fallback={<Text>Loading details</Text>}>
            {waitForDetails && pathname === '/details' && <PendingDetails />}
            <Stack />
          </Suspense>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
    review: () => <Text>Review</Text>,
    confirm: () => <Text>Confirm</Text>,
  });

  function PendingDetails() {
    return <Text>{use(promise)}</Text>;
  }

  await act(() => router.push('/details'));
  await act(() => router.push('/review'));
  await act(() => router.push('/confirm'));
  expect(screen.getByText('Confirm')).toBeVisible();

  waitForDetails = true;
  await act(() =>
    _emitGlobalEvent({
      type: '$$router_dismiss',
      data: { count: 2, options: { inTransition: true } },
    })
  );

  expect(screen.getByTestId('pending')).toHaveTextContent('true');
  expect(screen.getByText('Confirm')).toBeVisible();
  expect(screen.queryByText('Loading details', { includeHiddenElements: true })).toBeNull();

  await act(() => resolve('Details ready'));
  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByText('Details ready')).toBeVisible();
  expect(screen.getByTestId('pending')).toHaveTextContent('false');
  expect(screen.queryByText('Review', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Confirm', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});
