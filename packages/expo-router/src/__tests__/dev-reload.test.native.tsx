import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import { renderRouter } from '../testing-library';

const devReloadState = new Map<string, string>();
const { getDevReloadState, setDevReloadState } = globalThis.expo;

beforeEach(() => {
  process.env.NODE_ENV = 'development';
  devReloadState.clear();
  globalThis.expo.getDevReloadState = (key) => devReloadState.get(key) ?? null;
  globalThis.expo.setDevReloadState = (key, value) => {
    devReloadState.set(key, value);
  };
});

afterEach(() => {
  process.env.NODE_ENV = 'test';
  globalThis.expo.getDevReloadState = getDevReloadState;
  globalThis.expo.setDevReloadState = setDevReloadState;
});

test('a reload keeps the route the app was on', async () => {
  const app = await renderRouter({
    index: () => <Text testID="index" />,
    'profile/[id]': () => <Text testID="profile" />,
  });
  await act(() => router.push('/profile/1?tab=posts'));
  await app.unmount();

  await renderRouter({
    index: () => <Text testID="index" />,
    'profile/[id]': () => <Text testID="profile" />,
  });

  expect(screen).toHavePathnameWithParams('/profile/1?tab=posts');
});

test('a reload keeps the route over the URL the app was launched with', async () => {
  const app = await renderRouter(
    {
      index: () => <Text testID="index" />,
      'profile/[id]': () => <Text testID="profile" />,
    },
    { initialUrl: '/profile/2' }
  );
  await act(() => router.push('/profile/1'));
  await app.unmount();

  await renderRouter(
    {
      index: () => <Text testID="index" />,
      'profile/[id]': () => <Text testID="profile" />,
    },
    { initialUrl: '/profile/2' }
  );

  expect(screen).toHavePathname('/profile/1');
});

test('a reload keeps the route without passing it to +native-intent', async () => {
  const redirectSystemPath = jest.fn(() => '/');
  const app = await renderRouter({
    index: () => <Text testID="index" />,
    'profile/[id]': () => <Text testID="profile" />,
    '+native-intent': { redirectSystemPath },
  });
  await act(() => router.push('/profile/1'));
  await app.unmount();
  redirectSystemPath.mockClear();

  await renderRouter({
    index: () => <Text testID="index" />,
    'profile/[id]': () => <Text testID="profile" />,
    '+native-intent': { redirectSystemPath },
  });

  expect(screen).toHavePathname('/profile/1');
  expect(redirectSystemPath).not.toHaveBeenCalled();
});

test('a reload keeps the routes below the route the app was on', async () => {
  const routes = {
    index: () => <Text testID="index" />,
    'posts/[id]/index': () => <Text testID="post" />,
    'posts/[id]/comments': () => <Text testID="comments" />,
  };
  const app = await renderRouter(routes);
  await act(() => router.push('/posts/1'));
  await act(() => router.push('/posts/1/comments'));
  await app.unmount();

  await renderRouter(routes);

  expect(screen).toHavePathname('/posts/1/comments');
  await act(() => router.back());
  expect(screen).toHavePathname('/posts/1');
  await act(() => router.back());
  expect(screen).toHavePathname('/');
});

test('a reload keeps a modal route over the route below it', async () => {
  const routes = {
    _layout: () => (
      <Stack>
        <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
      </Stack>
    ),
    index: () => <Text testID="index" />,
    profile: () => <Text testID="profile" />,
    modal: () => <Text testID="modal" />,
  };
  const app = await renderRouter(routes);
  await act(() => router.push('/profile'));
  await act(() => router.push('/modal'));
  await app.unmount();

  await renderRouter(routes);

  expect(screen).toHavePathname('/modal');
  await act(() => router.back());
  expect(screen).toHavePathname('/profile');
});

test('a reload on a form sheet route starts on the route below it', async () => {
  const routes = {
    _layout: () => (
      <Stack>
        <Stack.Screen name="sheet" options={{ presentation: 'formSheet' }} />
      </Stack>
    ),
    index: () => <Text testID="index" />,
    profile: () => <Text testID="profile" />,
    'sheet/_layout': () => <Stack />,
    'sheet/index': () => <Text testID="sheet" />,
    'sheet/details': () => <Text testID="details" />,
  };
  const app = await renderRouter(routes);
  await act(() => router.push('/profile'));
  await act(() => router.push('/sheet'));
  await act(() => router.push('/sheet/details'));
  expect(screen).toHavePathname('/sheet/details');
  await app.unmount();

  await renderRouter(routes);

  expect(screen).toHavePathname('/profile');
  await act(() => router.back());
  expect(screen).toHavePathname('/');
});

test('a reload drops a route whose file was removed', async () => {
  const app = await renderRouter({
    index: () => <Text testID="index" />,
    profile: () => <Text testID="profile" />,
    settings: () => <Text testID="settings" />,
  });
  await act(() => router.push('/profile'));
  await act(() => router.push('/settings'));
  await app.unmount();

  await renderRouter({
    index: () => <Text testID="index" />,
    profile: () => <Text testID="profile" />,
  });

  expect(screen).toHavePathname('/profile');
});
