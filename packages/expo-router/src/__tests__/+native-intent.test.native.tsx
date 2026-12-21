import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as ExpoLinking from 'expo-linking';
import { StrictMode, useState } from 'react';
import { Button, DeviceEventEmitter, Linking, Text } from 'react-native';

import { ExpoRoot } from '../ExpoRoot';
import { useLocalSearchParams, useRouter } from '../hooks';
import { router } from '../imperative-api';
import Stack from '../layouts/Stack';
import { getMockContext, renderRouter } from '../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('rewrites a cold native URL before opening the first screen', async () => {
  jest.spyOn(ExpoLinking, 'getLinkingURL').mockReturnValue('yourscheme://provider/42?ref=email');
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue('yourscheme://provider/42?ref=email');
  const redirectSystemPath = jest.fn(() => '/users/42?ref=email');

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      'provider/[id]': () => <Text>Provider</Text>,
      'users/[id]': function User() {
        const { id, ref } = useLocalSearchParams();
        const router = useRouter();
        return (
          <>
            <Text>{`User ${id} from ${ref}`}</Text>
            <Button
              title="Open provider"
              accessibilityLabel="Open provider"
              onPress={() => router.push('/provider/42')}
            />
          </>
        );
      },
      '+native-intent': { redirectSystemPath },
    },
    { initialUrl: null, wrapper: StrictMode }
  );

  expect(redirectSystemPath).toHaveBeenCalledWith({
    path: 'yourscheme://provider/42?ref=email',
    initial: true,
  });
  expect(redirectSystemPath).toHaveBeenCalledTimes(1);
  expect(screen.getByText('User 42 from email')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await fireEvent.press(screen.getByRole('button', { name: 'Open provider' }));
  expect(screen.getByText('Provider')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('User 42 from email')).toBeVisible();
  expect(redirectSystemPath).toHaveBeenCalledTimes(1);
});

it('loads redirectSystemPath from a +native-intent.tsx file', async () => {
  const fixture = getMockContext(`${__dirname}/fixtures/native-intent`);
  const routes = getMockContext({
    index: () => <Text>Home</Text>,
    old: () => <Text>Old</Text>,
  });
  // Keep the fixture's file extension when adding the in-memory routes.
  const context = Object.assign((key: string) => routes(key) ?? fixture(key), {
    ...routes,
    keys: () => [...routes.keys(), ...fixture.keys()],
  });

  await render(<ExpoRoot context={context} location="/old" />);

  expect(screen.getByText('Home')).toBeVisible();
});

it('uses a +native-intent override when rendering an app directory', async () => {
  await renderRouter(
    {
      appDir: './src/testing-library/__tests__/fixtures/app',
      overrides: {
        old: () => <Text>Old</Text>,
        '+native-intent': { redirectSystemPath: () => '/nested/details' },
      },
    },
    { initialUrl: '/old' }
  );

  expect(screen.getByText('Fixture details')).toBeVisible();
});

it('keeps a ./+native-intent.tsx override key when the app directory has no +native-intent file', () => {
  const nativeIntent = { redirectSystemPath: () => '/nested/details' };
  const context = getMockContext({
    appDir: './src/testing-library/__tests__/fixtures/app',
    overrides: { './+native-intent.tsx': nativeIntent },
  });

  expect(context.keys()).toEqual(['./+native-intent.tsx', 'index', 'nested/details']);
  expect(context('./+native-intent.tsx')).toBe(nativeIntent);
});

it('prefers a +native-intent override over the app directory +native-intent.tsx file', async () => {
  await renderRouter(
    {
      appDir: './src/__tests__/fixtures/native-intent',
      overrides: {
        index: () => <Text>Home</Text>,
        old: () => <Text>Old</Text>,
        new: () => <Text>New</Text>,
        '+native-intent': { redirectSystemPath: () => '/new' },
      },
    },
    { initialUrl: '/old' }
  );

  expect(screen.getByText('New')).toBeVisible();
});

it('loads the app directory +native-intent.tsx file when overrides add routes', async () => {
  await renderRouter(
    {
      appDir: './src/__tests__/fixtures/native-intent',
      overrides: {
        index: () => <Text>Home</Text>,
        old: () => <Text>Old</Text>,
      },
    },
    { initialUrl: '/old' }
  );

  expect(screen.getByText('Home')).toBeVisible();
});

it('prefers a ./+native-intent.js override over the app directory +native-intent.tsx file', async () => {
  await renderRouter(
    {
      appDir: './src/__tests__/fixtures/native-intent',
      overrides: {
        index: () => <Text>Home</Text>,
        old: () => <Text>Old</Text>,
        new: () => <Text>New</Text>,
        './+native-intent.js': { redirectSystemPath: () => '/new' },
      },
    },
    { initialUrl: '/old' }
  );

  expect(screen.getByText('New')).toBeVisible();
});

it('waits for an async cold rewrite before showing a route', async () => {
  const { promise, resolve } = Promise.withResolvers<string>();
  const redirectSystemPath = jest.fn(() => promise);

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      old: () => <Text>Old</Text>,
      new: () => <Text>New</Text>,
      '+native-intent': { redirectSystemPath },
    },
    { initialUrl: '/old' }
  );

  expect(redirectSystemPath).toHaveBeenCalledWith({ path: '/old', initial: true });
  expect(screen.queryByText('Home', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('Old', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('New', { includeHiddenElements: true })).toBeNull();

  await act(() => resolve('/new'));
  expect(screen.getByText('New')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await act(() => router.push('/old'));
  expect(screen.getByText('Old')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('New')).toBeVisible();
  expect(redirectSystemPath).toHaveBeenCalledTimes(1);
});

it('passes the root URL to the rewrite on launch without a link', async () => {
  jest.spyOn(ExpoLinking, 'getLinkingURL').mockReturnValue(null);
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  const redirectSystemPath = jest.fn(() => '/welcome');

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      welcome: () => <Text>Welcome</Text>,
      '+native-intent': { redirectSystemPath },
    },
    { initialUrl: null }
  );

  expect(redirectSystemPath).toHaveBeenCalledWith({ path: 'yourscheme:///', initial: true });
  expect(screen.getByText('Welcome')).toBeVisible();

  await act(() => router.push('/'));
  expect(screen.getByText('Home')).toBeVisible();
});

it('passes an opaque cold launch value to the rewrite unchanged', async () => {
  jest.spyOn(ExpoLinking, 'getLinkingURL').mockReturnValue('partner token 42');
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue('partner token 42');
  const redirectSystemPath = jest.fn(() => '/welcome');

  await renderRouter(
    {
      index: () => <Text>Home</Text>,
      welcome: () => <Text>Welcome</Text>,
      '+native-intent': { redirectSystemPath },
    },
    { initialUrl: null }
  );

  expect(redirectSystemPath).toHaveBeenCalledWith({ path: 'partner token 42', initial: true });
  expect(screen.getByText('Welcome')).toBeVisible();
});

it('opens the default screen when the cold rewrite returns null', async () => {
  jest.spyOn(ExpoLinking, 'getLinkingURL').mockReturnValue('yourscheme://old');
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue('yourscheme://old');
  const redirectSystemPath = jest.fn(() => null);

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      old: () => <Text>Old</Text>,
      '+native-intent': { redirectSystemPath },
    },
    { initialUrl: null }
  );

  expect(redirectSystemPath).toHaveBeenCalledWith({ path: 'yourscheme://old', initial: true });
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen).toHavePathname('/');

  await act(() => router.push('/old'));
  expect(screen.getByText('Old')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('rewrites a native URL received by a running app', async () => {
  const addEventListener = jest.spyOn(ExpoLinking, 'addEventListener');
  const redirectSystemPath = jest
    .fn()
    .mockReturnValueOnce('/')
    .mockReturnValueOnce('/users/7?ref=qr');

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    provider: () => <Text>Provider</Text>,
    'users/[id]': function User() {
      const { id, ref } = useLocalSearchParams();
      return <Text>{`User ${id} from ${ref}`}</Text>;
    },
    '+native-intent': { redirectSystemPath },
  });

  expect(screen.getByText('Home')).toBeVisible();
  await act(() => router.push('/before'));
  expect(screen.getByText('Before')).toBeVisible();

  const [event, listener] = addEventListener.mock.calls[0]!;
  expect(event).toBe('url');
  await act(() => listener({ url: 'yourscheme://provider?ref=qr' }));

  expect(redirectSystemPath).toHaveBeenCalledTimes(2);
  expect(redirectSystemPath).toHaveBeenNthCalledWith(1, { path: '/', initial: true });
  expect(redirectSystemPath).toHaveBeenNthCalledWith(2, {
    path: 'yourscheme://provider?ref=qr',
    initial: false,
  });
  expect(screen.getByText('User 7 from qr')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Before')).toBeVisible();
});

it('keeps the current screen visible until a running rewrite resolves', async () => {
  const addEventListener = jest.spyOn(ExpoLinking, 'addEventListener');
  const { promise, resolve } = Promise.withResolvers<string>();
  const redirectSystemPath = jest.fn().mockReturnValueOnce('/').mockReturnValueOnce(promise);

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    old: () => <Text>Old</Text>,
    new: () => <Text>New</Text>,
    '+native-intent': { redirectSystemPath },
  });

  await act(() => router.push('/before'));
  const [event, listener] = addEventListener.mock.calls[0]!;
  expect(event).toBe('url');
  await act(() => {
    listener({ url: '/old' });
  });
  expect(screen.getByText('Before')).toBeVisible();
  expect(screen.queryByText('Old', { includeHiddenElements: true })).toBeNull();

  await act(() => resolve('/new'));
  expect(screen.getByText('New')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Before')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the current screen when a running rewrite resolves to null', async () => {
  jest
    .spyOn(ExpoLinking, 'addEventListener')
    .mockImplementation((event, listener) => DeviceEventEmitter.addListener(event, listener));
  const { promise, resolve } = Promise.withResolvers<null>();
  const redirectSystemPath = jest
    .fn()
    .mockReturnValueOnce('/')
    .mockReturnValueOnce(promise)
    .mockImplementationOnce(({ path }: { path: string }) => path);

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    before: function Before() {
      const [label, setLabel] = useState('Before');
      return (
        <Button
          title={label}
          accessibilityLabel={label}
          onPress={() => setLabel('Marked Before')}
        />
      );
    },
    old: () => <Text>Old</Text>,
    next: function Next() {
      const { ref } = useLocalSearchParams();
      return <Text>{`Next from ${ref}`}</Text>;
    },
    '+native-intent': { redirectSystemPath },
  });

  await act(() => router.push('/before'));
  await fireEvent.press(screen.getByRole('button', { name: 'Before' }));

  await act(() => DeviceEventEmitter.emit('url', { url: '/old' }));
  await act(() => resolve(null));

  expect(screen.getByRole('button', { name: 'Marked Before' })).toBeVisible();
  expect(screen).toHavePathname('/before');
  expect(screen.queryByText('Old', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await act(() => DeviceEventEmitter.emit('url', { url: 'yourscheme://next?ref=partner' }));
  expect(screen.getByText('Next from partner')).toBeVisible();
});

it('keeps the current screen when a running rewrite returns null synchronously', async () => {
  jest
    .spyOn(ExpoLinking, 'addEventListener')
    .mockImplementation((event, listener) => DeviceEventEmitter.addListener(event, listener));
  const redirectSystemPath = jest.fn().mockReturnValueOnce('/').mockReturnValueOnce(null);

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    old: () => <Text>Old</Text>,
    '+native-intent': { redirectSystemPath },
  });

  await act(() => router.push('/before'));
  await act(() => DeviceEventEmitter.emit('url', { url: '/old' }));

  expect(redirectSystemPath).toHaveBeenCalledWith({ path: '/old', initial: false });
  expect(screen.getByText('Before')).toBeVisible();
  expect(screen.queryByText('Old', { includeHiddenElements: true })).toBeNull();
});

it('keeps the current screen when a running rewrite returns an empty string', async () => {
  const addEventListener = jest.spyOn(ExpoLinking, 'addEventListener');
  const redirectSystemPath = jest.fn().mockReturnValueOnce('/').mockReturnValueOnce('');

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    before: () => <Text>Before</Text>,
    old: () => <Text>Old</Text>,
    '+native-intent': { redirectSystemPath },
  });

  await act(() => router.push('/before'));
  const [event, listener] = addEventListener.mock.calls[0]!;
  expect(event).toBe('url');
  await act(() => listener({ url: '/old' }));

  expect(screen.getByText('Before')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('delivers successive provider links when legacy_subscribe returns void', async () => {
  let listener: (url: string) => void;

  const { unmount } = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, ref } = useLocalSearchParams();
      return <Text>{`User ${id} from ${ref}`}</Text>;
    },
    '+native-intent': {
      legacy_subscribe(callback) {
        listener = callback;
      },
    },
  });

  expect(screen.getByText('Home')).toBeVisible();
  await act(() => listener('/users/42?ref=partner'));
  expect(screen.getByText('User 42 from partner')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => listener('/users/7?ref=partner'));
  expect(screen.getByText('User 7 from partner')).toBeVisible();

  await expect(unmount()).resolves.toBeUndefined();
});

it('unsubscribes the legacy provider when the root unmounts', async () => {
  const listeners = new Set<(url: string) => void>();
  const unsubscribe = jest.fn();

  const { unmount } = await renderRouter({
    index: () => <Text>Home</Text>,
    page: () => <Text>Page</Text>,
    '+native-intent': {
      legacy_subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
          unsubscribe();
        };
      },
    },
  });

  expect(listeners.size).toBe(1);
  const [listener] = listeners;
  await act(() => listener!('/page'));
  expect(screen.getByText('Page')).toBeVisible();
  expect(unsubscribe).not.toHaveBeenCalled();

  await unmount();
  expect(listeners.size).toBe(0);
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});
