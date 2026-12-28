import { act, cleanup, fireEvent, screen } from '@testing-library/react-native';
import { startTransition, StrictMode, Suspense, useState } from 'react';
import { Button, Text } from 'react-native';

import { router, Slot, useLoaderData, useRouter } from '../../exports';
import Stack from '../../layouts/Stack';
import { defaultLoaderContextValue } from '../../loaders/LoaderContext';
import { fetchLoader } from '../../loaders/utils';
import { renderRouter } from '../../testing-library';

jest.mock('../../loaders/utils', () => ({ fetchLoader: jest.fn() }));

const fetchLoaderMock = jest.mocked(fetchLoader);

afterEach(async () => {
  jest.useRealTimers();
  await cleanup();
  defaultLoaderContextValue.client.clear();
  defaultLoaderContextValue.store.reset();
  fetchLoaderMock.mockReset();
  jest.restoreAllMocks();
});

it('shows the nearest fallback during the first native fetch', async () => {
  const profile = Promise.withResolvers<string>();
  fetchLoaderMock.mockReturnValueOnce(profile.promise);

  function Profile() {
    const name = useLoaderData<() => string>();
    return <Text>Profile {name}</Text>;
  }

  await renderRouter({
    _layout: {
      default: () => <Slot />,
      SuspenseFallback: () => <Text>Loading screen</Text>,
    },
    index: () => (
      <>
        <Text>Welcome</Text>
        <Suspense fallback={<Text>Loading profile</Text>}>
          <Profile />
        </Suspense>
      </>
    ),
  });
  jest.useRealTimers();

  expect(screen.getByText('Welcome')).toBeVisible();
  expect(screen.getByText('Loading profile')).toBeVisible();
  expect(screen.queryByText('Loading screen')).toBeNull();
  expect(fetchLoaderMock).toHaveBeenCalledWith('/index', expect.anything());

  await act(() => profile.resolve('Ada'));

  expect(screen.getByText('Profile Ada')).toBeVisible();
  expect(screen.queryByText('Loading profile')).toBeNull();
});

it('abandons a pending route on Back and loads it again on revisit', async () => {
  const firstUser = Promise.withResolvers<string>();
  const nextUser = Promise.withResolvers<string>();
  fetchLoaderMock.mockReturnValueOnce(firstUser.promise).mockReturnValueOnce(nextUser.promise);

  await renderRouter({
    _layout: {
      default: () => <Slot />,
      SuspenseFallback: () => <Text>Loading user</Text>,
    },
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const name = useLoaderData<() => string>();
      return <Text>{name}</Text>;
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/users/1'));
  expect(screen.getByText('Loading user')).toBeVisible();
  const firstSignal = fetchLoaderMock.mock.calls[0]?.[1]?.signal;
  expect(firstSignal?.aborted).toBe(false);

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(firstSignal?.aborted).toBe(true);

  await act(() => router.push('/users/1'));
  expect(screen.getByText('Loading user')).toBeVisible();

  await act(() => nextUser.resolve('Fresh Ada'));
  expect(screen.getByText('Fresh Ada')).toBeVisible();
});

it('keeps each stacked instance on its own loader data', async () => {
  fetchLoaderMock.mockResolvedValueOnce('Forty-Two').mockResolvedValueOnce('Seven');

  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const [draft, setDraft] = useState('Empty user draft');
      const name = useLoaderData<() => string>();
      return (
        <>
          <Text>{name}</Text>
          <Text>{draft}</Text>
          <Button title="Save user draft" onPress={() => setDraft('Saved user draft')} />
        </>
      );
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/users/42'));
  expect(screen.getByText('Forty-Two')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Save user draft$/i }));

  await act(() => router.push('/users/7'));
  expect(screen.getByText('Seven')).toBeVisible();
  expect(screen.getByText('Forty-Two', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Forty-Two')).toBeVisible();
  expect(screen.getByText('Saved user draft')).toBeVisible();
  expect(fetchLoaderMock.mock.calls.map(([path]) => path)).toEqual(['/users/42', '/users/7']);
});

it('loads new data when the mounted screen’s query changes', async () => {
  fetchLoaderMock.mockResolvedValueOnce('Ascending').mockResolvedValueOnce('Descending');

  function UserData() {
    const result = useLoaderData<() => string>();
    return <Text>{result}</Text>;
  }

  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const navigation = useRouter();
      const [draft, setDraft] = useState('Empty sort draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button title="Save sort draft" onPress={() => setDraft('Saved sort draft')} />
          <Button title="Sort descending" onPress={() => navigation.setParams({ sort: 'desc' })} />
          <Suspense fallback={<Text>Loading results</Text>}>
            <UserData />
          </Suspense>
        </>
      );
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/users/7?sort=asc'));
  expect(screen.getByText('Ascending')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Save sort draft$/i }));

  await fireEvent.press(screen.getByRole('button', { name: /^Sort descending$/i }));
  expect(screen.getByText('Descending')).toBeVisible();
  expect(screen.getByText('Saved sort draft')).toBeVisible();
  expect(fetchLoaderMock.mock.calls.map(([path]) => path)).toEqual([
    '/users/7?sort=asc',
    '/users/7?sort=desc',
  ]);

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('shows the route data in two child readers', async () => {
  const profile = Promise.withResolvers<string>();
  fetchLoaderMock.mockReturnValue(profile.promise);

  function Profile({ label }: { label: string }) {
    const name = useLoaderData<() => string>();
    return (
      <Text>
        {label} {name}
      </Text>
    );
  }

  await renderRouter({
    index: () => (
      <>
        <Suspense fallback={<Text>Loading first profile</Text>}>
          <Profile label="First" />
        </Suspense>
        <Suspense fallback={<Text>Loading second profile</Text>}>
          <Profile label="Second" />
        </Suspense>
      </>
    ),
  });
  jest.useRealTimers();

  expect(screen.getByText('Loading first profile')).toBeVisible();
  expect(screen.getByText('Loading second profile')).toBeVisible();

  await act(() => profile.resolve('Ada'));

  expect(screen.getByText('First Ada')).toBeVisible();
  expect(screen.getByText('Second Ada')).toBeVisible();
});

it('does not log an error when Strict Mode renders a reader of settled data again', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  const profile = Promise.withResolvers<string>();
  fetchLoaderMock.mockReturnValueOnce(profile.promise);

  function Profile() {
    const name = useLoaderData<() => string>();
    return <Text>Profile {name}</Text>;
  }

  await renderRouter({
    index: () => (
      <StrictMode>
        <Suspense fallback={<Text>Loading profile</Text>}>
          <Profile />
        </Suspense>
      </StrictMode>
    ),
  });
  jest.useRealTimers();
  expect(screen.getByText('Loading profile')).toBeVisible();

  await act(() => profile.resolve('Ada'));

  expect(screen.getByText('Profile Ada')).toBeVisible();
  expect(consoleError).not.toHaveBeenCalled();
});

it('does not log an error when React replays a render whose loader settled', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  fetchLoaderMock.mockResolvedValueOnce('Ada');

  function Profile() {
    const name = useLoaderData<() => string>();
    // A hook after `useLoaderData()`: the replay must keep the hook order.
    const [label] = useState('Profile');
    return (
      <Text>
        {label} {name}
      </Text>
    );
  }

  await renderRouter({
    index: function Home() {
      const [shown, setShown] = useState(false);
      return (
        <>
          <Button title="Show profile" onPress={() => startTransition(() => setShown(true))} />
          <Suspense fallback={<Text>Loading profile</Text>}>{shown && <Profile />}</Suspense>
        </>
      );
    },
  });
  jest.useRealTimers();

  await fireEvent.press(screen.getByRole('button', { name: /^Show profile$/i }));

  expect(screen.getByText('Profile Ada')).toBeVisible();
  expect(consoleError).not.toHaveBeenCalled();
});
