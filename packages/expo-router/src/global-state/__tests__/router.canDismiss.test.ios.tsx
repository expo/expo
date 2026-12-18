import { act, fireEvent, screen } from '@testing-library/react-native';
import { act as reactAct, use, useEffect, useState, type PropsWithChildren } from 'react';
import { Button, Text, View } from 'react-native';

import { router, useCanDismiss, useRouter } from '../../exports';
import { Drawer } from '../../layouts/Drawer';
import Stack from '../../layouts/Stack';
import Tabs from '../../layouts/Tabs';
import { HrefPreview } from '../../link/preview/HrefPreview';
import { renderRouter } from '../../testing-library';

jest.mock('react-native-drawer-layout', () => {
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  const actual: typeof import('react-native-drawer-layout') = jest.requireActual(
    'react-native-drawer-layout'
  );
  return {
    ...actual,
    Drawer: ({ children }: PropsWithChildren) => <View>{children}</View>,
  };
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('reads history in the implicit stack after an unanchored entry', async () => {
  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      detail: () => <Text>Detail</Text>,
    },
    { initialUrl: '/detail' }
  );

  expect(screen.getByText('Detail')).toBeVisible();
  expect(router.canDismiss()).toBe(false);

  await act(() => router.push('/'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canDismiss()).toBe(true);

  await act(() => router.dismiss());

  expect(screen.getByText('Detail')).toBeVisible();
  expect(router.canDismiss()).toBe(false);
});

it('reads pushed history without changing it', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [marker, setMarker] = useState('home');
      return <Button testID={marker} title="Mark Home" onPress={() => setMarker('marked-home')} />;
    },
    detail: () => <Text>Detail</Text>,
  });

  await fireEvent.press(screen.getByTestId('home'));
  await act(() => router.push('/detail'));

  expect(router.canDismiss()).toBe(true);
  expect(screen.getByText('Detail')).toBeVisible();

  await act(() => router.dismiss());

  expect(screen.getByTestId('marked-home')).toBeVisible();
  expect(router.canDismiss()).toBe(false);
});

it('counts repeated visits to the same route', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [marker, setMarker] = useState('home');
      return <Button testID={marker} title="Mark Home" onPress={() => setMarker('marked-home')} />;
    },
  });

  await fireEvent.press(screen.getByTestId('home'));
  await act(() => router.push('/'));
  await act(() => router.push('/'));

  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canDismiss()).toBe(true);

  await act(() => router.dismiss());

  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canDismiss()).toBe(true);

  await act(() => router.dismiss());

  expect(screen.getByTestId('marked-home')).toBeVisible();
  expect(router.canDismiss()).toBe(false);
});

it('reads changed history through a previously captured hook method', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [guard, setGuard] = useState(true);
      return (
        <View style={{ flex: 1 }}>
          <Button title="Remove Home" onPress={() => setGuard(false)} />
          <Stack>
            <Stack.Protected guard={guard}>
              <Stack.Screen name="index" />
            </Stack.Protected>
            <Stack.Screen name="detail" />
          </Stack>
        </View>
      );
    },
    index: () => <Text>Home</Text>,
    detail: function Detail() {
      const { canDismiss } = useRouter();
      const [readCanDismiss] = useState(() => canDismiss);
      const [marker, setMarker] = useState('Detail');
      const [answer, setAnswer] = useState('Unread');
      return (
        <View>
          <Button title={marker} onPress={() => setMarker('Marked Detail')} />
          <Button title="Read canDismiss" onPress={() => setAnswer(String(readCanDismiss()))} />
          <Text>{answer}</Text>
        </View>
      );
    },
  });

  await act(() => router.push('/detail'));
  await fireEvent.press(screen.getByRole('button', { name: 'Detail' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Read canDismiss' }));
  expect(screen.getByText('true')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Remove Home' }));

  expect(screen.getByRole('button', { name: 'Marked Detail' })).toBeVisible();
  expect(screen.queryByText('Home', { includeHiddenElements: true })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Read canDismiss' }));
  expect(screen.getByText('false')).toBeVisible();
});

it('reads committed history while a push is queued', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [answer, setAnswer] = useState('Unread');
      return (
        <View>
          <Button
            title="Open Detail"
            onPress={() => {
              router.push('/detail');
              setAnswer(String(router.canDismiss()));
            }}
          />
          <Text>Before push committed: {answer}</Text>
        </View>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Open Detail' }));

  expect(screen.getByText('Detail')).toBeVisible();
  expect(router.canDismiss()).toBe(true);
  await act(() => router.dismiss());
  expect(screen.getByText('Before push committed: false')).toBeVisible();
});

it('reads committed history while a transition push suspends', async () => {
  let resolve!: (value: string) => void;
  const pending = new Promise<string>((done) => {
    resolve = done;
  });
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    slow: function Slow() {
      return <Text>{use(pending)}</Text>;
    },
  });

  const transition = reactAct(() => router.push('/slow', { inTransition: true }));

  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canDismiss()).toBe(false);

  await act(() => resolve('Slow'));
  await transition;

  expect(screen.getByText('Slow')).toBeVisible();
  expect(router.canDismiss()).toBe(true);
});

// TODO: `canGoBack` and `canDismiss` read the current history in a mount effect.
it.skip("reads pushed history in the pushed screen's mount effect", async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    detail: function Detail() {
      const { canDismiss } = useRouter();
      const [readOnMount] = useState(() => canDismiss);
      const dismissible = useCanDismiss();
      const [effectAnswer, setEffectAnswer] = useState('Unread');
      const [handlerAnswer, setHandlerAnswer] = useState('Unread');

      useEffect(() => {
        setEffectAnswer(String(readOnMount()));
      }, [readOnMount]);

      return (
        <View>
          <Text>Render hook: {String(dismissible)}</Text>
          <Text testID="mount-effect">Mount effect: {effectAnswer}</Text>
          <Button title="Read canDismiss" onPress={() => setHandlerAnswer(String(canDismiss()))} />
          <Text>Event handler: {handlerAnswer}</Text>
        </View>
      );
    },
  });

  await act(() => router.push('/detail'));
  await fireEvent.press(screen.getByRole('button', { name: 'Read canDismiss' }));

  expect(screen.getByText('Render hook: true')).toBeVisible();
  expect(screen.getByText('Event handler: true')).toBeVisible();
  expect(screen.getByTestId('mount-effect')).toHaveTextContent('Mount effect: true');
});

it('excludes prefetched screens from history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    detail: () => <Text>Detail</Text>,
  });

  await act(() => router.prefetch('/detail'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Detail', { includeHiddenElements: true })).not.toBeVisible();
  expect(router.canDismiss()).toBe(false);

  await act(() => router.push('/detail'));

  expect(screen.getByText('Detail')).toBeVisible();
  expect(router.canDismiss()).toBe(true);
});

it('follows the focused child stack when a sibling is prefetched', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'flow/_layout': () => <Stack />,
      'flow/index': () => <Text>Flow Home</Text>,
      'flow/detail': () => <Text>Flow Detail</Text>,
      spare: () => <Text>Spare</Text>,
    },
    { initialUrl: '/flow' }
  );

  await act(() => router.push('/flow/detail'));
  await act(() => router.prefetch('/spare'));

  expect(screen.getByText('Flow Detail')).toBeVisible();
  expect(screen.getByText('Spare', { includeHiddenElements: true })).not.toBeVisible();
  expect(router.canDismiss()).toBe(true);

  await act(() => router.dismiss());

  expect(screen.getByText('Flow Home')).toBeVisible();
  expect(router.canDismiss()).toBe(false);
});

it('finds a poppable stack deep in the focused branch', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="outer" />
          <Tabs.Screen name="other" />
        </Tabs>
      ),
      'outer/_layout': () => <Stack />,
      'outer/inner/_layout': () => (
        <Tabs>
          <Tabs.Screen name="a" />
          <Tabs.Screen name="b" />
        </Tabs>
      ),
      'outer/inner/a/_layout': () => <Stack />,
      'outer/inner/a/index': () => <Text>A Home</Text>,
      'outer/inner/a/detail': () => <Text>A Detail</Text>,
      'outer/inner/b': () => <Text>B Home</Text>,
      other: () => <Text>Other</Text>,
    },
    { initialUrl: '/outer/inner/a' }
  );

  await act(() => router.push('/outer/inner/a/detail'));
  expect(screen.getByText('A Detail')).toBeVisible();
  expect(router.canDismiss()).toBe(true);

  await act(() => router.dismiss());
  expect(screen.getByText('A Home')).toBeVisible();
  expect(router.canDismiss()).toBe(false);
});

it('finds ancestor history from a singleton child stack', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'flow/_layout': () => <Stack />,
    'flow/index': () => <Text>Flow Home</Text>,
  });

  await act(() => router.push('/flow'));
  expect(screen.getByText('Flow Home')).toBeVisible();
  expect(router.canDismiss()).toBe(true);

  await act(() => router.dismiss());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canDismiss()).toBe(false);
});

it('finds ancestor stack history above the focused tab', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [marker, setMarker] = useState('home');
      return <Button testID={marker} title="Mark Home" onPress={() => setMarker('marked-home')} />;
    },
    'flow/_layout': () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="a" />
        <Tabs.Screen name="b" />
      </Tabs>
    ),
    'flow/a': () => <Text>A Home</Text>,
    'flow/b': () => <Text>B Home</Text>,
  });

  await fireEvent.press(screen.getByTestId('home'));
  await act(() => router.push('/flow/a'));
  expect(screen.getByText('A Home')).toBeVisible();
  await act(() => router.navigate('/flow/b'));
  expect(screen.getByText('B Home')).toBeVisible();
  expect(router.canDismiss()).toBe(true);

  await act(() => router.dismiss());
  expect(screen.getByTestId('marked-home')).toBeVisible();
  expect(router.canDismiss()).toBe(false);
});

it('ignores a stack in an inactive tab', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="a" />
          <Tabs.Screen name="b" />
        </Tabs>
      ),
      'a/_layout': () => <Stack />,
      'a/index': () => <Text>A Home</Text>,
      'a/detail': function Detail() {
        const [marker, setMarker] = useState('a-detail');
        return (
          <Button
            testID={marker}
            title="Mark A Detail"
            onPress={() => setMarker('marked-a-detail')}
          />
        );
      },
      'b/_layout': () => <Stack />,
      'b/index': () => <Text>B Home</Text>,
    },
    { initialUrl: '/a' }
  );

  await act(() => router.push('/a/detail'));
  await fireEvent.press(screen.getByTestId('a-detail'));
  await act(() => router.navigate('/b'));

  expect(screen.getByText('B Home')).toBeVisible();
  expect(screen.getByTestId('marked-a-detail', { includeHiddenElements: true })).not.toBeVisible();
  expect(router.canDismiss()).toBe(false);

  await act(() => router.back());
  expect(screen.getByTestId('marked-a-detail')).toBeVisible();
  expect(router.canDismiss()).toBe(true);
});

it('answers for the focused route when an inactive screen calls the hook router', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="a" />
          <Tabs.Screen name="b" />
        </Tabs>
      ),
      'a/_layout': () => <Stack />,
      'a/index': () => <Text>A Home</Text>,
      'a/detail': function Detail() {
        const { canDismiss } = useRouter();
        const [answer, setAnswer] = useState('Unread');
        return (
          <View>
            <Button
              testID="probe-a"
              title="Read from A Detail"
              onPress={() => setAnswer(String(canDismiss()))}
            />
            <Text>A Detail: {answer}</Text>
          </View>
        );
      },
      b: function B() {
        const { canDismiss } = useRouter();
        const [answer, setAnswer] = useState('Unread');
        return (
          <View>
            <Button
              testID="probe-b"
              title="Read from B"
              onPress={() => setAnswer(String(canDismiss()))}
            />
            <Text>B Home: {answer}</Text>
          </View>
        );
      },
    },
    { initialUrl: '/a' }
  );

  await act(() => router.push('/a/detail'));
  await act(() => router.navigate('/b'));

  expect(screen.getByText('B Home: Unread')).toBeVisible();
  await fireEvent.press(screen.getByTestId('probe-a', { includeHiddenElements: true }));
  expect(screen.getByText('A Detail: false', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('A Detail: false')).toBeVisible();
  await fireEvent.press(screen.getByTestId('probe-b', { includeHiddenElements: true }));
  expect(screen.getByText('B Home: true', { includeHiddenElements: true })).not.toBeVisible();
});

it('excludes tab Back history from both entry points', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="a" />
          <Tabs.Screen name="b" />
        </Tabs>
      ),
      a: () => <Text>A Home</Text>,
      b: function B() {
        const { canDismiss } = useRouter();
        const [answer, setAnswer] = useState('Unread');
        return (
          <View>
            <Button title="Read canDismiss" onPress={() => setAnswer(String(canDismiss()))} />
            <Text>B Home: {answer}</Text>
          </View>
        );
      },
    },
    { initialUrl: '/a' }
  );

  await act(() => router.navigate('/b'));

  expect(screen.getByText('B Home: Unread')).toBeVisible();
  expect(router.canDismiss()).toBe(false);
  await fireEvent.press(screen.getByRole('button', { name: 'Read canDismiss' }));
  expect(screen.getByText('B Home: false')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('A Home')).toBeVisible();
});

it('excludes tab Back history from an anchored entry', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'a' },
        default: () => (
          <Tabs backBehavior="initialRoute">
            <Tabs.Screen name="a" />
            <Tabs.Screen name="b" />
          </Tabs>
        ),
      },
      a: () => <Text>A Home</Text>,
      b: () => <Text>B Home</Text>,
    },
    { initialUrl: '/b' }
  );

  expect(screen.getByText('B Home')).toBeVisible();
  expect(router.canDismiss()).toBe(false);

  await act(() => router.back());
  expect(screen.getByText('A Home')).toBeVisible();
});

it('excludes drawer Back history', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Drawer backBehavior="initialRoute">
          <Drawer.Screen name="index" />
          <Drawer.Screen name="second" />
        </Drawer>
      ),
      index: () => <Text>Home</Text>,
      second: () => <Text>Second</Text>,
    },
    { initialUrl: '/second' }
  );

  expect(screen.getByText('Second')).toBeVisible();
  expect(router.canDismiss()).toBe(false);

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('counts the stack anchor at an initial deep link', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'a' },
        default: () => <Stack />,
      },
      a: () => <Text>A Home</Text>,
      b: () => <Text>B Detail</Text>,
    },
    { initialUrl: '/b' }
  );

  expect(screen.getByText('B Detail')).toBeVisible();
  expect(router.canDismiss()).toBe(true);

  await act(() => router.dismiss());
  expect(screen.getByText('A Home')).toBeVisible();
  expect(router.canDismiss()).toBe(false);
});

it('counts the built-in unmatched screen above the app', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  await act(() => router.push('/missing'));

  expect(screen.getByTestId('expo-router-unmatched')).toBeVisible();
  expect(router.canDismiss()).toBe(true);

  await act(() => router.dismiss());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canDismiss()).toBe(false);
});

it('warns once for a render-time read and stays silent for an event-handler read', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const { canDismiss } = useRouter();
      const [answer, setAnswer] = useState('Unread');
      return (
        <View>
          <Button title="Read canDismiss" onPress={() => setAnswer(String(canDismiss()))} />
          <Text>Home: {answer}</Text>
        </View>
      );
    },
    detail: function Detail() {
      useRouter().canDismiss();
      const [marker, setMarker] = useState('detail');
      return (
        <Button testID={marker} title="Mark Detail" onPress={() => setMarker('marked-detail')} />
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Read canDismiss' }));
  expect(screen.getByText('Home: false')).toBeVisible();
  expect(warn).not.toHaveBeenCalled();

  await act(() => router.push('/detail'));
  expect(screen.getByTestId('detail')).toBeVisible();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    'router.canDismiss() was called during render, which can return a stale value. Use the useCanDismiss() hook to read it during render, or call router.canDismiss() in an effect or event handler.'
  );

  await fireEvent.press(screen.getByTestId('detail'));
  expect(screen.getByTestId('marked-detail')).toBeVisible();
  expect(warn).toHaveBeenCalledTimes(1);
});

it('returns false in a preview and warns only outside production', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    host: () => (
      <View>
        <Text>Host</Text>
        <HrefPreview href="/target" />
      </View>
    ),
    target: function Target() {
      const { canDismiss } = useRouter();
      const [answer, setAnswer] = useState('Unread');
      return (
        <View>
          <Button title="Read in preview" onPress={() => setAnswer(String(canDismiss()))} />
          <Text>Preview: {answer}</Text>
        </View>
      );
    },
  });

  await act(() => router.push('/host'));
  expect(screen.getByText('Host')).toBeVisible();
  expect(screen.getByText('Preview: Unread')).toBeVisible();
  expect(router.canDismiss()).toBe(true);

  const environment = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    await fireEvent.press(screen.getByRole('button', { name: 'Read in preview' }));
  } finally {
    process.env.NODE_ENV = environment;
  }

  expect(screen.getByText('Preview: false')).toBeVisible();
  expect(warn).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole('button', { name: 'Read in preview' }));
  expect(screen.getByText('Preview: false')).toBeVisible();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    "router.canDismiss should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'."
  );
  expect(screen.getByText('Host')).toBeVisible();
  expect(router.canDismiss()).toBe(true);
});

it('throws before binding and after unmounting the public router', async () => {
  expect(() => router.canDismiss()).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );

  const root = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    detail: () => <Text>Detail</Text>,
  });

  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(router.canDismiss()).toBe(true);

  await root.unmount();

  expect(() => router.canDismiss()).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );
});

it('keeps reading the newer root after the older root unmounts', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const oldRoot = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Old Home</Text>,
  });
  const newRoot = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>New Home</Text>,
    detail: () => <Text>New Detail</Text>,
  });
  expect(warn).toHaveBeenCalledTimes(2);
  expect(warn).toHaveBeenCalledWith(
    'Your app mounted a second time while the first instance was still running. This can happen during an Android Activity relaunch when a configuration change is not listed in `android:configChanges`. Expo Router keeps working, but the app state may reset.'
  );
  expect(warn).toHaveBeenCalledWith(
    'Your app mounted a second time while the first instance was still handling deep links. This can happen during an Android Activity relaunch when a configuration change is not listed in `android:configChanges`. Expo Router keeps working, but the app state may reset.'
  );
  await act(() => router.push('/detail'));

  expect(newRoot.getByText('New Detail')).toBeVisible();
  expect(router.canDismiss()).toBe(true);
  await oldRoot.unmount();

  expect(newRoot.getByText('New Detail')).toBeVisible();
  expect(router.canDismiss()).toBe(true);

  await act(() => router.dismiss());
  expect(newRoot.getByText('New Home')).toBeVisible();
  expect(router.canDismiss()).toBe(false);
});
