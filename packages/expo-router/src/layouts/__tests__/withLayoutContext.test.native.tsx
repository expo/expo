import { render } from '@testing-library/react-native';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Button, Text } from 'react-native';

import { Route } from '../../Route';
import { router, useNavigation, withLayoutContext } from '../../index';
import {
  StackRouter,
  useNavigationBuilder,
  type DefaultNavigatorOptions,
  type EventMapBase,
  type NavigationProp,
  type ParamListBase,
  type StackNavigationState,
} from '../../react-navigation/native';
import { act, fireEvent, renderRouter, screen } from '../../testing-library';

type NavigatorProps = DefaultNavigatorOptions<
  ParamListBase,
  string | undefined,
  StackNavigationState<ParamListBase>,
  { title?: string; hidden?: boolean },
  EventMapBase,
  unknown
>;

function TestNavigator(props: NavigatorProps) {
  const { state, navigation, describe, descriptors, NavigationContent } = useNavigationBuilder(
    StackRouter,
    props
  );
  const active = descriptors[state.routes[state.index]!.key]!;
  const visibleRouteNames = state.routeNames.filter(
    (name) => !describe({ name, key: undefined }).options.hidden
  );

  return (
    <NavigationContent>
      {visibleRouteNames.map((name, index) => {
        const label = `${index + 1}. ${name}`;
        return (
          <Button
            key={name}
            title={label}
            accessibilityLabel={label}
            onPress={() => navigation.navigate(name)}
          />
        );
      })}
      <Text>Title: {active.options.title}</Text>
      <Text>Source: {active.routeSource}</Text>
      {active.render()}
    </NavigationContent>
  );
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('injects matching files when no screens are declared', async () => {
  const Layout = withLayoutContext(TestNavigator);

  await renderRouter({
    _layout: () => <Layout />,
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('places declared screens in JSX order before sorted inferred routes', async () => {
  const Layout = withLayoutContext(TestNavigator);

  await renderRouter({
    _layout: () => (
      <Layout>
        <Layout.Screen name="zebra" />
        <Layout.Screen name="alpha" />
      </Layout>
    ),
    details: () => <Text>Details</Text>,
    index: () => <Text>Home</Text>,
    alpha: () => <Text>Alpha</Text>,
    zebra: () => <Text>Zebra</Text>,
  });

  expect(screen.getByRole('button', { name: '1. zebra' })).toBeVisible();
  expect(screen.getByRole('button', { name: '2. alpha' })).toBeVisible();
  expect(screen.getByRole('button', { name: '3. index' })).toBeVisible();
  expect(screen.getByRole('button', { name: '4. details' })).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: '1. zebra' }));
  expect(screen.getByText('Zebra')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: '2. alpha' }));
  expect(screen.getByText('Alpha')).toBeVisible();
});

it('reports layout and filesystem screen sources in the active descriptor', async () => {
  const Layout = withLayoutContext(TestNavigator);

  await renderRouter({
    _layout: () => (
      <Layout>
        <Layout.Screen name="index" />
      </Layout>
    ),
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Source: layout')).toBeVisible();
  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByText('Source: filesystem')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Source: layout')).toBeVisible();
});

it('overrides navigator defaults with options from a screen declaration', async () => {
  const Layout = withLayoutContext(TestNavigator);

  await renderRouter({
    _layout: () => (
      <Layout screenOptions={{ title: 'Default title' }}>
        <Layout.Screen name="details" options={{ title: 'Detailed report' }} />
      </Layout>
    ),
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  expect(screen.getByText('Title: Default title')).toBeVisible();
  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByText('Title: Detailed report')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Title: Default title')).toBeVisible();
});

it('passes the matching route to a screen options callback', async () => {
  const Layout = withLayoutContext(TestNavigator);

  await renderRouter({
    _layout: () => (
      <Layout>
        <Layout.Screen name="index" options={{ title: 'Overview' }} />
        <Layout.Screen name="details" options={({ route }) => ({ title: `Page: ${route.name}` })} />
      </Layout>
    ),
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  expect(screen.getByText('Title: Overview')).toBeVisible();
  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByText('Title: Page: details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Title: Overview')).toBeVisible();
});

it('applies a directory screen declaration to its index file', async () => {
  const Layout = withLayoutContext(TestNavigator);

  await renderRouter({
    _layout: () => (
      <Layout>
        <Layout.Screen name="reports" options={{ title: 'Directory report' }} />
      </Layout>
    ),
    index: () => <Text>Home</Text>,
    'reports/index': () => <Text>Reports index</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  await act(() => router.push('/reports'));
  expect(screen.getByText('Reports index')).toBeVisible();
  expect(screen.getByText('Title: Directory report')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('renders nothing when the layout has no matched routes', async () => {
  const Layout = withLayoutContext(() => <Text>Navigator mounted</Text>);

  await render(
    <Route
      node={{
        type: 'layout',
        contextKey: './_layout.tsx',
        route: '',
        dynamic: null,
        children: [],
        loadRoute: () => ({ default: Layout }),
      }}
      params={undefined}>
      <Text>Layout sibling</Text>
      <Layout />
    </Route>
  );

  expect(screen.getByText('Layout sibling')).toBeVisible();
  expect(screen.queryByText('Navigator mounted')).toBeNull();
});

it('warns and skips an unknown declaration before a valid match', async () => {
  const Layout = withLayoutContext(TestNavigator);
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      'team/_layout': () => (
        <Layout>
          <Layout.Screen name="missing" options={{ title: 'Missing team' }} />
          <Layout.Screen name="index" options={{ title: 'Team overview' }} />
        </Layout>
      ),
      'team/index': () => <Text>Team Home</Text>,
    },
    { initialUrl: '/team' }
  );

  expect(warn).toHaveBeenCalledWith(
    '[Layout children]: No route named "missing" exists in nested children:',
    ['index']
  );
  expect(screen.getByText('Team Home')).toBeVisible();
  expect(screen.getByText('Title: Team overview')).toBeVisible();
  expect(screen.getByRole('button', { name: '1. index' })).toBeVisible();
  expect(screen.getAllByRole('button')).toHaveLength(1);
});

it('warns about an extraneous declaration after all routes are matched', async () => {
  const Layout = withLayoutContext(TestNavigator);
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      'team/_layout': () => (
        <Layout>
          <Layout.Screen name="index" options={{ title: 'Team overview' }} />
          <Layout.Screen name="missing" options={{ title: 'Missing team' }} />
        </Layout>
      ),
      'team/index': () => <Text>Team Home</Text>,
    },
    { initialUrl: '/team' }
  );

  expect(warn).toHaveBeenCalledWith(
    '[Layout children]: Too many screens defined. Route "missing" is extraneous.'
  );
  expect(screen.getByText('Team Home')).toBeVisible();
  expect(screen.getByText('Title: Team overview')).toBeVisible();
  expect(screen.getByRole('button', { name: '1. index' })).toBeVisible();
  expect(screen.getAllByRole('button')).toHaveLength(1);
});

it('warns and ignores children that are not screen declarations', async () => {
  const Layout = withLayoutContext(TestNavigator);
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      'team/_layout': () => (
        <Layout>
          <Text>Unexpected layout child</Text>
          <Layout.Screen name="index" />
        </Layout>
      ),
      'team/index': () => <Text>Team Home</Text>,
    },
    { initialUrl: '/team' }
  );

  expect(warn).toHaveBeenCalledWith(
    'Layout children must be of type Screen, all other children are ignored. To use custom children, create a custom <Layout />. Update Layout Route at: "app/team/_layout"'
  );
  expect(screen.getByText('Team Home')).toBeVisible();
  expect(screen.queryByText('Unexpected layout child')).toBeNull();
});

// TODO(SDK 59): A screen declaration without a `name` prop throws instead of warning.
it.skip('rejects a screen declaration with an omitted name', async () => {
  const Layout = withLayoutContext(TestNavigator);

  await expect(
    renderRouter(
      {
        'team/_layout': () => (
          <Layout>
            <Layout.Screen />
          </Layout>
        ),
        'team/index': () => <Text>Team Home</Text>,
      },
      { initialUrl: '/team' }
    )
  ).rejects.toThrow(
    new Error(
      '<Screen /> component in `default export` at `app/team/_layout` must have a `name` prop when used as a child of a Layout Route.'
    )
  );
});

it('rejects declaring the same route by both directory and index name', async () => {
  const Layout = withLayoutContext(TestNavigator);

  await expect(
    renderRouter({
      _layout: () => (
        <Layout>
          <Layout.Screen name="reports" />
          <Layout.Screen name="reports/index" />
        </Layout>
      ),
      index: () => <Text>Home</Text>,
      'reports/index': () => <Text>Reports index</Text>,
    })
  ).rejects.toThrow(new Error('Screen names must be unique: reports,reports'));
});

it('rejects replacing a file-owned screen component from a declaration', async () => {
  const Layout = withLayoutContext(TestNavigator);
  // Spreading the extra prop simulates a JavaScript caller passing its own component.
  const screenProps = { name: 'index', component: () => <Text>Replacement</Text> };

  await expect(
    renderRouter(
      {
        'team/_layout': () => (
          <Layout>
            <Layout.Screen {...screenProps} />
          </Layout>
        ),
        'team/index': () => <Text>Team Home</Text>,
      },
      { initialUrl: '/team' }
    )
  ).rejects.toThrow(
    new Error(
      '<Screen /> component in `default export` at `app/team/_layout` must not have a `children`, `component`, or `getComponent` prop when used as a child of a Layout Route'
    )
  );
});

it('rejects replacing a file-owned screen with getComponent from a declaration', async () => {
  const Layout = withLayoutContext(TestNavigator);
  // Spreading the extra prop simulates a JavaScript caller passing its own component.
  const screenProps = { name: 'index', getComponent: () => () => <Text>Replacement</Text> };

  await expect(
    renderRouter(
      {
        'team/_layout': () => (
          <Layout>
            <Layout.Screen {...screenProps} />
          </Layout>
        ),
        'team/index': () => <Text>Team Home</Text>,
      },
      { initialUrl: '/team' }
    )
  ).rejects.toThrow(
    new Error(
      '<Screen /> component in `default export` at `app/team/_layout` must not have a `children`, `component`, or `getComponent` prop when used as a child of a Layout Route'
    )
  );
});

it('rejects replacing a file-owned screen with children from a declaration', async () => {
  const Layout = withLayoutContext(TestNavigator);
  // Spreading the extra prop simulates a JavaScript caller passing its own component.
  const screenProps = { name: 'index', children: () => <Text>Replacement</Text> };

  await expect(
    renderRouter(
      {
        'team/_layout': () => (
          <Layout>
            <Layout.Screen {...screenProps} />
          </Layout>
        ),
        'team/index': () => <Text>Team Home</Text>,
      },
      { initialUrl: '/team' }
    )
  ).rejects.toThrow(
    new Error(
      '<Screen /> component in `default export` at `app/team/_layout` must not have a `children`, `component`, or `getComponent` prop when used as a child of a Layout Route'
    )
  );
});

it('keeps a guard associated with its screen after the processor reorders screens', async () => {
  const Layout = withLayoutContext(TestNavigator, (screens) => [...screens].reverse());
  const privateMount = jest.fn();

  await renderRouter(
    {
      _layout: function RootLayout() {
        const [allowed, setAllowed] = useState(false);
        return (
          <>
            <Button
              title="Grant access"
              accessibilityLabel="Grant access"
              onPress={() => setAllowed(true)}
            />
            <Layout>
              <Layout.Screen name="index" />
              <Layout.Protected guard={allowed} redirectTo="/login">
                <Layout.Screen name="private" />
              </Layout.Protected>
            </Layout>
          </>
        );
      },
      index: () => <Text>Home</Text>,
      private: function Private() {
        useEffect(() => {
          privateMount();
        }, []);
        return <Text>Private content</Text>;
      },
      login: () => <Text>Login</Text>,
    },
    { initialUrl: '/private' }
  );

  expect(screen.getByText('Login')).toBeVisible();
  expect(privateMount).toHaveBeenCalledTimes(0);
  expect(screen.getByRole('button', { name: '1. index' })).toBeVisible();
  expect(screen.queryByRole('button', { name: /^\d+\. private$/ })).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Grant access' }));
  await fireEvent.press(screen.getByRole('button', { name: '1. private' }));
  expect(screen.getByText('Private content')).toBeVisible();
  expect(privateMount).toHaveBeenCalledTimes(1);
});

it('applies processor order before appending inferred routes', async () => {
  const Layout = withLayoutContext(TestNavigator, (screens) => [...screens].reverse());

  await renderRouter({
    _layout: () => (
      <Layout>
        <Layout.Screen name="alpha" />
        <Layout.Screen name="zebra" />
      </Layout>
    ),
    index: () => <Text>Home</Text>,
    alpha: () => <Text>Alpha</Text>,
    zebra: () => <Text>Zebra</Text>,
  });

  expect(screen.getByRole('button', { name: '1. zebra' })).toBeVisible();
  expect(screen.getByRole('button', { name: '2. alpha' })).toBeVisible();
  expect(screen.getByRole('button', { name: '3. index' })).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: '2. alpha' }));
  expect(screen.getByText('Alpha')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: '3. index' }));
  expect(screen.getByText('Home')).toBeVisible();
});

it('lets the processor read and update options for declared screens', async () => {
  const Layout = withLayoutContext(TestNavigator, (screens) => {
    const names = screens.map(({ name }) => name).join(', ');
    return screens.map(({ options, ...declaration }) => {
      const title = typeof options !== 'function' && options?.title;
      return { ...declaration, options: { title: `${title} (processed: ${names})` } };
    });
  });

  await renderRouter({
    _layout: () => (
      <Layout screenOptions={{ title: 'Default title' }}>
        <Layout.Screen name="details" options={{ title: 'Original detail' }} />
      </Layout>
    ),
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Title: Default title')).toBeVisible();
  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByText('Title: Original detail (processed: details)')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Title: Default title')).toBeVisible();
});

it('rejects a processor that adds a screen name', async () => {
  const Layout = withLayoutContext(TestNavigator, (screens) => [...screens, { name: 'three' }]);

  await expect(
    renderRouter({
      _layout: () => (
        <Layout>
          <Layout.Screen name="index" />
          <Layout.Screen name="two" />
        </Layout>
      ),
      index: () => <Text>Home</Text>,
      two: () => <Text>Two</Text>,
    })
  ).rejects.toThrow(
    new Error(
      '`processScreens` must not add, remove, rename, or duplicate screens. Received: ["index","two","three"]. Expected: ["index","two"].'
    )
  );
});

it('rejects a processor that removes a screen name', async () => {
  const Layout = withLayoutContext(TestNavigator, (screens) => screens.slice(1));

  await expect(
    renderRouter({
      _layout: () => (
        <Layout>
          <Layout.Screen name="index" />
          <Layout.Screen name="two" />
        </Layout>
      ),
      index: () => <Text>Home</Text>,
      two: () => <Text>Two</Text>,
    })
  ).rejects.toThrow(
    new Error(
      '`processScreens` must not add, remove, rename, or duplicate screens. Received: ["two"]. Expected: ["index","two"].'
    )
  );
});

it('rejects a processor that renames a screen in place', async () => {
  const Layout = withLayoutContext(TestNavigator, (screens) => {
    screens[0] = { ...screens[0], name: 'three' };
    return screens;
  });

  await expect(
    renderRouter({
      _layout: () => (
        <Layout>
          <Layout.Screen name="index" />
          <Layout.Screen name="two" />
        </Layout>
      ),
      index: () => <Text>Home</Text>,
      two: () => <Text>Two</Text>,
    })
  ).rejects.toThrow(
    new Error(
      '`processScreens` must not add, remove, rename, or duplicate screens. Received: ["three","two"]. Expected: ["index","two"].'
    )
  );
});

it('rejects a processor that replaces a screen name with a duplicate', async () => {
  const Layout = withLayoutContext(TestNavigator, (screens) => [screens[0]!, screens[0]!]);

  await expect(
    renderRouter({
      _layout: () => (
        <Layout>
          <Layout.Screen name="index" />
          <Layout.Screen name="two" />
        </Layout>
      ),
      index: () => <Text>Home</Text>,
      two: () => <Text>Two</Text>,
    })
  ).rejects.toThrow(
    new Error(
      '`processScreens` must not add, remove, rename, or duplicate screens. Received: ["index","index"]. Expected: ["index","two"].'
    )
  );
});

it('rejects a processor that duplicates a name while keeping all original names', async () => {
  const Layout = withLayoutContext(TestNavigator, (screens) => [screens[0]!, ...screens]);

  await expect(
    renderRouter({
      _layout: () => (
        <Layout>
          <Layout.Screen name="index" />
          <Layout.Screen name="two" />
        </Layout>
      ),
      index: () => <Text>Home</Text>,
      two: () => <Text>Two</Text>,
    })
  ).rejects.toThrow(
    new Error(
      '`processScreens` must not add, remove, rename, or duplicate screens. Received: ["index","index","two"]. Expected: ["index","two"].'
    )
  );
});

it('calls a declared screen focus listener on each visit', async () => {
  const Layout = withLayoutContext(TestNavigator);

  await renderRouter({
    _layout: function RootLayout() {
      const [focusCount, setFocusCount] = useState(0);
      return (
        <>
          <Text>Details focused: {focusCount}</Text>
          <Layout>
            <Layout.Screen
              name="details"
              listeners={{ focus: () => setFocusCount((count) => count + 1) }}
            />
          </Layout>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  expect(screen.getByText('Details focused: 0')).toBeVisible();
  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByText('Details focused: 1')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Details focused: 1')).toBeVisible();
  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.getByText('Details focused: 2')).toBeVisible();
});

it('uses inferred routes when a JavaScript processor returns undefined', async () => {
  // JavaScript callers can return undefined even though the processor type requires an array.
  const Layout = withLayoutContext(TestNavigator, () => undefined as never);

  await renderRouter({
    _layout: () => (
      <Layout>
        <Layout.Screen name="index" />
        <Layout.Screen name="two" />
      </Layout>
    ),
    index: () => <Text>Home</Text>,
    two: () => <Text>Two</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Source: filesystem')).toBeVisible();
  await act(() => router.push('/two'));
  expect(screen.getByText('Two')).toBeVisible();
});

it('forwards a ref to the wrapped navigator', async () => {
  type NavigatorHandle = { reveal(): void };
  const RefNavigator = forwardRef<NavigatorHandle, NavigatorProps>((props, ref) => {
    const [revealed, setRevealed] = useState(false);
    useImperativeHandle(ref, () => ({ reveal: () => setRevealed(true) }), []);
    return (
      <>
        {revealed && <Text>Navigator revealed</Text>}
        <TestNavigator {...props} />
      </>
    );
  });
  const Layout = withLayoutContext(RefNavigator);

  await renderRouter({
    _layout: function RootLayout() {
      const navigatorRef = useRef<NavigatorHandle>(null);
      return (
        <>
          <Button
            title="Reveal navigator"
            accessibilityLabel="Reveal navigator"
            onPress={() => navigatorRef.current?.reveal()}
          />
          <Layout ref={navigatorRef} />
        </>
      );
    },
    index: () => <Text>Home</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Navigator revealed')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Reveal navigator' }));
  expect(screen.getByText('Navigator revealed')).toBeVisible();
});

it('lets a descendant locate the wrapped navigator by layout path', async () => {
  const Layout = withLayoutContext(TestNavigator);

  await renderRouter(
    {
      'team/_layout': () => <Layout />,
      'team/details': () => <Text>Team details</Text>,
      'team/members/_layout': () => <Layout />,
      'team/members/index': function Members() {
        const navigation = useNavigation<NavigationProp<{ details: undefined }>>('/team');
        return (
          <Button
            title="Open team details"
            accessibilityLabel="Open team details"
            onPress={() => navigation.navigate('details')}
          />
        );
      },
    },
    { initialUrl: '/team/members' }
  );

  await fireEvent.press(screen.getByRole('button', { name: 'Open team details' }));
  expect(screen.getByText('Team details')).toBeVisible();
});
