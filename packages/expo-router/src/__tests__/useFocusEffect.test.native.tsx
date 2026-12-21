import { act, fireEvent, screen } from '@testing-library/react-native';
import { createContext, StrictMode, use, useCallback, useState } from 'react';
import { Button, Text } from 'react-native';

import {
  type ErrorBoundaryProps,
  router,
  useFocusEffect,
  useNavigationContainerRef,
  useRouter,
} from '../exports';
import { Stack } from '../layouts/Stack';
import { renderRouter } from '../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('replaces a redirect screen each time it is opened', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => (
      <Button
        title="Open redirect"
        accessibilityLabel="Open redirect"
        onPress={() => router.push('/redirect')}
      />
    ),
    redirect: function RedirectScreen() {
      const router = useRouter();

      useFocusEffect(() => {
        router.replace('/second');
      });

      return <Text>Redirecting</Text>;
    },
    second: () => <Text>Second</Text>,
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Open redirect' }));

  expect(screen.getByText('Second')).toBeVisible();
  expect(screen.queryByText('Redirecting', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByRole('button', { name: 'Open redirect' })).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Open redirect' }));

  expect(screen.getByText('Second')).toBeVisible();
  expect(screen.queryByText('Redirecting', { includeHiddenElements: true })).toBeNull();
});

it('can push from the first focused route and push again on refocus in Strict Mode', async () => {
  const readiness: boolean[] = [];

  await renderRouter(
    {
      _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
      index: function Home() {
        const navigation = useNavigationContainerRef();

        useFocusEffect(
          useCallback(() => {
            readiness.push(navigation.isReady());
            router.push('/second');
          }, [navigation])
        );

        return <Text>Home</Text>;
      },
      second: function Second() {
        const [draft, setDraft] = useState('Second');
        return (
          <Button
            title={draft}
            accessibilityLabel={draft}
            onPress={() => setDraft('Second draft')}
          />
        );
      },
    },
    { wrapper: StrictMode }
  );

  expect(screen.getByRole('button', { name: 'Second' })).toBeVisible();
  expect(readiness).toEqual([true]);
  await fireEvent.press(screen.getByRole('button', { name: 'Second' }));
  expect(screen.getByRole('button', { name: 'Second draft' })).toBeVisible();

  await act(() => router.back());

  expect(screen.getByRole('button', { name: 'Second' })).toBeVisible();
  expect(readiness).toEqual([true, true]);
});

it('waits for a prefetched screen to gain focus before running its effect', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    details: function Details() {
      const [starts, setStarts] = useState(0);
      useFocusEffect(useCallback(() => setStarts((count) => count + 1), []));

      return <Text>Details starts: {starts}</Text>;
    },
  });

  await act(() => router.prefetch('/details'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Details starts: 0', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.push('/details'));

  expect(screen.getByText('Details starts: 1')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
});

it('renders a pushed screen once when it uses a focus effect', async () => {
  let renders = 0;
  const onFocus = jest.fn();

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    details: function Details() {
      renders++;
      useFocusEffect(useCallback(() => onFocus(), []));

      return <Text>Details</Text>;
    },
  });

  await act(() => router.push('/details'));

  expect(screen.getByText('Details')).toBeVisible();
  expect(onFocus).toHaveBeenCalledTimes(1);
  expect(renders).toBe(1);
});

it('runs the first focus effect without another render and forwards errors to the route boundary', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  let renders = 0;

  await renderRouter({
    index: {
      default: function Home() {
        renders++;
        useFocusEffect(
          useCallback(() => {
            throw new Error(`Focus failed on render ${renders}`);
          }, [])
        );
        return <Text>Home</Text>;
      },
      ErrorBoundary: ({ error }: ErrorBoundaryProps) => <Text>{error.message}</Text>,
    },
  });

  expect(screen.getByText('Focus failed on render 1')).toBeVisible();
});

it('keeps a memoized effect active through unrelated renders', async () => {
  const log: string[] = [];

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const [draft, setDraft] = useState('Home');

      useFocusEffect(
        useCallback(() => {
          log.push('subscribe');
          return () => {
            log.push('unsubscribe');
          };
        }, [])
      );

      return (
        <Button title={draft} accessibilityLabel={draft} onPress={() => setDraft('Home draft')} />
      );
    },
    second: () => <Text>Second</Text>,
  });

  expect(log).toEqual(['subscribe']);
  await fireEvent.press(screen.getByRole('button', { name: 'Home' }));
  expect(screen.getByRole('button', { name: 'Home draft' })).toBeVisible();
  expect(log).toEqual(['subscribe']);

  await act(() => router.push('/second'));

  expect(screen.getByText('Second')).toBeVisible();
  expect(log).toEqual(['subscribe', 'unsubscribe']);
});

it('cleans up on blur and runs once per focus on the same mounted screen', async () => {
  const log: string[] = [];

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const [draft, setDraft] = useState('Home');

      useFocusEffect(
        useCallback(() => {
          log.push('subscribe');
          return () => {
            log.push('unsubscribe');
          };
        }, [])
      );

      return (
        <Button title={draft} accessibilityLabel={draft} onPress={() => setDraft('Home draft')} />
      );
    },
    second: () => <Text>Second</Text>,
  });

  expect(log).toEqual(['subscribe']);
  await fireEvent.press(screen.getByRole('button', { name: 'Home' }));

  await act(() => router.push('/second'));

  expect(screen.getByText('Second')).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Home draft', includeHiddenElements: true })
  ).not.toBeVisible();
  expect(log).toEqual(['subscribe', 'unsubscribe']);

  await act(() => router.back());

  expect(screen.getByRole('button', { name: 'Home draft' })).toBeVisible();
  expect(log).toEqual(['subscribe', 'unsubscribe', 'subscribe']);

  await act(() => router.push('/second'));
  await act(() => router.back());

  expect(screen.getByRole('button', { name: 'Home draft' })).toBeVisible();
  expect(log).toEqual(['subscribe', 'unsubscribe', 'subscribe', 'unsubscribe', 'subscribe']);
});

it('cleans up the previous effect before running it with new dependencies while focused', async () => {
  const log: string[] = [];

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: function Home() {
      const [topic, setTopic] = useState('News');

      useFocusEffect(
        useCallback(() => {
          log.push(`subscribe ${topic}`);
          return () => {
            log.push(`unsubscribe ${topic}`);
          };
        }, [topic])
      );

      return <Button title={topic} accessibilityLabel={topic} onPress={() => setTopic('Travel')} />;
    },
    second: () => <Text>Second</Text>,
  });

  expect(log).toEqual(['subscribe News']);
  await fireEvent.press(screen.getByRole('button', { name: 'News' }));

  expect(screen.getByRole('button', { name: 'Travel' })).toBeVisible();
  expect(log).toEqual(['subscribe News', 'unsubscribe News', 'subscribe Travel']);

  await act(() => router.push('/second'));

  expect(screen.getByText('Second')).toBeVisible();
  expect(log).toEqual([
    'subscribe News',
    'unsubscribe News',
    'subscribe Travel',
    'unsubscribe Travel',
  ]);
});

it('uses the latest dependencies on refocus after they change while blurred', async () => {
  const Topic = createContext('News');
  const log: string[] = [];

  await renderRouter({
    _layout: function Layout() {
      const [topic, setTopic] = useState('News');
      return (
        <Topic value={topic}>
          <Button
            title="Switch to Travel"
            accessibilityLabel="Switch to Travel"
            onPress={() => setTopic('Travel')}
          />
          <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />
        </Topic>
      );
    },
    index: function Home() {
      const topic = use(Topic);

      useFocusEffect(
        useCallback(() => {
          log.push(`subscribe ${topic}`);
          return () => {
            log.push(`unsubscribe ${topic}`);
          };
        }, [topic])
      );

      return <Text>Topic: {topic}</Text>;
    },
    second: () => <Text>Second</Text>,
  });

  expect(screen.getByText('Topic: News')).toBeVisible();
  expect(log).toEqual(['subscribe News']);
  await act(() => router.push('/second'));
  await fireEvent.press(screen.getByRole('button', { name: 'Switch to Travel' }));

  expect(screen.getByText('Second')).toBeVisible();
  expect(screen.getByText('Topic: Travel', { includeHiddenElements: true })).not.toBeVisible();
  expect(log).toEqual(['subscribe News', 'unsubscribe News']);

  await act(() => router.back());

  expect(screen.getByText('Topic: Travel')).toBeVisible();
  expect(log).toEqual(['subscribe News', 'unsubscribe News', 'subscribe Travel']);
});

it('cleans up a focused consumer on unmount and removes its focus listener', async () => {
  const ShowSubscription = createContext(true);
  const log: string[] = [];

  function Subscription() {
    useFocusEffect(
      useCallback(() => {
        log.push('subscribe');
        return () => {
          log.push('unsubscribe');
        };
      }, [])
    );

    return <Text>Subscription</Text>;
  }

  await renderRouter({
    _layout: function Layout() {
      const [showSubscription, setShowSubscription] = useState(true);
      return (
        <ShowSubscription value={showSubscription}>
          <Button
            title="Remove subscription"
            accessibilityLabel="Remove subscription"
            onPress={() => setShowSubscription(false)}
          />
          <Button
            title="Restore subscription"
            accessibilityLabel="Restore subscription"
            onPress={() => setShowSubscription(true)}
          />
          <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />
        </ShowSubscription>
      );
    },
    index: function Home() {
      const showSubscription = use(ShowSubscription);
      return (
        <>
          <Text>Home</Text>
          {showSubscription && <Subscription />}
        </>
      );
    },
    second: () => <Text>Second</Text>,
  });

  expect(screen.getByText('Subscription')).toBeVisible();
  expect(log).toEqual(['subscribe']);
  await fireEvent.press(screen.getByRole('button', { name: 'Remove subscription' }));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Subscription', { includeHiddenElements: true })).toBeNull();
  expect(log).toEqual(['subscribe', 'unsubscribe']);

  await act(() => router.push('/second'));
  expect(screen.getByText('Second')).toBeVisible();
  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Subscription', { includeHiddenElements: true })).toBeNull();
  expect(log).toEqual(['subscribe', 'unsubscribe']);

  await fireEvent.press(screen.getByRole('button', { name: 'Restore subscription' }));
  expect(screen.getByText('Subscription')).toBeVisible();
  expect(log).toEqual(['subscribe', 'unsubscribe', 'subscribe']);
});

it('does not repeat cleanup when a blurred consumer unmounts', async () => {
  const ShowSubscription = createContext(true);
  const log: string[] = [];

  function Subscription() {
    useFocusEffect(
      useCallback(() => {
        log.push('subscribe');
        return () => {
          log.push('unsubscribe');
        };
      }, [])
    );

    return <Text>Subscription</Text>;
  }

  await renderRouter({
    _layout: function Layout() {
      const [showSubscription, setShowSubscription] = useState(true);
      return (
        <ShowSubscription value={showSubscription}>
          <Button
            title="Remove subscription"
            accessibilityLabel="Remove subscription"
            onPress={() => setShowSubscription(false)}
          />
          <Button
            title="Restore subscription"
            accessibilityLabel="Restore subscription"
            onPress={() => setShowSubscription(true)}
          />
          <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />
        </ShowSubscription>
      );
    },
    index: function Home() {
      const showSubscription = use(ShowSubscription);
      return (
        <>
          <Text>Home</Text>
          {showSubscription && <Subscription />}
        </>
      );
    },
    second: () => <Text>Second</Text>,
  });

  expect(log).toEqual(['subscribe']);
  await act(() => router.push('/second'));

  expect(screen.getByText('Second')).toBeVisible();
  expect(screen.getByText('Subscription', { includeHiddenElements: true })).not.toBeVisible();
  expect(log).toEqual(['subscribe', 'unsubscribe']);

  await fireEvent.press(screen.getByRole('button', { name: 'Remove subscription' }));

  expect(screen.queryByText('Subscription', { includeHiddenElements: true })).toBeNull();
  expect(log).toEqual(['subscribe', 'unsubscribe']);

  await fireEvent.press(screen.getByRole('button', { name: 'Restore subscription' }));

  expect(screen.getByText('Subscription', { includeHiddenElements: true })).not.toBeVisible();
  expect(log).toEqual(['subscribe', 'unsubscribe']);

  await act(() => router.back());

  expect(screen.getByText('Subscription')).toBeVisible();
  expect(log).toEqual(['subscribe', 'unsubscribe', 'subscribe']);
});

it('follows the focus of a parent stack and cleans up when the child is popped', async () => {
  const log: string[] = [];

  await renderRouter(
    {
      _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
      'catalog/_layout': () => (
        <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />
      ),
      'catalog/index': () => <Text>Catalog</Text>,
      'catalog/item': function Item() {
        useFocusEffect(
          useCallback(() => {
            log.push('subscribe Item');
            return () => {
              log.push('unsubscribe Item');
            };
          }, [])
        );

        return <Text>Item</Text>;
      },
      settings: () => <Text>Settings</Text>,
    },
    { initialUrl: '/catalog' }
  );

  expect(screen.getByText('Catalog')).toBeVisible();
  await act(() => router.push('/catalog/item'));

  expect(screen.getByText('Item')).toBeVisible();
  expect(log).toEqual(['subscribe Item']);

  await act(() => router.push('/settings'));

  expect(screen.getByText('Settings')).toBeVisible();
  expect(screen.getByText('Item', { includeHiddenElements: true })).not.toBeVisible();
  expect(log).toEqual(['subscribe Item', 'unsubscribe Item']);

  await act(() => router.back());

  expect(screen.getByText('Item')).toBeVisible();
  expect(log).toEqual(['subscribe Item', 'unsubscribe Item', 'subscribe Item']);

  await act(() => router.back());

  expect(screen.getByText('Catalog')).toBeVisible();
  expect(screen.queryByText('Item', { includeHiddenElements: true })).toBeNull();
  expect(log).toEqual(['subscribe Item', 'unsubscribe Item', 'subscribe Item', 'unsubscribe Item']);
});

it('reports a second argument and still runs the callback', async () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  const onFocus = jest.fn();
  const message =
    "You passed a second argument to 'useFocusEffect', but it only accepts one argument. " +
    "If you want to pass a dependency array, you can use 'React.useCallback':\n\n" +
    'useFocusEffect(\n' +
    '  React.useCallback(() => {\n' +
    '    // Your code here\n' +
    '  }, [depA, depB])\n' +
    ');\n\n' +
    'See usage guide: https://docs.expo.dev/router/reference/focus-handling/#pass-dependencies-to-usefocuseffect';

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: function Home() {
      useFocusEffect(
        useCallback(() => {
          onFocus('Home');
        }, [])
      );
      return <Text>Home</Text>;
    },
    second: function Second() {
      const onSecondFocus = useCallback(() => {
        onFocus('Second');
      }, []);
      // @ts-expect-error useFocusEffect accepts no dependency array.
      useFocusEffect(onSecondFocus, []);

      return <Text>Second</Text>;
    },
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(onFocus.mock.calls).toEqual([['Home']]);
  expect(error).not.toHaveBeenCalled();

  await act(() => router.push('/second'));

  expect(screen.getByText('Second')).toBeVisible();
  expect(onFocus.mock.calls).toEqual([['Home'], ['Second']]);
  expect(error).toHaveBeenCalledTimes(1);
  expect(error).toHaveBeenCalledWith(message);
});

it('reports a null cleanup once per focus', async () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  const message =
    'An effect function must not return anything besides a function, which is used for clean-up.' +
    " You returned 'null'. If your effect does not require clean-up, return 'undefined' (or nothing).";

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: function Home() {
      // @ts-expect-error null is not a valid effect return value.
      useFocusEffect(useCallback(() => null, []));
      return <Text>Home</Text>;
    },
    second: () => <Text>Second</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(error).toHaveBeenCalledTimes(1);
  expect(error).toHaveBeenCalledWith(message);

  await act(() => router.push('/second'));

  expect(screen.getByText('Second')).toBeVisible();
  expect(error).toHaveBeenCalledTimes(1);

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
  expect(error).toHaveBeenCalledTimes(2);
  expect(error).toHaveBeenLastCalledWith(message);
});

it('reports an async effect once per focus', async () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  const message =
    'An effect function must not return anything besides a function, which is used for clean-up.' +
    "\n\nIt looks like you wrote 'useFocusEffect(async () => ...)' or returned a Promise. " +
    'Instead, write the async function inside your effect and call it immediately:\n\n' +
    'useFocusEffect(\n' +
    '  React.useCallback(() => {\n' +
    '    async function fetchData() {\n' +
    '      // You can await here\n' +
    '      const response = await MyAPI.getData(someId);\n' +
    '      // ...\n' +
    '    }\n\n' +
    '    fetchData();\n' +
    '  }, [someId])\n' +
    ');\n\n' +
    'See usage guide: https://docs.expo.dev/router/reference/focus-handling/';

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: function Home() {
      // @ts-expect-error Async effects return a Promise instead of a cleanup function.
      useFocusEffect(useCallback(async () => {}, []));
      return <Text>Home</Text>;
    },
    second: () => <Text>Second</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(error).toHaveBeenCalledTimes(1);
  expect(error).toHaveBeenCalledWith(message);

  await act(() => router.push('/second'));

  expect(screen.getByText('Second')).toBeVisible();
  expect(error).toHaveBeenCalledTimes(1);

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
  expect(error).toHaveBeenCalledTimes(2);
  expect(error).toHaveBeenLastCalledWith(message);
});

it('reports an object cleanup once per focus', async () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  const message =
    'An effect function must not return anything besides a function, which is used for clean-up.' +
    ' You returned \'{"id":42}\'.';

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: function Home() {
      // @ts-expect-error An object is not a valid effect return value.
      useFocusEffect(useCallback(() => ({ id: 42 }), []));
      return <Text>Home</Text>;
    },
    second: () => <Text>Second</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(error).toHaveBeenCalledTimes(1);
  expect(error).toHaveBeenCalledWith(message);

  await act(() => router.push('/second'));

  expect(screen.getByText('Second')).toBeVisible();
  expect(error).toHaveBeenCalledTimes(1);

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
  expect(error).toHaveBeenCalledTimes(2);
  expect(error).toHaveBeenLastCalledWith(message);
});
