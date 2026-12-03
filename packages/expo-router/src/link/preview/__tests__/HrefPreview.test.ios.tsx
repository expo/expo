import { act, fireEvent, screen } from '@testing-library/react-native';
import { act as reactAct, use, useEffect, type PropsWithChildren } from 'react';
import { Button, View, Text } from 'react-native';
import { ScreenStackItem as _ScreenStackItem } from 'react-native-screens';

import { unstable_useIsNavigating } from '../../../exports';
import { useCompositionOption } from '../../../fork/native-stack/composition-options';
import {
  useGlobalSearchParams,
  useLocalSearchParams,
  usePathname,
  useRouter,
  useSegments,
} from '../../../hooks';
import { router } from '../../../imperative-api';
import { Stack } from '../../../layouts/Stack';
import type { NavigationProp } from '../../../react-navigation/native';
import { renderRouter } from '../../../testing-library';
import { useNavigation } from '../../../useNavigation';
import { ZoomTransitionEnabler } from '../../zoom/ZoomTransitionEnabler';
import { usePreventZoomTransitionDismissal } from '../../zoom/usePreventZoomTransitionDismissal';
import { ZoomTransitionTargetContext } from '../../zoom/zoom-transition-context';
import { HrefPreview } from '../HrefPreview';
import { LinkZoomTransitionEnabler } from '../native';

jest.mock('../native', () => {
  const actual = jest.requireActual('../native') as typeof import('../native');
  return { ...actual, LinkZoomTransitionEnabler: jest.fn(() => null) };
});

const MockedLinkZoomTransitionEnabler = LinkZoomTransitionEnabler as jest.MockedFunction<
  typeof LinkZoomTransitionEnabler
>;

jest.mock('react-native-screens', () => {
  const actualScreens = jest.requireActual(
    'react-native-screens'
  ) as typeof import('react-native-screens');
  return {
    ...actualScreens,
    ScreenStackItem: jest.fn((props) => <actualScreens.ScreenStackItem {...props} />),
  };
});

const ScreenStackItem = _ScreenStackItem as jest.MockedFunction<typeof _ScreenStackItem>;

afterEach(() => {
  ScreenStackItem.mockClear();
  MockedLinkZoomTransitionEnabler.mockClear();
});

it.each([
  { visible: 'foo', hidden: 'bar' },
  { visible: 'bar', hidden: 'foo' },
])('renders preview for $visible href', async ({ visible, hidden }) => {
  await renderRouter({
    index: () => (
      <View testID="index">
        <HrefPreview href={`/${visible}`} />
      </View>
    ),
    foo: () => <View testID="foo" />,
    bar: () => <View testID="bar" />,
  });

  expect(screen.getByTestId(visible)).toBeVisible();
  expect(screen.queryByTestId(hidden)).toBeFalsy();
});

it.each([
  { visible: 'foo', hidden: 'foo/bar' },
  { visible: 'foo/bar', hidden: 'foo' },
])('renders preview for $visible in nested stack href', async ({ visible, hidden }) => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <View testID="index">
        <HrefPreview href={`/${visible}`} />
      </View>
    ),
    'foo/_layout': () => <Stack />,
    'foo/index': () => <View testID="foo" />,
    'foo/bar': () => <View testID="foo/bar" />,
  });

  expect(screen.getByTestId(visible)).toBeVisible();
  expect(await screen.queryByTestId(hidden)).toBeFalsy();
});

it.each([
  { paramA: 'foo', paramB: 'bar' },
  { paramA: '123', paramB: 'aBcD' },
])(
  'renders preview for route with params [paramA=$paramA, paramB=$paramB]',
  async ({ paramA, paramB }) => {
    const ParamsComponent = () => {
      const globalParams = useGlobalSearchParams();
      const localParams = useLocalSearchParams();
      return (
        <View testID="params-route">
          <Text testID="local-paramA">{localParams.paramA}</Text>
          <Text testID="local-paramB">{localParams.paramB}</Text>
          <Text testID="global-paramA">{globalParams.paramA}</Text>
          <Text testID="global-paramB">{globalParams.paramB}</Text>
        </View>
      );
    };
    await renderRouter({
      index: () => (
        <View testID="index">
          <HrefPreview href={`/${paramA}/${paramB}`} />
        </View>
      ),
      '[paramA]/[paramB]': ParamsComponent,
    });

    expect(screen.getByTestId('params-route')).toBeVisible();
    expect(screen.getByTestId('local-paramA')).toHaveTextContent(paramA);
    expect(screen.getByTestId('local-paramB')).toHaveTextContent(paramB);
    expect(screen.getByTestId('global-paramA')).toHaveTextContent(paramA);
    expect(screen.getByTestId('global-paramB')).toHaveTextContent(paramB);
  }
);

it('renders correct preview for relative path', async () => {
  await renderRouter(
    {
      index: () => <View testID="index" />,
      'inner/_layout': () => <Stack />,
      'inner/index': () => (
        <View testID="inner">
          <HrefPreview href="../foo" />
        </View>
      ),
      foo: () => <View testID="foo" />,
      bar: () => <View testID="bar" />,
    },
    { initialUrl: '/inner' }
  );

  expect(screen.getByTestId('inner')).toBeVisible();
  expect(screen.getByTestId('foo')).toBeVisible();
  expect(screen.queryByTestId('bar')).toBeFalsy();
});

it('usePathname() returns the correct path', async () => {
  const FooComponent = () => {
    const pathname = usePathname();
    return (
      <View>
        <Text testID="pathname">{pathname}</Text>
      </View>
    );
  };
  await renderRouter({
    index: () => (
      <View testID="index">
        <HrefPreview href="/foo" />
      </View>
    ),
    foo: FooComponent,
  });

  expect(screen.getByTestId('pathname')).toBeVisible();
  expect(screen.getByTestId('pathname')).toHaveTextContent('/foo');
});

it('useSegments() returns the correct path', async () => {
  const FooComponent = () => {
    const segments = useSegments();
    return (
      <View>
        <Text testID="segments">{JSON.stringify(segments)}</Text>
      </View>
    );
  };
  await renderRouter({
    index: () => (
      <View testID="index">
        <HrefPreview href="/foo" />
      </View>
    ),
    foo: FooComponent,
  });

  expect(screen.getByTestId('segments')).toBeVisible();
  expect(screen.getByTestId('segments')).toHaveTextContent(JSON.stringify(['foo']));
});

describe('useNavigation in preview', () => {
  let consoleWarnSpy: jest.SpyInstance;

  beforeEach(() => {
    consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleWarnSpy.mockRestore();
  });

  it('navigation.navigate navigates in host view', async () => {
    const NavigationSetter = ({ children }: PropsWithChildren) => {
      const navigation = useNavigation<NavigationProp<{ foo: unknown }>>();
      useEffect(() => {
        navigation.navigate('foo');
      }, []);
      return <View testID="nav-setter">{children}</View>;
    };
    await renderRouter({
      index: () => (
        <NavigationSetter>
          <HrefPreview href="/preview" />
        </NavigationSetter>
      ),
      preview: () => <View testID="preview" />,
      foo: () => <View testID="foo" />,
    });

    expect(screen.getByTestId('foo')).toBeVisible();
    expect(screen.queryByTestId('index')).toBeFalsy();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it('navigation.navigate does not navigate in preview', async () => {
    const NavigationSetter = ({ children }: PropsWithChildren) => {
      const navigation = useNavigation<NavigationProp<{ foo: unknown }>>();
      useEffect(() => {
        navigation.navigate('foo');
      }, []);
      return <View testID="nav-setter">{children}</View>;
    };
    await renderRouter({
      index: () => (
        <View testID="index">
          <HrefPreview href="/preview" />
        </View>
      ),
      preview: () => <NavigationSetter />,
      foo: () => <View testID="foo" />,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(screen.queryByTestId('foo')).toBeFalsy();
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
    expect(consoleWarnSpy).toHaveBeenLastCalledWith(
      "navigation.navigate should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'."
    );
  });
});

describe('useRouter in preview', () => {
  let consoleWarnSpy: jest.SpyInstance;

  beforeEach(() => {
    consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleWarnSpy.mockRestore();
  });

  it('router.push should not push in preview', async () => {
    const ComponentWithPush = () => {
      const router = useRouter();
      useEffect(() => {
        router.push('/foo');
      }, [router]);
      return <View testID="component-with-push" />;
    };
    await renderRouter({
      index: () => (
        <View testID="index">
          <HrefPreview href="/preview" />
        </View>
      ),
      preview: ComponentWithPush,
      foo: () => <View testID="foo" />,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(screen.queryByTestId('foo')).toBeFalsy();
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
    expect(consoleWarnSpy).toHaveBeenLastCalledWith(
      "router.push should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'."
    );
  });

  it('keeps the host screen and history when the preview hook navigates', async () => {
    await renderRouter({
      _layout: () => <Stack />,
      index: () => (
        <>
          <Text>Home</Text>
          <HrefPreview href="/preview" />
        </>
      ),
      preview: function Preview() {
        const router = useRouter();
        return (
          <Button
            title="Open About from preview"
            accessibilityLabel="Open About from preview"
            onPress={() => router.navigate('/about')}
          />
        );
      },
      about: () => <Text>About</Text>,
    });

    await fireEvent.press(screen.getByLabelText('Open About from preview'));
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.queryByText('About', { includeHiddenElements: true })).toBeNull();
    expect(router.canGoBack()).toBe(false);
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      "router.navigate should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'."
    );
  });

  it('keeps the host history when a previewed screen calls Back', async () => {
    await renderRouter({
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      details: function Details() {
        const { back } = useRouter();
        return (
          <>
            <Text>Details</Text>
            <Button title="Host Back" accessibilityLabel="Host Back" onPress={() => back()} />
            <HrefPreview href="/preview" />
          </>
        );
      },
      preview: function Preview() {
        const { back } = useRouter();
        useEffect(() => {
          back();
        }, [back]);
        return <Text>Preview content</Text>;
      },
    });

    await act(() => router.push('/details'));
    expect(screen.getByText('Preview content')).toBeVisible();
    expect(screen.getByText('Details')).toBeVisible();
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      "router.back should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'."
    );

    await fireEvent.press(screen.getByLabelText('Host Back'));
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.queryByText('Preview content', { includeHiddenElements: true })).toBeNull();
  });

  it('keeps the host screen when useRouter tries to replace from a preview', async () => {
    await renderRouter({
      index: () => (
        <View>
          <Text>Home</Text>
          <HrefPreview href="/preview" />
        </View>
      ),
      preview: function Preview() {
        const router = useRouter();
        return <Button title="Replace from preview" onPress={() => router.replace('/target')} />;
      },
      target: () => <Text>Target</Text>,
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Replace from preview' }));

    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.queryByText('Target', { includeHiddenElements: true })).toBeNull();
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      "router.replace should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'."
    );
  });

  it('ignores a hook transition mode change from a previewed screen', async () => {
    const details = Promise.withResolvers<string>();
    const root = await renderRouter({
      _layout: {
        default: function Layout() {
          return (
            <>
              <Text testID="pending">{String(unstable_useIsNavigating())}</Text>
              <Stack />
            </>
          );
        },
        SuspenseFallback: () => <Text>Loading details</Text>,
      },
      index: () => (
        <>
          <Text>Home</Text>
          <HrefPreview href="/preview" />
        </>
      ),
      preview: function Preview() {
        const previewRouter = useRouter();
        return (
          <Button
            title="Enable transitions from preview"
            onPress={() => previewRouter.setTransitionMode('always')}
          />
        );
      },
      details: function Details() {
        return <Text>{use(details.promise)}</Text>;
      },
    });

    try {
      await fireEvent.press(
        screen.getByRole('button', { name: 'Enable transitions from preview' })
      );
      expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        "router.setTransitionMode should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'."
      );

      const navigation = reactAct(() => router.push('/details'));
      try {
        expect(screen.getByText('Loading details')).toBeVisible();
        expect(screen.getByTestId('pending')).toHaveTextContent('false');
        expect(screen.queryByText('Home')).toBeNull();
      } finally {
        await act(() => details.resolve('Details'));
        await navigation;
      }

      expect(screen.getByText('Details')).toBeVisible();
      await act(() => router.back());
      expect(screen.getByText('Home')).toBeVisible();
    } finally {
      await root.unmount();
      router.setTransitionMode('preload-only');
    }
  });
});

it('Renders not found for not existing href', async () => {
  await renderRouter({
    index: () => (
      <View testID="index">
        <HrefPreview href="/preview" />
      </View>
    ),
    '+not-found': () => <View testID="not-found" />,
    foo: () => <View testID="foo" />,
  });

  expect(screen.getByTestId('not-found')).toBeVisible();
});

describe('Setting Stack.Screen options in preview', () => {
  let consoleWarnSpy: jest.SpyInstance;

  beforeEach(() => {
    consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleWarnSpy.mockRestore();
  });

  it('can use Stack.Screen inside screen presented in HrefPreview', async () => {
    const headerTitle = jest.fn(() => null);
    await renderRouter({
      _layout: () => <Stack screenOptions={{ headerTitle }} />,
      index: () => (
        <View testID="index">
          <HrefPreview href="/preview" />
        </View>
      ),
      preview: () => (
        <View testID="preview">
          <Stack.Screen options={{ title: 'preview', headerShown: true }} />
        </View>
      ),
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(screen.getByTestId('preview')).toBeVisible();
    expect(headerTitle.mock.calls).toStrictEqual([
      [{ tintColor: 'rgb(0, 122, 255)', children: 'index' }],
    ]);
    expect(consoleWarnSpy).toHaveBeenCalled();
  });
});

describe('Stack Composition API', () => {
  it('does not throw when useCompositionOption is directly called inside HrefPreview', async () => {
    function PreviewScreen() {
      useCompositionOption({ title: 'Direct Hook Title' });
      return <View testID="preview" />;
    }

    await renderRouter({
      _layout: () => <Stack />,
      index: () => (
        <View testID="index">
          <HrefPreview href="/preview" />
        </View>
      ),
      preview: PreviewScreen,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(screen.getByTestId('preview')).toBeVisible();
  });

  it('does not set options when useCompositionOption is directly called inside HrefPreview', async () => {
    function PreviewScreen() {
      useCompositionOption({ title: 'Direct Hook Title' });
      return <View testID="preview" />;
    }

    await renderRouter({
      _layout: () => <Stack />,
      index: () => (
        <View testID="index">
          <HrefPreview href="/preview" />
        </View>
      ),
      preview: PreviewScreen,
    });

    // Only one ScreenStackItem call (initial render for the index screen)
    expect(ScreenStackItem).toHaveBeenCalledTimes(1);
    // Index screen title is unchanged — preview composition options did not leak
    expect(ScreenStackItem.mock.calls[0]![0].headerConfig?.title).toBe('index');
  });

  const cases = [
    {
      name: 'Stack.Screen.Title',
      component: () => <Stack.Screen.Title>Preview Title</Stack.Screen.Title>,
    },
    {
      name: 'Stack.Screen.BackButton',
      component: () => <Stack.Screen.BackButton hidden />,
    },
    {
      name: 'Stack.Header',
      component: () => <Stack.Header hidden />,
    },
    {
      name: 'Stack.SearchBar',
      component: () => <Stack.SearchBar placeholder="Search" />,
    },
    {
      name: 'Stack.Toolbar (right)',
      component: () => (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button onPress={() => {}} />
        </Stack.Toolbar>
      ),
    },
    {
      name: 'Stack.Toolbar (bottom)',
      component: () => (
        <Stack.Toolbar>
          <Stack.Toolbar.Button onPress={() => {}} />
        </Stack.Toolbar>
      ),
    },
  ];

  it.each(cases)(
    'does not throw when $name is used inside HrefPreview',
    async ({ component: CompositionComponent }) => {
      await renderRouter({
        _layout: () => <Stack />,
        index: () => (
          <View testID="index">
            <HrefPreview href="/preview" />
          </View>
        ),
        preview: () => (
          <View testID="preview">
            <CompositionComponent />
          </View>
        ),
      });

      expect(screen.getByTestId('index')).toBeVisible();
      expect(screen.getByTestId('preview')).toBeVisible();
    }
  );

  it.each(cases)(
    'does not set options when $name is used inside HrefPreview',
    async ({ component: CompositionComponent }) => {
      await renderRouter({
        _layout: () => <Stack />,
        index: () => (
          <View testID="index">
            <HrefPreview href="/preview" />
          </View>
        ),
        preview: () => (
          <View testID="preview">
            <CompositionComponent />
          </View>
        ),
      });

      // Only one ScreenStackItem call (initial render for the index screen)
      expect(ScreenStackItem).toHaveBeenCalledTimes(1);
      // Index screen title is unchanged — preview composition options did not leak
      expect(ScreenStackItem.mock.calls[0]![0].headerConfig?.title).toBe('index');
    }
  );
});

describe('usePreventZoomTransitionDismissal in preview', () => {
  let consoleWarnSpy: jest.SpyInstance;

  beforeEach(() => {
    consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleWarnSpy.mockRestore();
  });

  it('does not throw when called inside HrefPreview', async () => {
    function PreviewScreen() {
      usePreventZoomTransitionDismissal();
      return <View testID="preview" />;
    }

    await renderRouter({
      _layout: () => <Stack />,
      index: () => (
        <View testID="index">
          <HrefPreview href="/preview" />
        </View>
      ),
      preview: PreviewScreen,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(screen.getByTestId('preview')).toBeVisible();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it('does not throw with dismissalBoundsRect option', async () => {
    function PreviewScreen() {
      usePreventZoomTransitionDismissal({
        unstable_dismissalBoundsRect: { minX: 0, maxX: 100, minY: 0, maxY: 200 },
      });
      return <View testID="preview" />;
    }

    await renderRouter({
      _layout: () => <Stack />,
      index: () => (
        <View testID="index">
          <HrefPreview href="/preview" />
        </View>
      ),
      preview: PreviewScreen,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(screen.getByTestId('preview')).toBeVisible();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });
});

describe('ZoomTransitionEnabler in preview', () => {
  it('does not render LinkZoomTransitionEnabler', async () => {
    const routeWithZoomParams = {
      key: 'preview-key',
      name: 'preview',
      params: {
        __internal_expo_router_zoom_transition_source_id: 'source-123',
        __internal_expo_router_zoom_transition_screen_id: 'preview-key',
      },
    };

    function PreviewScreen() {
      return (
        <View testID="preview">
          <ZoomTransitionEnabler route={routeWithZoomParams} />
        </View>
      );
    }

    await renderRouter({
      _layout: () => <Stack />,
      index: () => (
        <View testID="index">
          <HrefPreview href="/preview" />
        </View>
      ),
      preview: PreviewScreen,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(screen.getByTestId('preview')).toBeVisible();
    expect(MockedLinkZoomTransitionEnabler).not.toHaveBeenCalled();
  });

  it('does not call addEnabler or setDismissalBoundsRect', async () => {
    const addEnabler = jest.fn();
    const removeEnabler = jest.fn();
    const setDismissalBoundsRect = jest.fn();
    const routeWithZoomParams = {
      key: 'preview-key',
      name: 'preview',
      params: {
        __internal_expo_router_zoom_transition_source_id: 'source-123',
        __internal_expo_router_zoom_transition_screen_id: 'preview-key',
      },
    };

    function PreviewScreen() {
      return (
        <ZoomTransitionTargetContext
          value={{
            identifier: 'source-123',
            dismissalBoundsRect: null,
            setDismissalBoundsRect,
            addEnabler,
            removeEnabler,
            hasEnabler: false,
          }}>
          <View testID="preview">
            <ZoomTransitionEnabler route={routeWithZoomParams} />
          </View>
        </ZoomTransitionTargetContext>
      );
    }

    await renderRouter({
      _layout: () => <Stack />,
      index: () => (
        <View testID="index">
          <HrefPreview href="/preview" />
        </View>
      ),
      preview: PreviewScreen,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(screen.getByTestId('preview')).toBeVisible();
    expect(addEnabler).not.toHaveBeenCalled();
    expect(setDismissalBoundsRect).not.toHaveBeenCalled();
  });
});
