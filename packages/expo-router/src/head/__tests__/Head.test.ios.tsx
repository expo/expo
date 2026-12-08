import Constants from 'expo-constants';
import React from 'react';
import { Button, Platform, Text } from 'react-native';

import * as hooks from '../../hooks';
import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { act, cleanup, fireEvent, renderRouter, screen } from '../../testing-library';
import * as focus from '../../useIsFocused';
import type { UserActivity } from '../ExpoHeadModule';

jest.mock('expo-constants', () => {
  const actual: typeof import('expo-constants') = jest.requireActual('expo-constants');
  return {
    ...actual,
    __esModule: true,
    default: Object.create(actual.default, {
      expoConfig: {
        configurable: true,
        get: () => actual.default.expoConfig,
      },
    }),
  };
});

const createActivity = jest.fn<void, [UserActivity]>();
const suspendActivity = jest.fn<void, [string]>();
let Head: typeof import('..').default;

beforeAll(() => {
  // Isolate Head's activity cache while sharing React and Router context with the renderer.
  jest.doMock('react', () => React);
  jest.doMock('../../hooks', () => hooks);
  jest.doMock('../../useIsFocused', () => focus);
  jest.doMock('../ExpoHeadModule', () => ({
    ExpoHead: {
      activities: { INDEXED_ROUTE: 'indexed-route' },
      createActivity,
      suspendActivity,
    },
  }));
});

beforeEach(() => {
  jest.spyOn(Constants, 'expoConfig', 'get').mockReturnValue({
    name: 'Test',
    slug: 'test',
    extra: {
      router: { headOrigin: 'https://example.test', origin: 'https://web.example.test' },
    },
  });

  jest.isolateModules(() => {
    const headModule: typeof import('..') = require('..');
    Head = headModule.default;
  });
});

afterEach(async () => {
  await cleanup();
  createActivity.mockReset();
  suspendActivity.mockReset();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

afterAll(() => {
  jest.dontMock('react');
  jest.dontMock('../../hooks');
  jest.dontMock('../../useIsFocused');
  jest.dontMock('../ExpoHeadModule');
});

it('uses the focused route URL for Handoff and updates it when the query changes', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => (
        <>
          <Head>
            <meta property="expo:handoff" content="true" />
          </Head>
          <Text>Library screen</Text>
        </>
      ),
      'books/[id]': function Book() {
        const { id, tab } = hooks.useLocalSearchParams<{ id: string; tab: string }>();
        const router = hooks.useRouter();
        return (
          <>
            <Head>
              <meta property="expo:handoff" content="true" />
            </Head>
            <Text>{`Book ${id}: ${tab}`}</Text>
            <Button title="Show notes" onPress={() => router.setParams({ tab: 'notes' })} />
          </>
        );
      },
    },
    { wrapper: Head.Provider }
  );

  expect(screen.getByText('Library screen')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({ isEligibleForHandoff: true, webpageURL: 'https://example.test/' })
  );

  await act(() => router.push('/books/42?tab=overview'));

  expect(screen.getByText('Book 42: overview')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({
      isEligibleForHandoff: true,
      webpageURL: 'https://example.test/books/42?tab=overview',
    })
  );

  await fireEvent.press(screen.getByRole('button', { name: 'Show notes' }));

  expect(screen.getByText('Book 42: notes')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({
      isEligibleForHandoff: true,
      webpageURL: 'https://example.test/books/42?tab=notes',
      userInfo: { href: 'https://example.test/books/42?tab=notes' },
    })
  );

  await act(() => router.back());

  expect(screen.getByText('Library screen')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({ isEligibleForHandoff: true, webpageURL: 'https://example.test/' })
  );
});

it('registers a Handoff activity only while a route that opts in is focused', async () => {
  const activeActivities = new Map<string | undefined, UserActivity>();
  createActivity.mockImplementation((activity) => {
    activeActivities.set(activity.id, activity);
  });
  suspendActivity.mockImplementation((id) => {
    activeActivities.delete(id);
  });

  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      'handoff-disabled-by-default': () => (
        <>
          <Head>
            <title>Library</title>
          </Head>
          <Text>Library screen</Text>
        </>
      ),
      'handoff-disabled-explicitly': () => (
        <>
          <Head>
            <title>Settings</title>
            <meta property="expo:handoff" content="false" />
          </Head>
          <Text>Settings screen</Text>
        </>
      ),
      'handoff-enabled': () => (
        <>
          <Head>
            <title>Offer</title>
            <meta property="expo:handoff" content="true" />
          </Head>
          <Text>Offer screen</Text>
        </>
      ),
      'handoff-not-declared': () => <Text>Plain screen</Text>,
    },
    { initialUrl: '/handoff-disabled-by-default', wrapper: Head.Provider }
  );

  expect(screen.getByText('Library screen')).toBeVisible();
  expect(createActivity).not.toHaveBeenCalled();

  await act(() => router.push('/handoff-disabled-explicitly'));

  expect(screen.getByText('Settings screen')).toBeVisible();
  expect(createActivity).not.toHaveBeenCalled();

  await act(() => router.push('/handoff-enabled'));

  expect(screen.getByText('Offer screen')).toBeVisible();
  expect([...activeActivities.values()]).toEqual([
    expect.objectContaining({
      isEligibleForHandoff: true,
      webpageURL: 'https://example.test/handoff-enabled',
    }),
  ]);

  await act(() => router.push('/handoff-not-declared'));

  expect(screen.getByText('Plain screen')).toBeVisible();
  expect([...activeActivities.values()]).toEqual([]);

  await act(() => router.back());

  expect(screen.getByText('Offer screen')).toBeVisible();
  expect([...activeActivities.values()]).toEqual([
    expect.objectContaining({
      isEligibleForHandoff: true,
      webpageURL: 'https://example.test/handoff-enabled',
    }),
  ]);

  await act(() => router.back());

  expect(screen.getByText('Settings screen')).toBeVisible();
  expect([...activeActivities.values()]).toEqual([]);
});

it.skip('registers a Spotlight activity without a Handoff opt-in', async () => {
  await renderRouter(
    {
      index: () => (
        <>
          <Head>
            <meta property="expo:spotlight" content="true" />
          </Head>
          <Text>Searchable screen</Text>
        </>
      ),
    },
    { wrapper: Head.Provider }
  );

  expect(screen.getByText('Searchable screen')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({
      isEligibleForSearch: true,
      isEligibleForHandoff: false,
      webpageURL: 'https://example.test/',
      userInfo: { href: 'https://example.test/' },
    })
  );
});

it('forwards titles from title elements and Open Graph metadata with the description', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => (
        <>
          <Head>
            <meta property="expo:handoff" content="true" />
            <title>Home notes</title>
            <meta property="og:description" content="Home summary" />
          </Head>
          <Text>Home screen</Text>
        </>
      ),
      offer: () => (
        <>
          <Head>
            <meta property="expo:handoff" content="true" />
            <meta property="og:title" content="Offer notes" />
            <meta property="og:description" content="Offer summary" />
          </Head>
          <Text>Offer screen</Text>
        </>
      ),
    },
    { wrapper: Head.Provider }
  );

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({
      isEligibleForHandoff: true,
      title: 'Home notes',
      description: 'Home summary',
    })
  );

  await act(() => router.push('/offer'));

  expect(screen.getByText('Offer screen')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({
      isEligibleForHandoff: true,
      title: 'Offer notes',
      description: 'Offer summary',
    })
  );

  await act(() => router.back());

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({
      isEligibleForHandoff: true,
      title: 'Home notes',
      description: 'Home summary',
    })
  );
});

it('uses root-relative and absolute URL overrides for Handoff', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: () => (
        <>
          <Head>
            <meta property="expo:handoff" content="true" />
            <meta property="og:url" content="/offers/today" />
          </Head>
          <Text>Today's offers</Text>
        </>
      ),
      offer: () => (
        <>
          <Head>
            <meta property="expo:handoff" content="true" />
            <meta property="og:url" content="https://catalog.example.test/current" />
          </Head>
          <Text>Current offer</Text>
        </>
      ),
    },
    { wrapper: Head.Provider }
  );

  expect(screen.getByText("Today's offers")).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({
      isEligibleForHandoff: true,
      webpageURL: 'https://example.test/offers/today',
    })
  );

  await act(() => router.push('/offer'));

  expect(screen.getByText('Current offer')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({
      isEligibleForHandoff: true,
      webpageURL: 'https://catalog.example.test/current',
    })
  );

  await act(() => router.back());

  expect(screen.getByText("Today's offers")).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({
      isEligibleForHandoff: true,
      webpageURL: 'https://example.test/offers/today',
    })
  );
});

it.skip('resolves a relative Handoff URL without a leading slash against the origin', async () => {
  await renderRouter(
    {
      index: () => (
        <>
          <Head>
            <meta property="expo:handoff" content="true" />
            <meta property="og:url" content="offers/today" />
          </Head>
          <Text>Home screen</Text>
        </>
      ),
    },
    { wrapper: Head.Provider }
  );

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({
      isEligibleForHandoff: true,
      webpageURL: 'https://example.test/offers/today',
    })
  );
});

it.skip('uses the current route URL when the override is web-only', async () => {
  await renderRouter(
    {
      offer: () => (
        <>
          <Head>
            <meta property="expo:handoff" content="true" />
            <meta
              property="og:url"
              content={Platform.select({ web: 'https://catalog.example.test', default: undefined })}
            />
          </Head>
          <Text>Offer screen</Text>
        </>
      ),
    },
    { initialUrl: '/offer?tab=notes', wrapper: Head.Provider }
  );

  expect(screen.getByText('Offer screen')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({
      isEligibleForHandoff: true,
      webpageURL: 'https://example.test/offer?tab=notes',
    })
  );
});

it('applies a layout Handoff opt-in to leaf routes and falls back to origin', async () => {
  jest.spyOn(Constants, 'expoConfig', 'get').mockReturnValue({
    name: 'Test',
    slug: 'test',
    extra: { router: { origin: 'https://example.test' } },
  });

  await renderRouter(
    {
      _layout: () => (
        <>
          <Head>
            <meta property="expo:handoff" content="true" />
          </Head>
          <Stack screenOptions={{ headerShown: false }} />
        </>
      ),
      index: () => <Text>Home screen</Text>,
      'layout-detail': () => <Text>Details screen</Text>,
    },
    { wrapper: Head.Provider }
  );

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({ isEligibleForHandoff: true, webpageURL: 'https://example.test/' })
  );

  await act(() => router.push('/layout-detail'));

  expect(screen.getByText('Details screen')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({
      isEligibleForHandoff: true,
      webpageURL: 'https://example.test/layout-detail',
    })
  );

  await act(() => router.back());

  expect(screen.getByText('Home screen')).toBeVisible();
  expect(createActivity).toHaveBeenLastCalledWith(
    expect.objectContaining({ isEligibleForHandoff: true, webpageURL: 'https://example.test/' })
  );
});
