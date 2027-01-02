/** @jest-environment jsdom */

import { act, cleanup, fireEvent, screen } from '@testing-library/react-native';
import { createElement } from 'react';

import { router, Slot, useLoaderData, type ErrorBoundaryProps } from '../../exports';
import Stack from '../../layouts/Stack';
import { Link } from '../../link/Link';
import { renderRouter } from '../../testing-library';

// Testing Library's visibility matcher needs React Native Web's StyleSheet.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

type LoaderResponse = Pick<Response, 'ok' | 'status' | 'json'>;
const fetchMock = jest.fn<Promise<LoaderResponse>, [string, RequestInit]>();
const originalFetch = globalThis.fetch;

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  // jsdom does not expose fetch. The loader only reads these three response members.
  Object.assign(globalThis, { fetch: fetchMock });
});

afterEach(async () => {
  jest.useRealTimers();
  await cleanup();
  delete globalThis.__EXPO_ROUTER_LOADER_DATA__;
  globalThis.fetch = originalFetch;
  fetchMock.mockReset();
  jest.restoreAllMocks();
});

it('uses document data on first read and fetches after the route unmounts', async () => {
  globalThis.__EXPO_ROUTER_LOADER_DATA__ = { '/index': 'Initial home' };
  const response = Promise.withResolvers<LoaderResponse>();
  fetchMock.mockReturnValueOnce(response.promise);

  await renderRouter({
    _layout: {
      default: () => <Slot />,
      SuspenseFallback: () => createElement('Text', null, 'Loading home'),
    },
    index: function Home() {
      const message = useLoaderData<() => string>();
      return createElement('Text', null, message);
    },
    about: () => createElement('Text', null, 'About'),
  });
  jest.useRealTimers();

  expect(screen.getByText('Initial home')).toBeVisible();
  expect(fetchMock).not.toHaveBeenCalled();

  await act(() => router.replace('/about'));
  expect(screen.getByText('About')).toBeVisible();
  await act(async () => {});

  await act(() => router.replace('/'));
  expect(screen.getByText('Loading home')).toBeVisible();
  expect(fetchMock).toHaveBeenCalledWith('/_expo/loaders/index', expect.anything());

  await act(() =>
    response.resolve({ ok: true, status: 200, json: async () => JSON.parse('"Updated home"') })
  );
  expect(screen.getByText('Updated home')).toBeVisible();
  expect(screen.queryByText('Loading home')).toBeNull();
});

it('reads the hydrated nested index and its exact query', async () => {
  globalThis.__EXPO_ROUTER_LOADER_DATA__ = {
    '/reports/index': 'All reports',
    '/reports/index?view=mine': 'My reports',
  };

  await renderRouter(
    {
      'reports/_layout': () => <Slot />,
      'reports/index': function Reports() {
        const title = useLoaderData<() => string>();
        return createElement('Text', null, title);
      },
    },
    { initialUrl: '/reports?view=mine' }
  );
  jest.useRealTimers();

  expect(screen.getByText('My reports')).toBeVisible();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('distinguishes routes with the same public URL in different groups', async () => {
  const bodies = new Map([
    ['/_expo/loaders/(staff)/reports/index', '"Staff report"'],
    ['/_expo/loaders/(customer)/reports/index', '"Customer report"'],
  ]);
  fetchMock.mockImplementation(async (url) => ({
    ok: true,
    status: 200,
    json: async () => JSON.parse(bodies.get(url)!),
  }));

  function Reports() {
    const title = useLoaderData<() => string>();
    return createElement('Text', null, title);
  }

  await renderRouter({
    _layout: {
      default: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
      SuspenseFallback: () => null,
    },
    index: () => createElement('Text', null, 'Home'),
    '(staff)/reports/index': Reports,
    '(customer)/reports/index': Reports,
  });
  jest.useRealTimers();

  await act(() => router.push('/(staff)/reports'));
  expect(screen.getByText('Staff report')).toBeVisible();

  await act(() => router.push('/(customer)/reports'));
  expect(screen.getByText('Customer report')).toBeVisible();

  await act(() => window.history.back());
  expect(await screen.findByText('Staff report')).toBeVisible();
});

it('reads every segment of a catch-all route', async () => {
  const bodies = new Map([
    ['/_expo/loaders/docs/guides/loaders', '"Loaders guide"'],
    ['/_expo/loaders/docs/guides/routing', '"Routing guide"'],
  ]);
  fetchMock.mockImplementation(async (url) => ({
    ok: true,
    status: 200,
    json: async () => JSON.parse(bodies.get(url)!),
  }));

  await renderRouter(
    {
      _layout: {
        default: () => <Stack screenOptions={{ headerShown: false }} />,
        SuspenseFallback: () => null,
      },
      index: () => createElement('Text', null, 'Home'),
      'docs/[...rest]': function Guide() {
        const title = useLoaderData<() => string>();
        return createElement('Text', null, title);
      },
    },
    { initialUrl: '/docs/guides/loaders/' }
  );
  jest.useRealTimers();

  expect(screen.getByText('Loaders guide')).toBeVisible();

  await act(() => router.push('/docs/guides/routing'));
  expect(screen.getByText('Routing guide')).toBeVisible();
});

it('shows the route error boundary and fetches again on retry', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const firstResponse = Promise.withResolvers<LoaderResponse>();
  const retryResponse = Promise.withResolvers<LoaderResponse>();
  fetchMock.mockReturnValueOnce(firstResponse.promise).mockReturnValueOnce(retryResponse.promise);

  await renderRouter({
    _layout: {
      default: () => <Slot />,
      SuspenseFallback: () => createElement('Text', null, 'Loading details'),
      ErrorBoundary: () => createElement('Text', null, 'Parent could not load'),
    },
    index: () => createElement('Text', null, 'Home'),
    details: {
      default: function Details() {
        const title = useLoaderData<() => string>();
        return createElement('Text', null, title);
      },
      ErrorBoundary: ({ error, retry }: ErrorBoundaryProps) => (
        <>
          {createElement('Text', null, 'Details could not load')}
          {createElement('Text', null, error.message)}
          {createElement(
            'Text',
            {
              onPress: () => {
                retry();
              },
            },
            'Try again'
          )}
        </>
      ),
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/details'));
  expect(screen.getByText('Loading details')).toBeVisible();

  await act(() => firstResponse.resolve({ ok: false, status: 503, json: async () => null }));
  expect(screen.getByText('Details could not load')).toBeVisible();
  expect(screen.getByText('Failed to load loader data for route: /details')).toBeVisible();
  expect(screen.queryByText('Parent could not load')).toBeNull();

  await fireEvent.press(screen.getByText('Try again'));
  expect(screen.getByText('Loading details')).toBeVisible();

  await act(() =>
    retryResponse.resolve({
      ok: true,
      status: 200,
      json: async () => JSON.parse('"Details recovered"'),
    })
  );
  expect(screen.getByText('Details recovered')).toBeVisible();
});

it('shows the parent route error boundary when a failed route has none', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  fetchMock
    .mockResolvedValueOnce({ ok: true, status: 200, json: async () => JSON.parse('{') })
    .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => JSON.parse('"Healthy report"'),
    });

  await renderRouter({
    _layout: {
      default: () => <Slot />,
      ErrorBoundary: () => createElement('Text', null, 'Root could not load'),
      SuspenseFallback: () => null,
    },
    index: () => createElement('Text', null, 'Home'),
    'reports/_layout': {
      default: () => <Slot />,
      ErrorBoundary: ({ error }: ErrorBoundaryProps) => (
        <>
          {createElement('Text', null, 'Reports could not load')}
          {createElement('Text', null, error.message)}
          <Link href="/" replace>
            {createElement('Text', null, 'Return home')}
          </Link>
        </>
      ),
    },
    'reports/broken': function BrokenReport() {
      const title = useLoaderData<() => string>();
      return createElement('Text', null, title);
    },
    healthy: function HealthyReport() {
      const title = useLoaderData<() => string>();
      return createElement('Text', null, title);
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/reports/broken'));
  expect(screen.getByText('Reports could not load')).toBeVisible();
  expect(screen.getByText('Failed to load loader data for route: /reports/broken')).toBeVisible();
  expect(screen.queryByText('Root could not load')).toBeNull();

  await fireEvent(screen.getByText('Return home'), 'click', {
    button: 0,
    currentTarget: { target: '' },
    preventDefault: jest.fn(),
  });
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.push('/healthy'));
  expect(screen.getByText('Healthy report')).toBeVisible();
});

it('preserves null and false JSON results', async () => {
  fetchMock
    .mockResolvedValueOnce({ ok: true, status: 200, json: async () => JSON.parse('null') })
    .mockResolvedValueOnce({ ok: true, status: 200, json: async () => JSON.parse('false') });

  function Result() {
    const value = useLoaderData();
    return createElement('Text', null, 'Result ', JSON.stringify(value));
  }

  await renderRouter({
    _layout: { default: () => <Slot />, SuspenseFallback: () => null },
    index: () => createElement('Text', null, 'Home'),
    empty: Result,
    disabled: Result,
  });
  jest.useRealTimers();

  await act(() => router.push('/empty'));
  expect(screen.getByText('Result null')).toBeVisible();

  await act(() => router.replace('/disabled'));
  expect(screen.getByText('Result false')).toBeVisible();
});

it('uses hydrated null and false without fetching', async () => {
  globalThis.__EXPO_ROUTER_LOADER_DATA__ = { '/index': null, '/disabled': false };

  function Result() {
    const value = useLoaderData();
    return createElement('Text', null, 'Result ', JSON.stringify(value));
  }

  await renderRouter({ index: Result, disabled: Result });
  jest.useRealTimers();

  expect(screen.getByText('Result null')).toBeVisible();

  await act(() => router.push('/disabled'));
  expect(screen.getByText('Result false')).toBeVisible();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('preserves an encoded number sign in a dynamic loader path', async () => {
  const bodies = new Map([
    ['/_expo/loaders/users/a', '"User a"'],
    ['/_expo/loaders/users/a%23b', '"User a#b"'],
  ]);
  fetchMock.mockImplementation(async (url) => ({
    ok: true,
    status: 200,
    json: async () => JSON.parse(bodies.get(url)!),
  }));

  await renderRouter({
    _layout: { default: () => <Slot />, SuspenseFallback: () => null },
    index: () => createElement('Text', null, 'Home'),
    'users/[id]': function User() {
      const name = useLoaderData<() => string>();
      return createElement('Text', null, name);
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/users/a'));
  expect(screen.getByText('User a')).toBeVisible();

  await act(() => router.push('/users/a%23b'));
  expect(screen.getByText('User a#b')).toBeVisible();
});

it('requests the grouped index loader after navigating to its public URL', async () => {
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ data: 'grouped-index' }),
  });
  let data: unknown;
  await renderRouter({
    _layout: { default: () => <Slot />, SuspenseFallback: () => null },
    index: () => null,
    '(group)/index': function GroupedIndex() {
      data = useLoaderData();
      return null;
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/(group)'));

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith(
    '/_expo/loaders/(group)/index',
    expect.objectContaining({ signal: expect.any(AbortSignal) })
  );
  expect(data).toEqual({ data: 'grouped-index' });
});

it('requests a platform-specific catch-all loader without its source extension', async () => {
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ data: 'platform-catch-all' }),
  });
  let data: unknown;
  let selectedPlatform: string | undefined;
  await renderRouter({
    _layout: { default: () => <Slot />, SuspenseFallback: () => null },
    index: () => null,
    '(group)/platform/[...slug].web': function PlatformRoute() {
      selectedPlatform = 'web';
      data = useLoaderData();
      return null;
    },
    '(group)/platform/[...slug]': function NativeRoute() {
      selectedPlatform = 'native';
      return null;
    },
  });
  jest.useRealTimers();

  await act(() => router.push('/platform/alpha/beta'));

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith(
    '/_expo/loaders/(group)/platform/alpha/beta',
    expect.objectContaining({ signal: expect.any(AbortSignal) })
  );
  expect(data).toEqual({ data: 'platform-catch-all' });
  expect(selectedPlatform).toBe('web');
});
