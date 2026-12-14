import * as Linking from 'expo-linking';
import { StrictMode, Suspense, use } from 'react';
import { Linking as NativeLinking, Text } from 'react-native';

import { router, usePathname } from '../exports';
import Stack from '../layouts/Stack';
import { Link, Redirect } from '../link/Link';
import { act, cleanup, fireEvent, renderRouter, screen } from '../testing-library';

jest.mock('expo-constants', () => ({
  ...jest.requireActual('expo-constants'),
  expoConfig: {
    extra: {
      router: {
        redirects: [
          { source: '/docs/away', destination: 'https://example.com/help?app=docs#intro' },
          { source: '/docs/old', destination: '/docs/away' },
        ],
      },
    },
  },
}));

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('opens an external launch redirect once in Strict Mode and shows the index instead of the anchor', async () => {
  jest.spyOn(Linking, 'getLinkingURL').mockReturnValue('myapp://docs/away');
  jest.spyOn(NativeLinking, 'getInitialURL').mockResolvedValue('myapp://docs/away');
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  const redirectSystemPath = jest.fn(() => '/settings');

  await renderRouter(
    {
      _layout: { default: () => <Stack />, unstable_settings: { anchor: 'settings' } },
      '(app)/index': () => <Text>Home</Text>,
      settings: () => <Text>Settings</Text>,
      '+native-intent': { redirectSystemPath },
    },
    { initialUrl: null, wrapper: StrictMode }
  );
  await act(() => Promise.resolve());

  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
  expect(redirectSystemPath).not.toHaveBeenCalled();
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('opens an external launch redirect once in Strict Mode after a synchronous native intent rewrite', async () => {
  jest.spyOn(Linking, 'getLinkingURL').mockReturnValue('myapp://legacy');
  jest.spyOn(NativeLinking, 'getInitialURL').mockResolvedValue('myapp://legacy');
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

  await renderRouter(
    {
      _layout: { default: () => <Stack />, unstable_settings: { anchor: 'settings' } },
      '(app)/index': () => <Text>Home</Text>,
      settings: () => <Text>Settings</Text>,
      '+native-intent': { redirectSystemPath: () => '/docs/away' },
    },
    { initialUrl: null, wrapper: StrictMode }
  );
  await act(() => Promise.resolve());

  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen).toHavePathname('/');

  await act(() => router.back());
  expect(screen.getByText('Settings')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('opens an external launch redirect once in Strict Mode after an asynchronous native intent rewrite', async () => {
  jest.spyOn(Linking, 'getLinkingURL').mockReturnValue('myapp://legacy');
  jest.spyOn(NativeLinking, 'getInitialURL').mockResolvedValue('myapp://legacy');
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

  await renderRouter(
    {
      _layout: { default: () => <Stack />, unstable_settings: { anchor: 'settings' } },
      '(app)/index': () => <Text>Home</Text>,
      settings: () => <Text>Settings</Text>,
      '+native-intent': { redirectSystemPath: async () => '/docs/away' },
    },
    { initialUrl: null, wrapper: StrictMode }
  );
  await act(() => Promise.resolve());

  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen).toHavePathname('/');

  await act(() => router.back());
  expect(screen.getByText('Settings')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('shows the index on a cold start when the native intent hook returns undefined', async () => {
  jest.spyOn(Linking, 'getLinkingURL').mockReturnValue('myapp://legacy');
  jest.spyOn(NativeLinking, 'getInitialURL').mockResolvedValue('myapp://legacy');
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

  await renderRouter(
    // @ts-expect-error A JavaScript hook can omit its return value.
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      '+native-intent': { redirectSystemPath: () => undefined },
    },
    { initialUrl: null }
  );

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen).toHavePathname('/');
  expect(openURL).not.toHaveBeenCalled();
});

it('waits for the initial screen to commit before opening an external launch redirect', async () => {
  jest.spyOn(Linking, 'getLinkingURL').mockReturnValue('myapp://docs/away');
  jest.spyOn(NativeLinking, 'getInitialURL').mockResolvedValue('myapp://docs/away');
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  const { promise, resolve } = Promise.withResolvers<string>();

  function Pending() {
    return <Text>{use(promise)}</Text>;
  }

  await renderRouter(
    { index: () => <Text>Home</Text> },
    {
      initialUrl: null,
      wrapper: ({ children }) => (
        <Suspense fallback={<Text>Loading</Text>}>
          {children}
          <Pending />
        </Suspense>
      ),
    }
  );

  expect(screen.getByText('Loading')).toBeVisible();
  expect(openURL).not.toHaveBeenCalled();

  await act(() => resolve('Ready'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
});

it('opens the external destination of an HTTPS launch redirect chain and shows Home', async () => {
  jest.spyOn(Linking, 'getLinkingURL').mockReturnValue('https://app.example/docs/old#start');
  jest
    .spyOn(NativeLinking, 'getInitialURL')
    .mockResolvedValue('https://app.example/docs/old#start');
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

  await renderRouter(
    {
      _layout: () => <Stack />,
      '(app)/index': () => <Text>Home</Text>,
    },
    { initialUrl: null }
  );
  await act(() => Promise.resolve());

  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('handles a live external redirect before redirectSystemPath and keeps Back history', async () => {
  const addEventListener = jest.spyOn(Linking, 'addEventListener');
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  const redirectSystemPath = jest.fn(({ path }: { path: string }) => path);

  await renderRouter(
    {
      _layout: () => <Stack />,
      'docs/_layout': () => <Stack />,
      'docs/first': () => <Text>First screen</Text>,
      'docs/intro': () => <Text>Intro screen</Text>,
      '+native-intent': { redirectSystemPath },
    },
    { initialUrl: '/docs/first' }
  );
  await act(() => router.push('/docs/intro'));
  redirectSystemPath.mockClear();

  const [, listener] = addEventListener.mock.lastCall!;
  await act(async () => listener({ url: 'myapp://docs/away' }));

  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
  expect(redirectSystemPath).not.toHaveBeenCalled();
  expect(screen.getByText('Intro screen')).toBeVisible();
  expect(screen).toHavePathname('/docs/intro');

  await act(() => router.back());
  expect(screen.getByText('First screen')).toBeVisible();
  expect(screen).toHavePathname('/docs/first');
});

it('opens an external redirect once in Strict Mode and keeps the stack', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter(
    {
      _layout: () => <Stack />,
      '+not-found': () => <Text>Missing screen</Text>,
      'docs/_layout': () => <Stack />,
      'docs/first': () => <Text>First screen</Text>,
      'docs/intro': () => <Text>Intro screen</Text>,
    },
    { initialUrl: '/docs/first', wrapper: StrictMode }
  );

  await act(() => router.push('/docs/intro'));
  await act(() => router.push('/docs/away'));

  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
  expect(screen.queryByText('Missing screen')).toBeNull();
  expect(screen.getByText('Intro screen')).toBeVisible();
  expect(screen).toHavePathname('/docs/intro');

  await act(() => router.back());
  expect(screen.getByText('First screen')).toBeVisible();
  expect(screen).toHavePathname('/docs/first');
});

it('opens the same external redirect again after going back in Strict Mode', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter(
    {
      _layout: () => <Stack />,
      '+not-found': () => <Text>Missing screen</Text>,
      'docs/_layout': () => <Stack />,
      'docs/first': () => <Text>First screen</Text>,
      'docs/intro': () => <Text>Intro screen</Text>,
    },
    { initialUrl: '/docs/first', wrapper: StrictMode }
  );

  await act(() => router.push('/docs/intro'));
  await act(() => router.push('/docs/away'));

  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);

  await act(() => router.back());
  expect(screen).toHavePathname('/docs/first');

  await act(() => router.push('/docs/intro'));
  await act(() => router.push('/docs/away'));

  expect(openURL.mock.calls).toEqual([
    ['https://example.com/help?app=docs#intro'],
    ['https://example.com/help?app=docs#intro'],
  ]);
  expect(screen).toHavePathname('/docs/intro');
});

it('opens the same external redirect on consecutive pushes in Strict Mode', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter(
    {
      _layout: () => <Stack />,
      '+not-found': () => <Text>Missing screen</Text>,
      'docs/_layout': () => <Stack />,
      'docs/first': () => <Text>First screen</Text>,
      'docs/intro': () => <Text>Intro screen</Text>,
    },
    { initialUrl: '/docs/first', wrapper: StrictMode }
  );

  await act(() => router.push('/docs/intro'));
  await act(() => router.push('/docs/away'));

  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
  expect(screen).toHavePathname('/docs/intro');

  await act(() => router.push('/docs/away'));

  expect(openURL.mock.calls).toEqual([
    ['https://example.com/help?app=docs#intro'],
    ['https://example.com/help?app=docs#intro'],
  ]);
  expect(screen).toHavePathname('/docs/intro');
});

it('opens an external redirect once for a source with a fragment and keeps the stack', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter(
    {
      _layout: () => <Stack />,
      'docs/_layout': () => <Stack />,
      'docs/first': () => <Text>First screen</Text>,
      'docs/intro': () => <Text>Intro screen</Text>,
    },
    { initialUrl: '/docs/first' }
  );

  await act(() => router.push('/docs/intro'));
  await act(() => router.push('/docs/away#x'));

  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
  expect(screen).toHavePathname('/docs/intro');
  expect(screen.getByText('Intro screen')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('First screen')).toBeVisible();
});

it('does not open an external redirect when prefetching its source with a fragment', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
  });

  await act(() => router.prefetch('/docs/away#x'));

  expect(openURL).not.toHaveBeenCalled();
  expect(screen.getByText('Home')).toBeVisible();
});

it('opens an external redirect once when React replays the push after a pending transition', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  let resolveSlow!: (value: string) => void;
  const slow = new Promise<string>((resolve) => {
    resolveSlow = resolve;
  });
  function SlowContent() {
    return <Text>{use(slow)}</Text>;
  }
  function Pending() {
    return usePathname() === '/slow' && <SlowContent />;
  }
  await renderRouter({
    _layout: () => (
      <Suspense fallback={<Text>Fallback</Text>}>
        <Stack />
        <Pending />
      </Suspense>
    ),
    index: () => <Text>Home</Text>,
    slow: () => <Text>Slow screen</Text>,
  });

  await act(() => router.push('/slow', { inTransition: true }));
  expect(screen).toHavePathname('/');
  await act(() => router.push('/docs/away'));
  expect(openURL).toHaveBeenCalledTimes(1);

  // The transition commits and React runs the urgent push again.
  await act(async () => resolveSlow('Slow content'));
  expect(screen).toHavePathname('/slow');
  expect(openURL).toHaveBeenCalledTimes(1);
});

it('keeps the stack when dismissTo matches an external redirect', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter(
    {
      _layout: () => <Stack />,
      '+not-found': () => <Text>Missing screen</Text>,
      'docs/_layout': () => <Stack />,
      'docs/first': () => <Text>First screen</Text>,
      'docs/intro': () => <Text>Intro screen</Text>,
    },
    { initialUrl: '/docs/first' }
  );

  await act(() => router.push('/docs/intro'));
  await act(() => router.dismissTo('/docs/away'));

  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
  expect(screen).toHavePathname('/docs/intro');

  await act(() => router.back());
  expect(screen).toHavePathname('/docs/first');
});

it('keeps the screen that renders Redirect when the source redirects externally', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter(
    {
      _layout: () => <Stack />,
      '+not-found': () => <Text>Missing screen</Text>,
      'docs/_layout': () => <Stack />,
      'docs/first': () => <Text>First screen</Text>,
      'docs/redirect': () => <Redirect href="/docs/away" />,
    },
    { initialUrl: '/docs/first' }
  );

  await act(() => router.push('/docs/redirect'));

  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
  expect(screen.queryByText('Missing screen')).toBeNull();
  expect(screen).toHavePathname('/docs/redirect');

  await act(() => router.back());
  expect(screen).toHavePathname('/docs/first');
});

it('opens an external redirect on push after router.prefetch skips it', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({ index: () => <Text>Home</Text> });

  await act(() => router.prefetch('/docs/away'));

  expect(openURL).not.toHaveBeenCalled();
  expect(screen).toHavePathname('/');

  await act(() => router.push('/docs/away'));

  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
  expect(screen).toHavePathname('/');
});

it('opens an external redirect when a Link with prefetch is pressed', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    index: () => (
      <Link href="/docs/away" prefetch>
        Open help
      </Link>
    ),
  });

  expect(openURL).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText('Open help'));

  expect(openURL.mock.calls).toEqual([['https://example.com/help?app=docs#intro']]);
  expect(screen).toHavePathname('/');
});
