import { act, screen } from '@testing-library/react-native';
import { StrictMode, useEffect, useLayoutEffect, useState } from 'react';
import { Text } from 'react-native';

import { useRoute } from '../exports';
import { navigationRef } from '../global-state/navigationRef';
import { useLocalSearchParams, useRouter } from '../hooks';
import { router } from '../imperative-api';
import Stack from '../layouts/Stack';
import { useNavigationState } from '../react-navigation/core';
import { renderRouter, testRouter } from '../testing-library';

jest.mock('react-native-screens', () => {
  const actualScreens = jest.requireActual(
    'react-native-screens'
  ) as typeof import('react-native-screens');
  return {
    ...actualScreens,
    ScreenStackItem: jest.fn((props) => <actualScreens.ScreenStackItem {...props} />),
  };
});

const { ScreenStackItem } = jest.requireMock(
  'react-native-screens'
) as typeof import('react-native-screens');
const MockedScreenStackItem = ScreenStackItem as jest.MockedFunction<typeof ScreenStackItem>;

afterEach(() => jest.useRealTimers());

/**
 * Stacks are the most common navigator and have unique navigation actions
 *
 * This file is for testing Stack specific functionality
 */
test('pushing in a nested stack should only rerender the nested stack', async () => {
  const RootLayout = jest.fn(() => <Stack />);
  const NestedLayout = jest.fn(() => <Stack />);
  const NestedNestedLayout = jest.fn(() => <Stack />);

  await renderRouter(
    {
      _layout: RootLayout,
      '[one]/_layout': NestedLayout,
      '[one]/a': () => null,
      '[one]/b': () => null,
      '[one]/[two]/_layout': NestedNestedLayout,
      '[one]/[two]/a': () => null,
    },
    {
      initialUrl: '/one/a',
    }
  );

  await testRouter.push('/one/b');
  expect(RootLayout).toHaveBeenCalledTimes(1);
  expect(NestedLayout).toHaveBeenCalledTimes(1);
  expect(NestedNestedLayout).toHaveBeenCalledTimes(0);

  await testRouter.push('/one/two/a');
  expect(RootLayout).toHaveBeenCalledTimes(1);
  expect(NestedLayout).toHaveBeenCalledTimes(1);
  expect(NestedNestedLayout).toHaveBeenCalledTimes(1);
});

describe('Screen options with /index suffix normalization', () => {
  it('should apply options when _layout exists alongside index', async () => {
    const spy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await renderRouter(
      {
        _layout: () => (
          <Stack id={undefined}>
            <Stack.Screen name="index" />
            <Stack.Screen name="otp/[flow]" options={{ title: 'OTP Flow' }} />
          </Stack>
        ),
        index: () => <Text testID="index">Index</Text>,
        'otp/[flow]/_layout': () => <Stack />,
        'otp/[flow]/index': () => <Text testID="otp">OTP</Text>,
      },
      { initialUrl: '/otp/signin' }
    );

    expect(screen.getByTestId('otp')).toBeVisible();
    expect(screen).toHavePathname('/otp/signin');

    // Verify the title option is actually applied
    expect(MockedScreenStackItem.mock.calls[0]![0].headerConfig?.title).toBe('OTP Flow');

    expect(spy).not.toHaveBeenCalledWith(
      expect.stringContaining('[Layout children]'),
      expect.anything()
    );

    spy.mockRestore();
  });

  it('should apply options when _layout exists without index', async () => {
    const spy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await renderRouter(
      {
        _layout: () => (
          <Stack id={undefined}>
            <Stack.Screen name="index" />
            <Stack.Screen name="otp/[flow]" options={{ title: 'OTP Flow' }} />
          </Stack>
        ),
        index: () => <Text testID="index">Index</Text>,
        'otp/[flow]/_layout': () => <Stack />,
        'otp/[flow]/step1': () => <Text testID="step1">Step 1</Text>,
      },
      { initialUrl: '/otp/signin/step1' }
    );

    expect(screen.getByTestId('step1')).toBeVisible();
    expect(screen).toHavePathname('/otp/signin/step1');

    // Verify the title option is actually applied
    expect(MockedScreenStackItem.mock.calls[0]![0].headerConfig?.title).toBe('OTP Flow');

    expect(spy).not.toHaveBeenCalledWith(
      expect.stringContaining('[Layout children]'),
      expect.anything()
    );

    spy.mockRestore();
  });
});

describe('unstable_requiredScreensBelow', () => {
  // Matches a root state whose first route holds a stack with routes of these names.
  function stackState(...names: string[]) {
    return { routes: [{ state: { routes: names.map((name) => ({ name })) } }] };
  }

  // Records the stack route names on each render. Screens render it as a child, so the screen
  // itself does not re-render when the stack state changes.
  const routeNamesAtRender: string[][] = [];
  function StackRouteNames() {
    routeNamesAtRender.push(useNavigationState((state) => state.routes.map(({ name }) => name)));
    return null;
  }

  beforeEach(() => {
    routeNamesAtRender.length = 0;
  });

  it('renders required screens before the global state has them', async () => {
    const Index = jest.fn(() => null);
    const Details = jest.fn(() => <StackRouteNames />);

    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="details" unstable_requiredScreensBelow={['index']} />
          </Stack>
        ),
        index: Index,
        details: Details,
      },
      { initialUrl: '/details' }
    );

    expect(routeNamesAtRender).toEqual([['details'], ['index', 'details']]);
    expect(navigationRef.getRootState()).toMatchObject(stackState('index', 'details'));
    expect(Index).toHaveBeenCalledTimes(1);
    expect(Details).toHaveBeenCalledTimes(1);
  });

  it('adds missing required screens on push and skips screens already below', async () => {
    const Index = jest.fn(() => null);
    const List = jest.fn(() => null);
    const Details = jest.fn(() => <StackRouteNames />);

    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="details" unstable_requiredScreensBelow={['index', 'list']} />
          </Stack>
        ),
        index: Index,
        list: List,
        details: Details,
      },
      { initialUrl: '/' }
    );
    expect(navigationRef.getRootState()).toMatchObject(stackState('index'));
    expect(Index).toHaveBeenCalledTimes(1);
    expect(List).toHaveBeenCalledTimes(0);

    await act(() => router.push('/details'));

    expect(routeNamesAtRender).toEqual([
      ['index', 'details'],
      ['index', 'list', 'details'],
    ]);
    expect(navigationRef.getRootState()).toMatchObject(stackState('index', 'list', 'details'));
    expect(Index).toHaveBeenCalledTimes(1);
    expect(List).toHaveBeenCalledTimes(1);
    expect(Details).toHaveBeenCalledTimes(1);
  });

  it.each([
    { required: '[id]', id: '42' },
    { required: { name: '[id]', params: { id: '1' } }, id: '1' },
  ])('gives the [id] screen id $id when it is listed as $required', async ({ required, id }) => {
    const IdScreen = jest.fn(() => <Text testID="id">{useLocalSearchParams().id}</Text>);

    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen
              name="[id]/comments"
              unstable_requiredScreensBelow={['index', required]}
            />
          </Stack>
        ),
        index: () => null,
        '[id]': IdScreen,
        '[id]/comments': () => null,
      },
      { initialUrl: '/42/comments' }
    );

    expect(screen.getByTestId('id', { includeHiddenElements: true })).toHaveTextContent(id);
    expect(IdScreen).toHaveBeenCalledTimes(1);
  });

  it('adds a catch-all required screen that has a string param', async () => {
    function SlugScreen() {
      return <Text testID="slug">{useLocalSearchParams().slug}</Text>;
    }

    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen
              name="details"
              unstable_requiredScreensBelow={[{ name: '[...slug]', params: { slug: 'docs' } }]}
            />
          </Stack>
        ),
        '[...slug]': SlugScreen,
        details: () => null,
      },
      { initialUrl: '/details' }
    );

    expect(screen.getByTestId('slug', { includeHiddenElements: true })).toHaveTextContent('docs');
    expect(navigationRef.getRootState()).toMatchObject({
      routes: [
        {
          state: {
            routes: [{ name: '[...slug]', params: { slug: ['docs'] } }, { name: 'details' }],
          },
        },
      ],
    });
  });

  it('adds a catch-all required screen from a string param of the focused route', async () => {
    function SlugScreen() {
      return <Text testID="slug">{useLocalSearchParams().slug}</Text>;
    }

    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="[slug]/details" unstable_requiredScreensBelow={['[...slug]']} />
          </Stack>
        ),
        '[...slug]': SlugScreen,
        '[slug]/details': () => null,
      },
      { initialUrl: '/docs/details' }
    );

    expect(screen.getByTestId('slug', { includeHiddenElements: true })).toHaveTextContent('docs');
    expect(navigationRef.getRootState()).toMatchObject({
      routes: [
        {
          state: {
            routes: [
              { name: '[...slug]', params: { slug: ['docs'] } },
              { name: '[slug]/details', params: { slug: 'docs' } },
            ],
          },
        },
      ],
    });
  });

  it('does not add required screens when the prop changes on a screen already in the stack', async () => {
    let setRequired: (screens: string[]) => void = () => {};
    function Layout() {
      const [required, setState] = useState<string[]>();
      setRequired = setState;
      return (
        <Stack>
          <Stack.Screen name="details" unstable_requiredScreensBelow={required} />
        </Stack>
      );
    }
    const Index = jest.fn(() => null);

    await renderRouter(
      { _layout: Layout, index: Index, details: () => null },
      { initialUrl: '/details' }
    );
    await act(() => setRequired(['index']));

    expect(navigationRef.getRootState()).toMatchObject(stackState('details'));
    expect(Index).not.toHaveBeenCalled();
  });

  it('adds required screens when the stack pushes a preloaded screen', async () => {
    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="details" unstable_requiredScreensBelow={['list']} />
          </Stack>
        ),
        index: () => null,
        list: () => null,
        details: () => null,
      },
      { initialUrl: '/' }
    );

    await act(() => router.prefetch('/details'));
    await act(() => router.push('/details'));

    expect(navigationRef.getRootState()).toMatchObject(stackState('index', 'list', 'details'));
  });

  it('renders a required screen that contains a nested stack once', async () => {
    const NestedIndex = jest.fn(() => null);

    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="details" unstable_requiredScreensBelow={['nested']} />
          </Stack>
        ),
        'nested/_layout': () => <Stack />,
        'nested/index': NestedIndex,
        details: () => null,
      },
      { initialUrl: '/details' }
    );

    expect(navigationRef.getRootState()).toMatchObject(stackState('nested', 'details'));
    expect(NestedIndex).toHaveBeenCalledTimes(1);
  });

  it('does not add required screens when the stack goes back to a screen', async () => {
    const Index = jest.fn(() => null);

    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="details" unstable_requiredScreensBelow={['list']} />
            <Stack.Screen name="list" unstable_requiredScreensBelow={['index']} />
          </Stack>
        ),
        index: Index,
        list: () => null,
        details: () => null,
      },
      { initialUrl: '/details' }
    );
    expect(navigationRef.getRootState()).toMatchObject(stackState('list', 'details'));

    await act(() => router.back());

    expect(navigationRef.getRootState()).toMatchObject(stackState('list'));
    expect(Index).not.toHaveBeenCalled();
  });

  it('does not add the required screens of an added screen', async () => {
    const Index = jest.fn(() => null);

    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="details" unstable_requiredScreensBelow={['list']} />
            <Stack.Screen name="list" unstable_requiredScreensBelow={['index']} />
          </Stack>
        ),
        index: Index,
        list: () => null,
        details: () => null,
      },
      { initialUrl: '/details' }
    );

    expect(navigationRef.getRootState()).toMatchObject(stackState('list', 'details'));
    expect(Index).not.toHaveBeenCalled();
  });

  it('keeps the key and state of a required screen when the opened screen prefetches in a layout effect', async () => {
    const indexMounts: string[] = [];
    function Index() {
      const { key } = useRoute();
      useEffect(() => {
        indexMounts.push(key);
      }, [key]);
      return null;
    }
    function Details() {
      const { prefetch } = useRouter();
      useLayoutEffect(() => {
        prefetch('/other');
      }, [prefetch]);
      return null;
    }

    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="details" unstable_requiredScreensBelow={['index']} />
          </Stack>
        ),
        index: Index,
        details: Details,
        other: () => null,
      },
      { initialUrl: '/details' }
    );

    expect(indexMounts).toEqual(['index:0-1']);
    expect(navigationRef.getRootState()).toMatchObject({
      routes: [
        {
          state: {
            routes: [{ name: 'index', key: 'index:0-1' }, { name: 'details' }, { name: 'other' }],
          },
        },
      ],
    });
  });

  it('drops a preloaded route that has the key of a required screen', async () => {
    const indexMounts: string[] = [];
    function Index() {
      const { key } = useRoute();
      useEffect(() => {
        indexMounts.push(key);
      }, [key]);
      return null;
    }
    function Details() {
      const { prefetch } = useRouter();
      useLayoutEffect(() => {
        prefetch('/');
      }, [prefetch]);
      return null;
    }

    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="details" unstable_requiredScreensBelow={['index']} />
          </Stack>
        ),
        index: Index,
        details: Details,
      },
      { initialUrl: '/details' }
    );

    expect(indexMounts).toEqual(['index:0-1']);
    expect(navigationRef.getRootState()).toMatchObject({
      routes: [
        {
          state: {
            routes: [{ name: 'index', key: 'index:0-1' }, { name: 'details' }],
          },
        },
      ],
    });
  });

  it('keeps required screen keys and state without duplicates in StrictMode', async () => {
    const indexMounts: string[] = [];
    function Index() {
      const { key } = useRoute();
      useEffect(() => {
        indexMounts.push(key);
      }, [key]);
      return null;
    }

    await renderRouter(
      {
        _layout: () => (
          <Stack>
            <Stack.Screen name="details" unstable_requiredScreensBelow={['index']} />
          </Stack>
        ),
        index: Index,
        details: () => null,
      },
      { initialUrl: '/details', wrapper: StrictMode }
    );

    // StrictMode runs the mount effect twice for one mount.
    expect(indexMounts).toEqual(['index:0-1', 'index:0-1']);
    expect(navigationRef.getRootState()).toMatchObject({
      routes: [{ state: { routes: [{ name: 'index', key: 'index:0-1' }, { name: 'details' }] } }],
    });
  });
});
