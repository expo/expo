import * as Linking from 'expo-linking';
import { StrictMode, Suspense, use } from 'react';
import { Text } from 'react-native';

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
