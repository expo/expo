import {
  screen,
  act,
  waitFor,
  fireEvent,
  render as renderWithoutQueue,
} from '@testing-library/react-native';
import React from 'react';
import { Button, Platform, Text, View } from 'react-native';

import { RoutingQueueProvider } from '../../global-state/routingQueueContext';
import { useLocalSearchParams, useRouter } from '../../hooks';
import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { NativeTabs } from '../../native-tabs';
import type { ParamListBase, StackNavigationState } from '../../react-navigation/native';
import { renderRouter } from '../../testing-library';
import { useNavigation } from '../../useNavigation';
import { Slot } from '../../views/Navigator';
import { Pressable } from '../../views/Pressable';
import { Link } from '../Link';
import { HrefPreview } from '../preview/HrefPreview';
import {
  type NativeLinkPreviewActionProps,
  type NativeLinkPreviewContentProps,
  type NativeLinkPreviewProps,
  NativeLinkPreview,
} from '../preview/native';

function render(element: React.ReactElement) {
  return renderWithoutQueue(element, { wrapper: RoutingQueueProvider });
}

// Render and observe the props of the Link component.

jest.mock('../preview/native', () => {
  const { View } = require('react-native');
  const handlerMap: Record<string, Function | undefined> = {};
  return {
    NativeLinkPreview: jest.fn(
      ({ children, onWillPreviewOpen, onPreviewTapped }: NativeLinkPreviewProps) => {
        handlerMap['link-onWillPreviewOpen'] = () => onWillPreviewOpen?.();
        handlerMap['link-onPreviewTapped'] = onPreviewTapped;
        return <View testID="link-preview-native-view">{children}</View>;
      }
    ),
    NativeLinkPreviewContent: jest.fn(({ children }: NativeLinkPreviewContentProps) => (
      <View testID="link-preview-native-preview-view" children={children} />
    )),
    NativeLinkPreviewAction: jest.fn(({ children, onSelected }: NativeLinkPreviewActionProps) => (
      <View testID="link-preview-native-action-view" onPress={onSelected}>
        {children}
      </View>
    )),
    LinkZoomTransitionSource: jest.fn(({ children }) => (
      <View testID="link-zoom-transition-source" children={children} />
    )),
    LinkZoomTransitionAlignmentRectDetector: jest.fn(({ children }) => (
      <View testID="link-zoom-transition-alignment-rect-detector" children={children} />
    )),
    LinkZoomTransitionEnabler: jest.fn(({ children }) => (
      <View testID="link-zoom-transition-enabler" children={children} />
    )),
    __EVENTS__: handlerMap,
  };
});

jest.mock('../../hooks/useRouter', () => {
  const actual =
    jest.requireActual<typeof import('../../hooks/useRouter')>('../../hooks/useRouter');
  return { ...actual, useRouter: jest.fn(actual.useRouter) };
});

jest.mock('../zoom/ZoomTransitionEnabler', () => {
  const originalModule = jest.requireActual(
    '../zoom/ZoomTransitionEnabler'
  ) as typeof import('../zoom/ZoomTransitionEnabler');
  return {
    ...originalModule,
    isZoomTransitionEnabled: () => true,
  };
});

it('renders a Link', async () => {
  const { getByText } = await render(<Link href="/foo">Foo</Link>);
  const node = getByText('Foo');
  expect(node).toBeDefined();
  expect(node.props.href).toBe('/foo');
  expect(node.props).toEqual({
    children: 'Foo',
    href: '/foo',
    onPress: expect.any(Function),
    role: 'link',
  });
});

it('renders a Link with React Native array style prop when using asChild', async () => {
  const { getByTestId } = await render(
    <Link asChild testID="link" href="/foo" style={[{ color: 'red' }, { backgroundColor: 'blue' }]}>
      <Pressable>
        <Text>Foo</Text>
      </Pressable>
    </Link>
  );
  const node = getByTestId('link');
  expect(node).toBeDefined();
  expect(node.props.style).toStrictEqual({
    color: 'red',
    backgroundColor: 'blue',
  });
});

it('renders a Link with a slot and array style', async () => {
  await expect(
    async () =>
      await render(
        <Link asChild href="/foo">
          <Pressable style={[{ padding: 10 }, { margin: 5 }]}>
            <Text>Button</Text>
          </Pressable>
        </Link>
      )
  ).rejects.toThrow(
    '[expo-router]: You are passing an array of styles to a child of <Slot>. Consider flattening the styles with StyleSheet.flatten before passing them to the child component.'
  );
});

xit('renders a Link with a slot', async () => {
  const { getByText, getByTestId } = await render(
    <Link asChild href="/foo">
      <View testID="pressable">
        <Text testID="inner-text">Button</Text>
      </View>
    </Link>
  );
  const node = getByText('Button');
  expect(node.props).toEqual({
    children: 'Button',
    testID: 'inner-text',
  });

  const pressable = getByTestId('pressable');
  if (Platform.OS === 'web') {
    expect(pressable.props).toEqual(
      expect.objectContaining({
        children: expect.anything(),
        href: '/foo',
        role: 'link',
        testID: 'pressable',
        onClick: expect.any(Function),
      })
    );
  } else {
    expect(pressable.props).toEqual(
      expect.objectContaining({
        children: expect.anything(),
        href: '/foo',
        role: 'link',
        testID: 'pressable',
        onPress: expect.any(Function),
      })
    );
  }
});

it('ignores className on native', async () => {
  const { getByTestId } = await render(
    <Link href="/foo" testID="link" style={{ color: 'red' }} className="xxx">
      Hello
    </Link>
  );
  const node = getByTestId('link');
  expect(node.props).toEqual(
    expect.objectContaining({
      children: 'Hello',
      className: 'xxx',
      href: '/foo',
      role: 'link',
      style: { color: 'red' },
      testID: 'link',
      onPress: expect.any(Function),
    })
  );
});

it('ignores className with slot on native', async () => {
  const { getByTestId } = await render(
    <Link asChild href="/foo" testID="link" style={{ color: 'red' }} className="xxx">
      <View />
    </Link>
  );
  const node = getByTestId('link');
  expect(node.props).toEqual(
    expect.objectContaining({
      children: undefined,
      className: 'xxx',
      href: '/foo',
      role: 'link',
      style: { color: 'red' },
      testID: 'link',
      onPress: expect.any(Function),
    })
  );
});

it('throws an error when using asChild with multiple children', async () => {
  await expect(
    async () =>
      await render(
        <Link asChild href="/foo">
          <Text>Foo</Text>
          <Text>Bar</Text>
        </Link>
      )
  ).rejects.toThrow(
    'Link: When using `asChild`, you must pass a single child element that will emit the `onPress` event.'
  );
});

it('strips web-only href attributes', async () => {
  const { getByTestId } = await render(
    <Link
      href="/foo"
      testID="link"
      style={{ color: 'red' }}
      download="file.png"
      rel="noopener"
      target="_blank">
      Link
    </Link>
  );
  const node = getByTestId('link');
  expect(node.props).toEqual(
    expect.objectContaining({
      children: 'Link',
      href: '/foo',
      role: 'link',
      style: { color: 'red' },
      testID: 'link',
      onPress: expect.any(Function),
    })
  );
});

it('can preserve the initialRoute', async () => {
  await renderRouter({
    index: function MyIndexRoute() {
      return (
        <Link testID="link" withAnchor href="/fruit/banana">
          Press me
        </Link>
      );
    },
    '/fruit/_layout': {
      unstable_settings: {
        anchor: 'apple',
      },
      default: () => {
        return <Stack />;
      },
    },
    '/fruit/apple': () => <Text testID="apple">Apple</Text>,
    '/fruit/banana': () => <Text testID="banana">Banana</Text>,
  });

  await act(() => fireEvent.press(screen.getByTestId('link')));
  expect(screen.getByTestId('banana')).toBeDefined();
  await act(() => router.back());
  expect(screen.getByTestId('apple')).toBeDefined();
  await act(() => router.back());
  expect(screen.getByTestId('link')).toBeDefined();
});

it('dismisses screens above a previous visit when pressing a Link with dismissTo', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text testID="home" />,
    a: function A() {
      const [marker, setMarker] = React.useState('a');
      return <Button testID={marker} title="Mark A" onPress={() => setMarker('marked-a')} />;
    },
    divider: () => <Text testID="divider" />,
    settings: () => (
      <Link testID="dismiss-link" href="/a" dismissTo>
        Return to A
      </Link>
    ),
  });

  await act(() => router.push('/a'));
  await act(() => fireEvent.press(screen.getByTestId('a')));
  await act(() => router.push('/divider'));
  await act(() => router.push('/settings'));
  expect(screen.getByTestId('divider', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByTestId('dismiss-link')).toBeVisible();

  await act(() => fireEvent.press(screen.getByTestId('dismiss-link')));

  expect(screen.getByTestId('marked-a')).toBeVisible();
  expect(screen.queryByTestId('divider', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('dismiss-link', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('can preserve the initialRoute with shared groups', async () => {
  await renderRouter({
    index: function MyIndexRoute() {
      return (
        <Link testID="link" withAnchor href="/(foo)/fruit/banana">
          Press me
        </Link>
      );
    },
    '/(foo,bar)/fruit/_layout': {
      unstable_settings: {
        anchor: 'apple',
        foo: {
          anchor: 'orange',
        },
      },
      default: () => {
        return <Stack />;
      },
    },
    '/(foo,bar)/fruit/apple': () => <Text testID="apple">Apple</Text>,
    '/(foo,bar)/fruit/orange': () => <Text testID="orange">Orange</Text>,
    '/(foo,bar)/fruit/banana': () => <Text testID="banana">Banana</Text>,
  });

  await act(() => fireEvent.press(screen.getByTestId('link')));
  expect(screen.getByTestId('banana')).toBeDefined();
  await act(() => router.back());
  expect(screen.getByTestId('orange')).toBeDefined();
  await act(() => router.back());
  expect(screen.getByTestId('link')).toBeDefined();
});

it('can preserve the anchor for every level in nested stack', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    '(inner)/_layout': () => <Stack />,
    '(inner)/index': () => (
      <Link testID="link-to-target" href="/second/third/target" withAnchor>
        Link to Target
      </Link>
    ),
    'second/_layout': () => <Stack />,
    'second/index': () => <Text testID="second-index">Second Index</Text>,
    'second/third/_layout': {
      unstable_settings: {
        anchor: 'anchor',
      },
      default: () => <Stack />,
    },
    'second/third/anchor': () => <Text testID="anchor">Anchor</Text>,
    'second/third/target': () => <Text testID="target">Target</Text>,
  });

  expect(screen.getByTestId('link-to-target')).toBeVisible();

  await act(async () => {
    await fireEvent.press(screen.getByTestId('link-to-target'));
  });

  expect(screen.getByTestId('target')).toBeVisible();

  await act(() => {
    router.back();
  });

  expect(screen.getByTestId('anchor')).toBeVisible();
});

describe('singular', () => {
  test('can dynamically route using singular', async () => {
    await renderRouter(
      {
        '[slug]': () => (
          <Link testID="link" href="/apple" dangerouslySingular>
            Slug
          </Link>
        ),
      },
      {
        initialUrl: '/apple',
      }
    );

    await act(() => router.push('/apple'));
    await act(() => router.push('/apple'));
    await act(() => router.push('/banana'));

    expect(screen).toHaveRouterState({
      index: 0,
      key: expect.any(String),
      routeNames: ['__root', '+not-found', '_sitemap'],
      routes: [
        {
          key: expect.any(String),
          name: '__root',
          params: {
            slug: 'apple',
          },
          state: {
            index: 3,
            key: expect.any(String),
            routeNames: ['[slug]'],
            routes: [
              {
                key: expect.any(String),
                name: '[slug]',
                params: {
                  slug: 'apple',
                },
                path: '/apple',
              },
              {
                key: expect.any(String),
                name: '[slug]',
                params: {
                  slug: 'apple',
                },
                path: undefined,
              },
              {
                key: expect.any(String),
                name: '[slug]',
                params: {
                  slug: 'apple',
                },
                path: undefined,
              },
              {
                key: expect.any(String),
                name: '[slug]',
                params: {
                  slug: 'banana',
                },
                path: undefined,
              },
            ],
            stale: false,
            routeKeySeq: expect.any(Number),
            type: 'stack',
          },
        },
      ],
      stale: false,
      routeKeySeq: expect.any(Number),
      type: 'stack',
    });

    // Should push /apple and remove all previous instances of /apple
    await act(() => fireEvent.press(screen.getByTestId('link')));

    expect(screen).toHaveRouterState({
      index: 0,
      key: expect.any(String),
      routeNames: ['__root', '+not-found', '_sitemap'],
      routes: [
        {
          key: expect.any(String),
          name: '__root',
          params: {
            slug: 'apple',
          },
          state: {
            index: 1,
            key: expect.any(String),
            routeNames: ['[slug]'],
            routes: [
              {
                key: expect.any(String),
                name: '[slug]',
                params: {
                  slug: 'banana',
                },
                path: undefined,
              },
              {
                key: expect.any(String),
                name: '[slug]',
                params: {
                  slug: 'apple',
                },
                path: '/apple',
              },
            ],
            stale: false,
            routeKeySeq: expect.any(Number),
            type: 'stack',
          },
        },
      ],
      stale: false,
      routeKeySeq: expect.any(Number),
      type: 'stack',
    });
  });
});

test('can dynamically route using singular function', async () => {
  await renderRouter(
    {
      '[slug]': () => (
        <Link
          testID="link"
          href="/apple?id=1"
          dangerouslySingular={(_, params) => params.id?.toString()}>
          Slug
        </Link>
      ),
    },
    {
      initialUrl: '/apple',
    }
  );

  await act(() => router.push('/apple?id=1'));
  await act(() => router.push('/apple?id=1'));
  await act(() => router.push('/apple?id=2'));
  await act(() => router.push('/banana'));

  expect(screen).toHaveRouterState({
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        params: {
          slug: 'apple',
        },
        state: {
          index: 4,
          key: expect.any(String),
          routeNames: ['[slug]'],
          routes: [
            {
              key: expect.any(String),
              name: '[slug]',
              params: {
                slug: 'apple',
              },
              path: '/apple',
            },
            {
              key: expect.any(String),
              name: '[slug]',
              params: {
                id: '1',
                slug: 'apple',
              },
              path: undefined,
            },
            {
              key: expect.any(String),
              name: '[slug]',
              params: {
                id: '1',
                slug: 'apple',
              },
              path: undefined,
            },
            {
              key: expect.any(String),
              name: '[slug]',
              params: {
                id: '2',
                slug: 'apple',
              },
              path: undefined,
            },
            {
              key: expect.any(String),
              name: '[slug]',
              params: {
                slug: 'banana',
              },
              path: undefined,
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
          type: 'stack',
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
    type: 'stack',
  });

  // Should push /apple and remove all previous instances of /apple
  await act(() => fireEvent.press(screen.getByTestId('link')));

  expect(screen).toHaveRouterState({
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        params: {
          slug: 'apple',
        },
        state: {
          index: 3,
          key: expect.any(String),
          routeNames: ['[slug]'],
          routes: [
            {
              key: expect.any(String),
              name: '[slug]',
              params: {
                slug: 'apple',
              },
              path: '/apple',
            },
            {
              key: expect.any(String),
              name: '[slug]',
              params: {
                id: '2',
                slug: 'apple',
              },
              path: undefined,
            },
            {
              key: expect.any(String),
              name: '[slug]',
              params: {
                slug: 'banana',
              },
              path: undefined,
            },
            {
              key: expect.any(String),
              name: '[slug]',
              params: {
                id: '1',
                slug: 'apple',
              },
              path: '/apple?id=1',
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
          type: 'stack',
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
    type: 'stack',
  });
});

describe('prefetch', () => {
  it('can prefetch the href', async () => {
    await renderRouter({
      index: () => {
        return <Link prefetch href="/test" />;
      },
      test: () => null,
    });

    expect(screen).toHaveRouterState({
      index: 0,
      key: expect.any(String),
      routeNames: ['__root', '+not-found', '_sitemap'],
      routes: [
        {
          key: expect.any(String),
          name: '__root',
          state: {
            index: 0,
            key: expect.any(String),
            routeNames: ['index', 'test'],
            routes: [
              {
                key: expect.any(String),
                name: 'index',
                path: '/',
              },
              {
                key: expect.any(String),
                name: 'test',
                params: {},
                isPreloaded: true,
              },
            ],
            stale: false,
            routeKeySeq: expect.any(Number),
            type: 'stack',
          },
        },
      ],
      stale: false,
      routeKeySeq: expect.any(Number),
    });
  });

  it('prefetches a protected route when guard is true', async () => {
    const result = await renderRouter({
      index: () => {
        return <Link prefetch href="/test" />;
      },
      test: () => <Text testID="guarded-content">guarded</Text>,
      _layout: () => (
        <Stack>
          <Stack.Protected guard>
            <Stack.Screen name="test" />
          </Stack.Protected>
        </Stack>
      ),
    });

    const innerState = result.getRouterState()?.routes[0]?.state;
    if (!innerState) {
      throw new Error('Expected a stack navigator');
    }
    // The complete initial state stays typeless until this navigator dispatches an action.
    expect((innerState as StackNavigationState<ParamListBase>).routes).toEqual([
      {
        key: expect.stringMatching(/^index:/),
        name: 'index',
        path: '/',
      },
      {
        key: expect.stringMatching(/^test:/),
        name: 'test',
        params: {},
        isPreloaded: true,
      },
    ]);
  });

  it('does not prefetch a protected route when guard is false', async () => {
    const result = await renderRouter({
      index: () => {
        return <Link prefetch href="/test" />;
      },
      test: () => <Text testID="guarded-content">guarded</Text>,
      _layout: () => (
        <Stack>
          <Stack.Protected guard={false}>
            <Stack.Screen name="test" />
          </Stack.Protected>
        </Stack>
      ),
    });

    expect(screen.queryByTestId('guarded-content')).toBeNull();
    const innerState = result.getRouterState()?.routes[0]?.state;
    if (!innerState) {
      throw new Error('Expected a stack navigator');
    }
    // A failing guard blocks its route, so the navigator rejects the preload.
    expect((innerState as StackNavigationState<ParamListBase>).routes).toEqual([
      {
        key: expect.stringMatching(/^index:/),
        name: 'index',
        path: '/',
      },
    ]);
  });
});

describe('Preview', () => {
  afterEach(() => {
    jest
      .mocked(useRouter)
      .mockImplementation(
        jest.requireActual<typeof import('../../hooks/useRouter')>('../../hooks/useRouter')
          .useRouter
      );
  });

  it('when Link.Preview is not used, then does not render LinkNativeView, LinkNativePreview and LinkNativeTrigger', async () => {
    await renderRouter({
      index: () => {
        return <Link prefetch href="/test" />;
      },
      test: () => null,
    });
    expect(screen.queryByTestId('link-preview-native-view')).toBeNull();
    expect(screen.queryByTestId('link-preview-native-preview-view')).toBeNull();
    expect(screen.queryByTestId('link-preview-native-trigger-view')).toBeNull();
  });
  it('when Link.Preview is used, renders LinkNativeView, LinkNativePreview and LinkNativeTrigger', async () => {
    await renderRouter({
      index: () => {
        return (
          <Link prefetch href="/test">
            <Link.Preview />
            <Link.Trigger />
          </Link>
        );
      },
      test: () => null,
    });
    expect(screen.getByTestId('link-preview-native-view')).toBeVisible();
    expect(screen.getByTestId('link-preview-native-preview-view')).toBeVisible();
  });
  it('prepares a separate preview for the active screen with the same configured ID', async () => {
    const result = await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="item" dangerouslySingular />
        </Stack>
      ),
      index: () => <Text>Home</Text>,
      item: function Item() {
        const { mode } = useLocalSearchParams();
        return (
          <>
            <Text>Item {mode}</Text>
            <Link href="/item?mode=edit">
              <Link.Trigger>Preview edit</Link.Trigger>
              <Link.Preview />
            </Link>
          </>
        );
      },
    });
    await act(() => router.push('/item?mode=read'));
    const readKey = result.getRouterState()?.routes[0]?.state?.routes[1]?.key;
    expect(readKey).toMatch(/^item:/);

    const nativePreview = jest.mocked(NativeLinkPreview);
    await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
    expect(screen.getByText('Item read')).toBeVisible();
    await waitFor(() =>
      expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key).toMatch(
        /^item:/
      )
    );
    expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key).not.toBe(
      readKey
    );

    await act(() => nativePreview.mock.lastCall?.[0].onPreviewWillClose?.());
    expect(screen.getByText('Item read')).toBeVisible();
    expect(result.getRouterState()?.routes[0]?.state?.routes[1]?.key).toBe(readKey);

    await act(() => nativePreview.mock.lastCall?.[0].onWillPreviewOpen?.());
    await waitFor(() =>
      expect(nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key).toMatch(
        /^item:/
      )
    );
    // Only the active link receives an activation path for this preview attempt.
    const screenId = nativePreview.mock.lastCall?.[0].previewActivationPath?.path.at(-1)?.key;
    await act(() =>
      nativePreview.mock.lastCall?.[0].onPreviewTapped?.({
        nativeEvent: { screenId },
      })
    );
    expect(screen.getByText('Item edit')).toBeVisible();
    expect(result.getRouterState()?.routes[0]?.state?.index).toBe(1);
    expect(result.getRouterState()?.routes[0]?.state?.routes[1]?.key).toBe(screenId);
    await act(() => router.back());
    expect(screen.getByText('Home')).toBeVisible();
  });

  it('navigates with the preloaded screen id reported by native', async () => {
    const emitters = require('../preview/native').__EVENTS__;
    const navigate = jest.fn();
    const mockUseRouter = jest.mocked(useRouter);
    mockUseRouter.mockReturnValue({ ...router, navigate, prefetch: jest.fn() });
    await renderRouter({
      index: () => (
        <Link href="/test">
          <Link.Trigger />
          <Link.Preview />
        </Link>
      ),
      test: () => null,
    });

    await act(() =>
      emitters['link-onPreviewTapped']({
        nativeEvent: { screenId: 'test-key' },
      })
    );

    expect(navigate).toHaveBeenCalledWith('/test', {
      __internal__PreviewKey: 'test-key',
    });
  });
  it('navigates without a preview key when native reports no preloaded screen', async () => {
    const emitters = require('../preview/native').__EVENTS__;
    const navigate = jest.fn();
    const mockUseRouter = jest.mocked(useRouter);
    mockUseRouter.mockReturnValue({ ...router, navigate, prefetch: jest.fn() });
    await renderRouter({
      index: () => (
        <Link href="/test">
          <Link.Trigger />
          <Link.Preview />
        </Link>
      ),
      test: () => null,
    });

    await act(() => emitters['link-onPreviewTapped']({ nativeEvent: {} }));

    expect(navigate).toHaveBeenCalledWith('/test', {
      __internal__PreviewKey: undefined,
    });
  });
  it('when Link.Preview is used without Link.Trigger then exception is thrown', async () => {
    await expect(async () => {
      await renderRouter({
        index: () => (
          <Link href="/foo">
            <Link.Preview />
          </Link>
        ),
      });
    }).rejects.toThrow(
      'When you use Link.Preview, you must use Link.Trigger to specify the trigger element'
    );
  });
  describe('lazy loading', () => {
    it('when using default preview, it is not visible on initial load', async () => {
      await renderRouter({
        index: () => {
          return (
            <Link prefetch href="/test">
              <Link.Preview />
              <Link.Trigger />
            </Link>
          );
        },
        test: () => <View testID="test-view" />,
      });
      expect(screen.getByTestId('link-preview-native-preview-view')).toBeVisible();
      expect(screen.queryByTestId('test-view')).toBeNull();
    });
    it('when using custom preview, it is not visible on initial load', async () => {
      await renderRouter({
        index: () => {
          return (
            <Link prefetch href="/test">
              <Link.Trigger />
              <Link.Preview>
                <View testID="preview" />
              </Link.Preview>
            </Link>
          );
        },
        test: () => <View testID="test-view" />,
      });
      expect(screen.getByTestId('link-preview-native-preview-view')).toBeVisible();
      expect(screen.queryByTestId('preview')).toBeNull();
    });
    it('when LinkNativeView emits onWillPreviewOpen, it loads the preview', async () => {
      const emitters = require('../preview/native').__EVENTS__;
      await renderRouter({
        index: () => {
          return (
            <Link prefetch href="/test">
              <Link.Trigger />
              <Link.Preview>
                <View testID="preview" />
              </Link.Preview>
            </Link>
          );
        },
        test: () => <View testID="test-view" />,
      });
      expect(screen.getByTestId('link-preview-native-view')).toBeVisible();
      await act(() => emitters['link-onWillPreviewOpen']());
      expect(screen.getByTestId('preview')).toBeVisible();
    });
    it('when LinkNativeView emits onWillPreviewOpen, it loads the default preview', async () => {
      const emitters = require('../preview/native').__EVENTS__;
      await renderRouter({
        index: () => {
          return (
            <Link prefetch href="/test">
              <Link.Preview />
              <Link.Trigger />
            </Link>
          );
        },
        test: () => <View testID="test-view" />,
      });
      expect(screen.getByTestId('link-preview-native-view')).toBeVisible();
      await act(() => emitters['link-onWillPreviewOpen']());
      expect(screen.getByTestId('test-view')).toBeVisible();
    });
  });
  describe('Link.Menu', () => {
    it('when Link.Menu items are passed, correct actions are passed to native', async () => {
      const NativeLinkPreviewAction = require('../preview/native').NativeLinkPreviewAction;
      await renderRouter({
        index: () => {
          return (
            <Link prefetch href="/test">
              <Link.Preview />
              <Link.Trigger>Trigger</Link.Trigger>
              <Link.Menu>
                <Link.MenuAction title="Test Item" onPress={() => {}} />
                <Text>Text child</Text>
                <Link.MenuAction title="Second actions" onPress={() => {}} />
              </Link.Menu>
            </Link>
          );
        },
        test: () => <View testID="test-view" />,
      });
      expect(screen.getByTestId('link-preview-native-view')).toBeVisible();
      expect(screen.getAllByTestId('link-preview-native-action-view')).toHaveLength(3);
      expect(NativeLinkPreviewAction.mock.calls[0][0]).toMatchObject({
        title: '',
        children: [expect.any(Object), expect.any(Object)],
        onSelected: expect.any(Function),
      });
      expect(NativeLinkPreviewAction.mock.calls[1][0]).toMatchObject({
        title: 'Test Item',
        onSelected: expect.any(Function),
      });
      expect(NativeLinkPreviewAction.mock.calls[2][0]).toMatchObject({
        title: 'Second actions',
        onSelected: expect.any(Function),
      });
    });
    describe('multiple Link.Menus in single Link', () => {
      it('when there are multiple Link.Menus, only the first one is rendered', async () => {
        const NativeLinkPreviewAction = require('../preview/native').NativeLinkPreviewAction;
        await renderRouter({
          index: () => {
            return (
              <Link prefetch href="/test">
                <Link.Preview />
                <Link.Trigger>Trigger</Link.Trigger>
                <Link.Menu>
                  <Link.MenuAction title="Menu-1-1" onPress={() => {}} />
                  <Link.MenuAction title="Menu-1-2" onPress={() => {}} />
                </Link.Menu>
                <Link.Menu>
                  <Link.MenuAction title="Menu-2-1" onPress={() => {}} />
                  <Link.MenuAction title="Menu-2-2" onPress={() => {}} />
                </Link.Menu>
              </Link>
            );
          },
          test: () => <View testID="test-view" />,
        });
        expect(screen.getByTestId('link-preview-native-view')).toBeVisible();
        expect(screen.getAllByTestId('link-preview-native-action-view')).toHaveLength(3);
        expect(NativeLinkPreviewAction).toHaveBeenCalledTimes(3);
        expect(NativeLinkPreviewAction.mock.calls[0][0]).toEqual({
          title: '',
          children: [expect.any(Object), expect.any(Object)],
          onSelected: expect.any(Function),
          identifier: expect.any(String),
        });
        expect(NativeLinkPreviewAction.mock.calls[1][0]).toMatchObject({
          title: 'Menu-1-1',
          onSelected: expect.any(Function),
          identifier: expect.any(String),
        });
        expect(NativeLinkPreviewAction.mock.calls[2][0]).toMatchObject({
          title: 'Menu-1-2',
          onSelected: expect.any(Function),
          identifier: expect.any(String),
        });
      });
    });
    describe('nested Link.Menus', () => {
      it('correctly creates nested menu actions', async () => {
        const indexIos = require('../preview/native');
        const NativeLinkPreviewAction = indexIos.NativeLinkPreviewAction;

        const action1OnPress = () => {};
        const action2OnPress = () => {};

        await renderRouter({
          index: () => {
            return (
              <View>
                <Link prefetch href="/test">
                  <Link.Preview />
                  <Link.Trigger>Trigger</Link.Trigger>
                  <Link.Menu title="base menu">
                    <Link.MenuAction onPress={action1OnPress}>Action 1</Link.MenuAction>
                    <Link.Menu title="Nested Menu">
                      <Link.MenuAction onPress={action2OnPress}>Action 2</Link.MenuAction>
                    </Link.Menu>
                  </Link.Menu>
                </Link>
              </View>
            );
          },
          test: () => <View testID="test-view" />,
        });

        expect(screen.getByTestId('link-preview-native-view')).toBeVisible();
        expect(screen.getAllByTestId('link-preview-native-action-view')).toHaveLength(4);

        expect(NativeLinkPreviewAction.mock.calls[0][0]).toEqual({
          title: 'base menu',
          children: [expect.any(Object), expect.any(Object)],
          onSelected: expect.any(Function),
          identifier: expect.any(String),
        });
        expect(NativeLinkPreviewAction.mock.calls[1][0]).toMatchObject({
          title: 'Action 1',
          onSelected: expect.any(Function),
          identifier: expect.any(String),
        });
        expect(NativeLinkPreviewAction.mock.calls[2][0]).toMatchObject({
          title: 'Nested Menu',
          children: [expect.any(Object)],
          identifier: expect.any(String),
        });
        expect(NativeLinkPreviewAction.mock.calls[3][0]).toMatchObject({
          title: 'Action 2',
          onSelected: expect.any(Function),
          identifier: expect.any(String),
        });
      });
    });
  });

  it('correctly passes props to child component with asChild, Preview and trigger', async () => {
    const { getByText, getByTestId } = await renderRouter({
      index: () => (
        <Link asChild href="/foo">
          <Link.Preview />
          <Link.Trigger>
            <View testID="pressable">
              <Text testID="inner-text">Button</Text>
            </View>
          </Link.Trigger>
        </Link>
      ),
    });
    const node = getByText('Button');
    expect(node.props).toEqual({
      children: 'Button',
      testID: 'inner-text',
    });

    const pressable = getByTestId('pressable');
    if (Platform.OS === 'web') {
      expect(pressable.props).toEqual(
        expect.objectContaining({
          children: expect.anything(),
          href: '/foo',
          role: 'link',
          testID: 'pressable',
          onClick: expect.any(Function),
        })
      );
    } else {
      expect(pressable.props).toEqual(
        expect.objectContaining({
          children: expect.anything(),
          href: '/foo',
          role: 'link',
          testID: 'pressable',
          onPress: expect.any(Function),
        })
      );
    }
  });
  describe('changing href', () => {
    it('when preview is closed, href can change', async () => {
      await renderRouter({
        index: () => <ComponentWithButtonAndPreview href={(counter) => `/test/${counter}`} />,
        '/test/[counter]': ComponentWithCounter,
      });
      const button = screen.getByTestId('change-counter-button');
      expect(screen.getByTestId('component-with-button-and-preview')).toBeVisible();
      await act(() => fireEvent.press(button));
      expect(screen.getByTestId('component-with-button-and-preview')).toBeVisible();
    });

    it('when preview is closed, query params in href can change', async () => {
      await renderRouter({
        index: () => (
          <ComponentWithButtonAndPreview href={(counter) => `/foo?counter=${counter}`} />
        ),
        foo: ComponentWithCounter,
      });
      const button = screen.getByTestId('change-counter-button');
      expect(screen.getByTestId('component-with-button-and-preview')).toBeVisible();
      await act(() => fireEvent.press(button));
      expect(screen.getByTestId('component-with-button-and-preview')).toBeVisible();
    });

    it('when preview is open, href cannot change', async () => {
      const emitters = require('../preview/native').__EVENTS__;
      await renderRouter({
        index: () => <ComponentWithButtonAndPreview href={(counter) => `/test/${counter}`} />,
        '/test/[counter]': ComponentWithCounter,
      });
      await act(() => emitters['link-onWillPreviewOpen']());
      const button = screen.getByTestId('change-counter-button');
      expect(screen.getByTestId('component-with-button-and-preview')).toBeVisible();
      expect(screen.getByTestId('counter-text')).toBeVisible();
      await expect(async () => await act(() => fireEvent.press(button))).rejects.toThrow(
        'Link does not support changing the href prop after the preview has been opened. Please ensure that the href prop is stable and does not change between renders.'
      );
    });

    it('when preview is open, query params in href can change', async () => {
      const emitters = require('../preview/native').__EVENTS__;
      await renderRouter({
        index: () => (
          <ComponentWithButtonAndPreview href={(counter) => `/foo?counter=${counter}`} />
        ),
        foo: ComponentWithCounter,
      });
      await act(() => emitters['link-onWillPreviewOpen']());
      const button = screen.getByTestId('change-counter-button');
      expect(screen.getByTestId('component-with-button-and-preview')).toBeVisible();
      expect(screen.getByTestId('counter-text')).toBeVisible();
      expect(screen.getByTestId('counter-text')).toHaveTextContent('Counter: 0');
      await act(() => fireEvent.press(button));
      expect(screen.getByTestId('component-with-button-and-preview')).toBeVisible();
      expect(screen.getByTestId('counter-text')).toHaveTextContent('Counter: 1');
    });

    it('updates the object href fragment while the preview is open', async () => {
      const emitters = require('../preview/native').__EVENTS__;
      await renderRouter({
        index: function Index() {
          const [fragment, setFragment] = React.useState('install');
          return (
            <View>
              <Button title="Change fragment" onPress={() => setFragment('usage')} />
              <Link href={{ pathname: '/guide', params: { '#': fragment } }}>
                <Link.Trigger>Open guide</Link.Trigger>
                <Link.Preview />
              </Link>
            </View>
          );
        },
        guide: function Guide() {
          const { '#': fragment } = useLocalSearchParams();
          return <Text testID="preview-fragment">{fragment}</Text>;
        },
      });

      await act(() => emitters['link-onWillPreviewOpen']());
      expect(screen.getByTestId('preview-fragment')).toHaveTextContent('install');

      await act(() => fireEvent.press(screen.getByText('Change fragment')));
      expect(screen.getByTestId('preview-fragment')).toHaveTextContent('usage');
    });

    const ComponentWithCounter = () => {
      const { counter } = useLocalSearchParams();
      return <Text testID="counter-text">Counter: {counter}</Text>;
    };

    const ComponentWithButtonAndPreview = ({ href }: { href: (counter: number) => string }) => {
      const [counter, setCounter] = React.useState(0);
      return (
        <View testID="component-with-button-and-preview">
          <Button
            title="Change counter"
            onPress={() => setCounter((c) => c + 1)}
            testID="change-counter-button"
          />
          <Link href={href(counter)} testID="link" onPress={() => setCounter((c) => c + 1)}>
            <Link.Preview />
            <Link.Trigger>
              <Text>Counter: {counter}</Text>
            </Link.Trigger>
            <Link.Preview />
          </Link>
        </View>
      );
    };
  });
  describe('multiple preloaded paths with the same name', () => {
    let warn: jest.SpiedFunction<typeof console.warn>;

    beforeEach(() => {
      warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      warn.mockRestore();
    });

    it('passes the activation path for the correct preloaded route with duplicate names', async () => {
      const NativeLinkPreview = require('../preview/native').NativeLinkPreview;
      const emitters = require('../preview/native').__EVENTS__;
      function Index() {
        const router = useRouter();
        useNavigation();
        const preloadAandC = () => {
          router.prefetch('/slotA/test');
          router.prefetch('/slotC/test');
        };
        return (
          <View testID="index">
            <Button title="Preload A and C" onPress={preloadAandC} testID="preload-button" />
            <Link prefetch href="/slotB/test">
              <Link.Preview />
              <Link.Trigger>/slotB/test</Link.Trigger>
            </Link>
          </View>
        );
      }
      await renderRouter({
        index: Index,
        'slotA/_layout': () => <Slot />,
        'slotB/_layout': () => <Slot />,
        'slotC/_layout': () => <Slot />,
        'slotA/test': () => <View testID="slotA-test" />,
        'slotB/test': () => <View testID="slotB-test" />,
        'slotC/test': () => <View testID="slotC-test" />,
      });
      expect(screen.getByTestId('index')).toBeVisible();
      expect(screen.getByTestId('link-preview-native-view')).toBeVisible();
      await act(() => fireEvent.press(screen.getByTestId('index')));
      await act(() => fireEvent.press(screen.getByText('Preload A and C')));
      await act(() => emitters['link-onWillPreviewOpen']());
      expect(screen.getByTestId('slotB-test')).toBeVisible();
      await waitFor(() =>
        expect(
          NativeLinkPreview.mock.calls[NativeLinkPreview.mock.calls.length - 1][0]
            .previewActivationPath?.path
        ).toHaveLength(2)
      );
      const props = NativeLinkPreview.mock.calls[NativeLinkPreview.mock.calls.length - 1][0];
      expect(props.previewActivationPath?.path[1]?.key).toMatch(/slotB:[-\w]+/);
      expect(props).not.toHaveProperty('nextScreenId');
      expect(props).not.toHaveProperty('tabPath');
      expect(warn).not.toHaveBeenCalled();
    });
    it('passes the activation path for the correct nested preloaded route with duplicate names', async () => {
      const NativeLinkPreview = require('../preview/native').NativeLinkPreview;
      const emitters = require('../preview/native').__EVENTS__;
      function Index() {
        const router = useRouter();
        useNavigation();
        const preloadOtherRoutes = () => {
          router.prefetch('/slotA/test0/test');
          router.prefetch('/slotC/test0/test');
        };
        return (
          <View testID="index">
            <Button
              title="Preload Other Routes"
              onPress={preloadOtherRoutes}
              testID="preload-button"
            />
            <Link prefetch href="/slotB/test0/test">
              <Link.Preview />
              <Link.Trigger>/slotB/test0/test</Link.Trigger>
            </Link>
          </View>
        );
      }
      await renderRouter({
        index: Index,
        'slotA/[xyz]/_layout': () => <Slot />,
        'slotB/[xyz]/_layout': () => <Slot />,
        'slotC/[xyz]/_layout': () => <Slot />,
        'slotA/[xyz]/test': () => <View testID="slotA-test" />,
        'slotB/[xyz]/test': () => <View testID="slotB-test" />,
        'slotC/[xyz]/test': () => <View testID="slotC-test" />,
      });
      expect(screen.getByTestId('index')).toBeVisible();
      expect(screen.getByTestId('link-preview-native-view')).toBeVisible();
      await act(() => fireEvent.press(screen.getByTestId('index')));
      await act(() => fireEvent.press(screen.getByText('Preload Other Routes')));
      await act(() => emitters['link-onWillPreviewOpen']());

      expect(screen.getByTestId('slotB-test')).toBeVisible();
      await waitFor(() =>
        expect(
          NativeLinkPreview.mock.calls[NativeLinkPreview.mock.calls.length - 1][0]
            .previewActivationPath?.path
        ).toHaveLength(2)
      );
      const props = NativeLinkPreview.mock.calls[NativeLinkPreview.mock.calls.length - 1][0];
      expect(props.previewActivationPath?.path[1]?.key).toMatch(/slotB\/\[xyz\]:[-\w]+/);
      expect(props).not.toHaveProperty('nextScreenId');
      expect(props).not.toHaveProperty('tabPath');
      expect(warn).not.toHaveBeenCalled();
    });

    it('passes a cross-tab NativeTabs activation path', async () => {
      const NativeLinkPreview = require('../preview/native').NativeLinkPreview;
      const emitters = require('../preview/native').__EVENTS__;

      await renderRouter({
        _layout: () => (
          <NativeTabs>
            <NativeTabs.Trigger name="index" />
            <NativeTabs.Trigger name="second" />
          </NativeTabs>
        ),
        index: () => (
          <Link href="/second">
            <Link.Trigger>Second</Link.Trigger>
            <Link.Preview />
          </Link>
        ),
        second: () => <View testID="second" />,
      });

      await act(() => emitters['link-onWillPreviewOpen']());
      await waitFor(() =>
        expect(
          NativeLinkPreview.mock.calls[NativeLinkPreview.mock.calls.length - 1][0]
            .previewActivationPath?.path
        ).toHaveLength(2)
      );
      const props = NativeLinkPreview.mock.calls[NativeLinkPreview.mock.calls.length - 1][0];
      expect(props.previewActivationPath?.path[1]?.key).toMatch(/second:[-\w]+/);
    });
  });
  describe('external links in preview', () => {
    it('when link preview is used with external href and no context menu is added, then normal link is rendered', async () => {
      await renderRouter({
        index: () => (
          <Link href="https://expo.dev">
            <Link.Trigger>https://expo.dev</Link.Trigger>
            <Link.Preview />
          </Link>
        ),
      });
      expect(screen.getByText('https://expo.dev')).toBeVisible();
      expect(NativeLinkPreview).not.toHaveBeenCalled();
    });
    it('when link preview is used with external href, no context menu, and asChild, then normal link is rendered', async () => {
      await renderRouter({
        index: () => (
          <Link href="https://expo.dev" asChild>
            <Link.Trigger>
              <Text>https://expo.dev</Text>
            </Link.Trigger>
            <Link.Preview />
          </Link>
        ),
      });
      expect(screen.getByText('https://expo.dev')).toBeVisible();
      expect(NativeLinkPreview).not.toHaveBeenCalled();
    });
    it('when link is used with external href and context menu, then native link is used', async () => {
      await renderRouter({
        index: () => (
          <Link href="https://expo.dev">
            <Link.Trigger>https://expo.dev</Link.Trigger>
            <Link.Menu>
              <Link.MenuAction title="Open in Safari" onPress={() => {}} />
            </Link.Menu>
          </Link>
        ),
      });
      expect(screen.getByText('https://expo.dev')).toBeVisible();
      expect(NativeLinkPreview).toHaveBeenCalled();
    });
    it('when link preview is used with external href and context menu, then native link is used', async () => {
      await renderRouter({
        index: () => (
          <Link href="https://expo.dev">
            <Link.Trigger>https://expo.dev</Link.Trigger>
            <Link.Preview />
            <Link.Menu>
              <Link.MenuAction title="Open in Safari" onPress={() => {}} />
            </Link.Menu>
          </Link>
        ),
      });
      expect(screen.getByText('https://expo.dev')).toBeVisible();
      expect(NativeLinkPreview).toHaveBeenCalled();
    });
  });
});

describe('Link.Trigger', () => {
  it('renders a Link.Trigger with single text child', async () => {
    await renderRouter({
      index: () => (
        <Link href="/test">
          <Link.Trigger>Test</Link.Trigger>
        </Link>
      ),
      test: () => <View testID="test-page" />,
    });
    expect(screen.getByText('Test')).toBeVisible();
    const linkTrigger = screen.getByText('Test');
    await act(() => fireEvent.press(linkTrigger));
    expect(screen.getByTestId('test-page')).toBeVisible();
  });
  it('renders a Link.Trigger with single child', async () => {
    await renderRouter({
      index: () => (
        <Link href="/test">
          <Link.Trigger>
            <View>
              <Text>Test</Text>
            </View>
          </Link.Trigger>
        </Link>
      ),
      test: () => <View testID="test-page" />,
    });
    expect(screen.getByText('Test')).toBeVisible();
    const linkTrigger = screen.getByText('Test');
    await act(() => fireEvent.press(linkTrigger));
    expect(screen.getByTestId('test-page')).toBeVisible();
  });
  it('renders a Link.Trigger with multiple children', async () => {
    await renderRouter({
      index: () => (
        <Link href="/test">
          <Link.Trigger>
            <View>
              <Text>Test</Text>
            </View>
            <View>
              <Text>Another child</Text>
            </View>
          </Link.Trigger>
        </Link>
      ),
      test: () => <View testID="test-page" />,
    });
    expect(screen.getByText('Test')).toBeVisible();
    const linkTrigger = screen.getByText('Test');
    await act(() => fireEvent.press(linkTrigger));
    expect(screen.getByTestId('test-page')).toBeVisible();
  });
  it('renders a Link.Trigger with single child in asChild', async () => {
    await renderRouter({
      index: () => (
        <Link href="/test">
          <Link.Trigger>
            <Pressable testID="pressable">
              <Text>Test</Text>
            </Pressable>
          </Link.Trigger>
        </Link>
      ),
      test: () => <View testID="test-page" />,
    });
    expect(screen.getByText('Test')).toBeVisible();
    const linkTrigger = screen.getByText('Test');
    await act(() => fireEvent.press(linkTrigger));
    expect(screen.getByTestId('test-page')).toBeVisible();
  });
  it('throws an error when a Link.Trigger with multiple children is used in asChild', async () => {
    await expect(
      async () =>
        await renderRouter({
          index: () => (
            <Link href="/test" asChild>
              <Link.Trigger>
                <Pressable testID="pressable">
                  <Text>Test</Text>
                </Pressable>
                <Text>Another child</Text>
              </Link.Trigger>
            </Link>
          ),
          test: () => <View testID="test-page" />,
        })
    ).rejects.toThrow(
      'When using Link.Trigger in an asChild Link, you must pass a single child element that will emit onPress event.'
    );
  });
  it('throws an error when a Link.Trigger with text is used in asChild', async () => {
    await expect(
      async () =>
        await renderRouter({
          index: () => (
            <Link href="/test" asChild>
              <Link.Trigger>Test</Link.Trigger>
            </Link>
          ),
          test: () => <View testID="test-page" />,
        })
    ).rejects.toThrow(
      'When using Link.Trigger in an asChild Link, you must pass a single child element that will emit onPress event.'
    );
  });
});

describe('Link with zoom transition', () => {
  let consoleWarnMock: jest.SpyInstance;
  beforeEach(() => {
    consoleWarnMock = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    consoleWarnMock.mockRestore();
  });
  it('When Link.AppleZoom is used without asChild a warning is shown', async () => {
    await expect(
      async () =>
        await renderRouter({
          index: () => (
            <View testID="index-page">
              <Link href="/test">
                <Link.AppleZoom>Test</Link.AppleZoom>
              </Link>
            </View>
          ),
          test: () => <View testID="test-page" />,
        })
    ).rejects.toThrow(
      '[expo-router] Link must be used with `asChild` prop to enable zoom transitions.'
    );
  });
  it('When multiple children are passed to Link.AppleZoom a warning is shown', async () => {
    await renderRouter({
      index: () => (
        <View testID="index-page">
          <Link href="/test" asChild>
            <Link.AppleZoom>
              <Pressable />
              <Pressable />
            </Link.AppleZoom>
          </Link>
        </View>
      ),
      test: () => <View testID="test-page" />,
    });
    expect(screen.getByTestId('index-page')).toBeVisible();
    expect(consoleWarnMock).toHaveBeenCalledTimes(1);
    expect(consoleWarnMock).toHaveBeenCalledWith(
      '[expo-router] Link.ZoomTransitionSource only accepts a single child component. Please wrap multiple children in a View or another container component.'
    );
  });
  it('When external link is used with Link.AppleZoom, a warning is shown', async () => {
    await expect(
      async () =>
        await renderRouter({
          index: () => (
            <View testID="index-page">
              <Link href="http://example.com" asChild>
                <Link.AppleZoom>
                  <Pressable />
                </Link.AppleZoom>
              </Link>
            </View>
          ),
          test: () => <View testID="test-page" />,
        })
    ).rejects.toThrow('[expo-router] Zoom transitions can only be used with internal links.');
  });

  it('When multiple nested Link.AppleZoom components are used within same link an error is thrown', async () => {
    await expect(
      async () =>
        await renderRouter({
          index: () => (
            <View testID="index-page">
              <Link href="/test" asChild>
                <Link.AppleZoom>
                  <Link.AppleZoom>
                    <Pressable />
                  </Link.AppleZoom>
                </Link.AppleZoom>
              </Link>
            </View>
          ),
          test: () => <View testID="test-page" />,
        })
    ).rejects.toThrow(
      '[expo-router] Only one Link.ZoomTransitionSource can be used within a single Link component.'
    );
  });

  it('When multiple Link.AppleZoom components are used within same link an error is thrown', async () => {
    await expect(
      async () =>
        await renderRouter({
          index: () => (
            <View testID="index-page">
              <Link href="/test" asChild>
                <Pressable>
                  <Link.AppleZoom>
                    <Text>Test</Text>
                  </Link.AppleZoom>
                  <Link.AppleZoom>
                    <Text>Test 2</Text>
                  </Link.AppleZoom>
                </Pressable>
              </Link>
            </View>
          ),
          test: () => <View testID="test-page" />,
        })
    ).rejects.toThrow(
      '[expo-router] Only one Link.ZoomTransitionSource can be used within a single Link component.'
    );
  });

  it('can use Link.AppleZoom', async () => {
    await renderRouter({
      index: () => (
        <Link href="/test" asChild>
          <Link.AppleZoom>
            <Text>Test</Text>
          </Link.AppleZoom>
        </Link>
      ),
      test: () => <View testID="test-page" />,
    });
    expect(screen.getByText('Test')).toBeVisible();
    const linkTrigger = screen.getByText('Test');
    await act(() => fireEvent.press(linkTrigger));
    expect(screen.getByTestId('test-page')).toBeVisible();
    expect(consoleWarnMock).not.toHaveBeenCalled();
  });

  it('can render Link.AppleZoom in preview', async () => {
    await renderRouter({
      index: () => (
        <View testID="index-page">
          <HrefPreview href="/test" />
        </View>
      ),
      test: () => (
        <View testID="test-page">
          <Link href="/" asChild>
            <Link.AppleZoom>
              <Text>Index</Text>
            </Link.AppleZoom>
          </Link>
        </View>
      ),
    });
    expect(screen.getByTestId('index-page')).toBeVisible();
    expect(screen.getByTestId('test-page')).toBeVisible();
    expect(consoleWarnMock).not.toHaveBeenCalled();
  });
});
