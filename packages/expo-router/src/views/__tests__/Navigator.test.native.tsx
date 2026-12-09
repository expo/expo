import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { createContext, use, useEffect, useMemo, useState } from 'react';
import { Button, Text, View } from 'react-native';

import {
  extendRouterActions,
  Navigator,
  router,
  RouterActionHandling,
  StackRouter,
  useIsFocused,
  useLocalSearchParams,
  useRouter,
  type ErrorBoundaryProps,
} from '../../exports';
import { Stack } from '../../layouts/Stack';
import {
  StackActions,
  TabActions,
  TabRouter,
  useNavigationState,
} from '../../react-navigation/native';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('renders the focused file route inside the custom layout', async () => {
  function Chrome() {
    const [label, setLabel] = useState('Mark layout');
    return <Button title={label} onPress={() => setLabel('Marked layout')} />;
  }

  await renderRouter({
    _layout: () => (
      <Navigator>
        <Chrome />
        <View>
          <Navigator.Slot />
        </View>
      </Navigator>
    ),
    index: function Home() {
      const router = useRouter();
      return <Button title="Open user" onPress={() => router.push('/users/42?tab=activity')} />;
    },
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams<{ id: string; tab: string }>();
      return (
        <>
          <Text>User {id}</Text>
          <Text>Selected tab: {tab}</Text>
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: /^Mark layout$/i }));
  await fireEvent.press(screen.getByRole('button', { name: /^Open user$/i }));

  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Selected tab: activity')).toBeVisible();
  expect(screen.getByRole('button', { name: /^Marked layout$/i })).toBeVisible();
  expect(
    screen.queryByRole('button', { name: /^Open user$/i, includeHiddenElements: true })
  ).toBeNull();

  await act(() => router.back());
  expect(screen.getByRole('button', { name: /^Open user$/i })).toBeVisible();
  expect(screen.getByRole('button', { name: /^Marked layout$/i })).toBeVisible();
});

it('keeps declared screen order and discovers undeclared routes', async () => {
  function RouteList() {
    const { state } = Navigator.useContext();
    return <Text>{state.routeNames.slice(0, 3).join(', ')}</Text>;
  }

  await renderRouter({
    _layout: () => (
      <Navigator>
        <Navigator.Screen name="catalog" />
        <Navigator.Screen name="index" />
        <RouteList />
        <Navigator.Slot />
      </Navigator>
    ),
    index: () => <Text>Home</Text>,
    catalog: () => <Text>Catalog</Text>,
    beta: () => <Text>Beta</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('catalog, index, beta')).toBeVisible();

  await act(() => router.push('/beta'));
  expect(screen.getByText('Beta')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('redirects a guarded route declared inside Navigator', async () => {
  await renderRouter({
    _layout: () => (
      <Navigator>
        <Stack.Protected guard={false} redirectTo="/login">
          <Navigator.Screen name="secret" />
        </Stack.Protected>
        <Navigator.Slot />
      </Navigator>
    ),
    index: () => <Text>Home</Text>,
    login: () => <Text>Login</Text>,
    secret: () => <Text>Secret</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.push('/secret'));
  expect(screen.getByText('Login')).toBeVisible();
  expect(screen.queryByText('Secret', { includeHiddenElements: true })).toBeNull();
});

it('combines route-specific navigator defaults and the selected screen options', async () => {
  function Header() {
    const { state, descriptors } = Navigator.useContext();
    const { options } = descriptors[state.routes[state.index]!.key]!;
    return (
      <Text>
        {String(Reflect.get(options, 'title'))} / {String(Reflect.get(options, 'subtitle'))}
      </Text>
    );
  }

  await renderRouter({
    _layout: () => (
      <Navigator screenOptions={({ route }) => ({ title: 'Default', subtitle: route.name })}>
        <Navigator.Screen name="details" options={{ title: 'Product' }} />
        <Header />
        <Navigator.Slot />
      </Navigator>
    ),
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  expect(screen.getByText('Default / index')).toBeVisible();

  await act(() => router.push('/details'));
  expect(screen.getByText('Product / details')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Default / index')).toBeVisible();
});

it('applies route-local screen options to each visit independently', async () => {
  function EditorLayout() {
    const { state, descriptors, NavigationContent } = Navigator.useContext();
    const { options } = descriptors[state.routes[state.index]!.key]!;
    return (
      <NavigationContent>
        <Text>{String(Reflect.get(options, 'title'))}</Text>
        {state.routes.map(({ key }, index) => (
          <View key={key} aria-hidden={index !== state.index}>
            {descriptors[key]!.render()}
          </View>
        ))}
      </NavigationContent>
    );
  }

  await renderRouter({
    _layout: () => (
      <Navigator screenOptions={{ title: 'Home title' }}>
        <EditorLayout />
      </Navigator>
    ),
    index: () => <Text>Home</Text>,
    'editor/[id]': function Editor() {
      const { id } = useLocalSearchParams<{ id: string }>();
      const [status, setStatus] = useState('Edit');
      const options = useMemo(() => ({ title: `${status} draft ${id}` }), [id, status]);
      return (
        <>
          <Navigator.Screen options={options} />
          <Button title={`Save draft ${id}`} onPress={() => setStatus('Saved')} />
        </>
      );
    },
  });

  await act(() => router.push('/editor/1'));
  expect(screen.getByText('Edit draft 1')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Save draft 1$/i }));
  expect(screen.getByText('Saved draft 1')).toBeVisible();

  await act(() => router.push('/editor/2'));
  expect(screen.getByText('Edit draft 2')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Save draft 2$/i }));
  expect(screen.getByText('Saved draft 2')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Saved draft 1')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home title')).toBeVisible();
});

it('uses the supplied TabRouter visit history', async () => {
  function Controls() {
    const { navigation } = Navigator.useContext();
    return (
      <>
        <Button
          title="Open Saved"
          onPress={() => navigation.dispatch(TabActions.jumpTo('saved'))}
        />
        <Button
          title="Open Settings"
          onPress={() => navigation.dispatch(TabActions.jumpTo('settings'))}
        />
        <Button title="Back" onPress={() => navigation.goBack()} />
      </>
    );
  }

  await renderRouter({
    _layout: () => (
      <Navigator router={TabRouter} routerOptions={{ backBehavior: 'history' }}>
        <Navigator.Screen name="index" />
        <Controls />
        <Navigator.Slot />
      </Navigator>
    ),
    index: () => <Text>Home</Text>,
    saved: () => <Text>Saved</Text>,
    settings: () => <Text>Settings</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Open Saved$/i }));
  expect(screen.getByText('Saved')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Open Settings$/i }));
  expect(screen.getByText('Settings')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Back$/i }));
  expect(screen.getByText('Saved')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Back$/i }));
  expect(screen.getByText('Home')).toBeVisible();
});

it('runs a file href action through the supplied custom router', async () => {
  const ReviewRouter = extendRouterActions(
    StackRouter,
    (state, action, { baseRouter, routeNames, routeGetIdList }) => {
      switch (action.type) {
        case 'PUSH':
          switch (action.payload.name) {
            case 'request':
              return baseRouter.getStateForAction(state, StackActions.replace('review'), {
                routeNames,
                routeGetIdList,
              });
          }
      }

      return RouterActionHandling.Delegate;
    }
  );

  await renderRouter({
    _layout: () => (
      <Navigator router={ReviewRouter}>
        <Navigator.Slot />
      </Navigator>
    ),
    index: () => <Text>Home</Text>,
    editor: function Editor() {
      const router = useRouter();
      return <Button title="Submit request" onPress={() => router.push('/request')} />;
    },
    request: () => <Text>Request</Text>,
    review: () => <Text>Review</Text>,
  });

  await act(() => router.push('/editor'));
  await fireEvent.press(screen.getByRole('button', { name: /^Submit request$/i }));

  expect(screen.getByText('Review')).toBeVisible();
  expect(screen.queryByText('Request', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('exposes the nearest navigator context and scopes its navigation', async () => {
  function ParentChrome() {
    const { contextKey, state } = Navigator.useContext();
    return (
      <Text>
        Parent: {contextKey} {state.routes[state.index]!.name}
      </Text>
    );
  }

  function PanelChrome() {
    const { contextKey, navigation, router } = Navigator.useContext();
    return (
      <>
        <Text>Panel: {contextKey}</Text>
        <Text>Uses TabRouter: {String(router === TabRouter)}</Text>
        <Button
          title="Open settings"
          onPress={() => navigation.dispatch(TabActions.jumpTo('settings'))}
        />
        <Button
          title="Open panel home"
          onPress={() => navigation.dispatch(TabActions.jumpTo('index'))}
        />
      </>
    );
  }

  await renderRouter(
    {
      '(app)/_layout': () => (
        <Navigator>
          <ParentChrome />
          <Navigator.Slot />
        </Navigator>
      ),
      '(app)/settings': () => <Text>Parent settings</Text>,
      '(app)/panel/_layout': () => (
        <Navigator router={TabRouter}>
          <PanelChrome />
          <Navigator.Slot />
        </Navigator>
      ),
      '(app)/panel/index': () => <Text>Panel home</Text>,
      '(app)/panel/settings': () => <Text>Panel settings</Text>,
    },
    { initialUrl: '/panel' }
  );

  expect(screen.getByText('Parent: /(app) panel')).toBeVisible();
  expect(screen.getByText('Panel: /(app)/panel')).toBeVisible();
  expect(screen.getByText('Uses TabRouter: true')).toBeVisible();
  expect(screen.getByText('Panel home')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Open settings$/i }));
  expect(screen.getByText('Panel settings')).toBeVisible();
  expect(screen.queryByText('Parent settings', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('Parent: /(app) panel')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Open panel home$/i }));
  expect(screen.getByText('Panel home')).toBeVisible();
});

it('describes a configured route before it has a visit', async () => {
  function ProductView() {
    const { describe, descriptors, state } = Navigator.useContext();
    const { options } = describe({ name: 'details', key: undefined });
    return (
      <>
        <Button
          title={String(Reflect.get(options, 'title'))}
          onPress={() => router.push('/details')}
        />
        {descriptors[state.routes[state.index]!.key]!.render()}
      </>
    );
  }

  await renderRouter({
    _layout: () => (
      <Navigator>
        <Navigator.Screen name="details" options={{ title: 'Product' }} />
        <ProductView />
      </Navigator>
    ),
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Product$/i }));
  expect(screen.getByText('Details')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('provides local navigation state through NavigationContent', async () => {
  function ActiveRoute() {
    const name = useNavigationState((state) => state.routes[state.index]!.name);
    return <Text>Active {name}</Text>;
  }

  function PanelView() {
    const { NavigationContent } = Navigator.useContext();
    return (
      <NavigationContent>
        <ActiveRoute />
        <Navigator.Slot />
      </NavigationContent>
    );
  }

  await renderRouter(
    {
      _layout: () => (
        <Navigator>
          <Navigator.Slot />
        </Navigator>
      ),
      'panel/_layout': () => (
        <Navigator>
          <PanelView />
        </Navigator>
      ),
      'panel/index': () => <Text>Panel home</Text>,
      'panel/details': () => <Text>Panel details</Text>,
    },
    { initialUrl: '/panel' }
  );

  expect(screen.getByText('Active index')).toBeVisible();
  await act(() => router.push('/panel/details'));
  expect(screen.getByText('Panel details')).toBeVisible();
  expect(screen.getByText('Active details')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Active index')).toBeVisible();
});

it('passes the layout anchor, layout ID, and router options to the factory', async () => {
  const customRouter = jest.fn(TabRouter);
  const legacyNavigatorProps = { initialRouteName: 'index' };
  const routerOptions: Parameters<typeof TabRouter>[0] & { id: string } = {
    backBehavior: 'history',
    initialRouteName: 'index',
    id: 'stale',
  };

  function BackButton() {
    const { navigation } = Navigator.useContext();
    return <Button title="Back" onPress={() => navigation.goBack()} />;
  }

  await renderRouter({
    '(app)/_layout': {
      unstable_settings: { anchor: 'two' },
      default: () => (
        <Navigator {...legacyNavigatorProps} router={customRouter} routerOptions={routerOptions}>
          <Navigator.Screen name="index" />
          <BackButton />
          <Navigator.Slot />
        </Navigator>
      ),
    },
    '(app)/index': () => <Text>Home</Text>,
    '(app)/two': () => <Text>Two</Text>,
    '(app)/three': () => <Text>Three</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(customRouter).toHaveBeenCalledWith({
    id: '/(app)',
    backBehavior: 'history',
    initialRouteName: 'two',
  });

  await act(() => router.navigate('/two'));
  expect(screen.getByText('Two')).toBeVisible();

  await act(() => router.navigate('/three'));
  expect(screen.getByText('Three')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Back$/i }));
  expect(screen.getByText('Two')).toBeVisible();
});

it('opens the anchored route on first entry despite explicit screen order', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  function Controls() {
    const { navigation } = Navigator.useContext();
    return (
      <>
        <Button
          title="Open inner"
          onPress={() => navigation.dispatch(TabActions.jumpTo('inner'))}
        />
        <Button title="Back" onPress={() => navigation.goBack()} />
      </>
    );
  }

  await renderRouter({
    _layout: () => (
      <Navigator router={TabRouter} routerOptions={{ backBehavior: 'history' }}>
        <Navigator.Screen name="index" />
        <Controls />
        <Navigator.Slot />
      </Navigator>
    ),
    index: () => <Text>Home</Text>,
    'inner/_layout': {
      unstable_settings: { initialRouteName: 'two' },
      default: () => (
        <Navigator>
          <Navigator.Screen name="index" />
          <Navigator.Screen name="two" />
          <Navigator.Slot />
        </Navigator>
      ),
    },
    'inner/index': () => <Text>Inner index</Text>,
    'inner/two': () => <Text>Inner two</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Open inner$/i }));
  expect(screen.getByText('Inner two')).toBeVisible();
  expect(warn).toHaveBeenCalledWith(
    '`unstable_settings.initialRouteName` is deprecated. Use `unstable_settings.anchor` instead.'
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Back$/i }));
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps retained screens active up to the configured Activity threshold', async () => {
  const HomeEffectContext = createContext((_status: string) => {});

  function RetainedScreens() {
    const { state, descriptors, NavigationContent } = Navigator.useContext();
    return (
      <NavigationContent>
        {state.routes.map(({ key }) => descriptors[key]!.render())}
      </NavigationContent>
    );
  }

  await renderRouter({
    _layout: function Layout() {
      const [status, setStatus] = useState('Paused');
      return (
        <HomeEffectContext value={setStatus}>
          <Navigator activityEnabled activityDefaultThreshold={3}>
            <Text>Home effect: {status}</Text>
            <RetainedScreens />
          </Navigator>
        </HomeEffectContext>
      );
    },
    index: function Home() {
      const reportEffect = use(HomeEffectContext);
      const [draft, setDraft] = useState('Save draft');
      useEffect(() => {
        reportEffect('Active');
        return () => reportEffect('Paused');
      }, [reportEffect]);
      return <Button title={draft} onPress={() => setDraft('Saved draft')} />;
    },
    b: () => <Text>B</Text>,
    c: () => <Text>C</Text>,
    d: () => <Text>D</Text>,
  });

  expect(screen.getByText('Home effect: Active')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Save draft$/i }));

  await act(() => router.push('/b'));
  await act(() => router.push('/c'));
  expect(screen.getByText('Home effect: Active')).toBeVisible();

  await act(() => router.push('/d'));
  expect(screen.getByText('Home effect: Paused')).toBeVisible();

  await act(() => router.back());
  expect(screen.queryByText('D', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('Home effect: Active')).toBeVisible();
  expect(screen.getByRole('button', { name: /^Saved draft$/i })).toBeVisible();
});

it('uses an Activity threshold of two by default', async () => {
  const HomeEffectContext = createContext((_status: string) => {});

  function RetainedScreens() {
    const { state, descriptors, NavigationContent } = Navigator.useContext();
    return (
      <NavigationContent>
        {state.routes.map(({ key }) => descriptors[key]!.render())}
      </NavigationContent>
    );
  }

  await renderRouter({
    _layout: function Layout() {
      const [status, setStatus] = useState('Paused');
      return (
        <HomeEffectContext value={setStatus}>
          <Navigator activityEnabled>
            <Text>Home effect: {status}</Text>
            <RetainedScreens />
          </Navigator>
        </HomeEffectContext>
      );
    },
    index: function Home() {
      const reportEffect = use(HomeEffectContext);
      const [draft, setDraft] = useState('Save draft');
      useEffect(() => {
        reportEffect('Active');
        return () => reportEffect('Paused');
      }, [reportEffect]);
      return <Button title={draft} onPress={() => setDraft('Saved draft')} />;
    },
    b: () => <Text>B</Text>,
    c: () => <Text>C</Text>,
  });

  expect(screen.getByText('Home effect: Active')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Save draft$/i }));

  await act(() => router.push('/b'));
  expect(screen.getByText('Home effect: Active')).toBeVisible();

  await act(() => router.push('/c'));
  expect(screen.getByText('Home effect: Paused')).toBeVisible();

  await act(() => router.back());
  expect(screen.queryByText('C', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('Home effect: Active')).toBeVisible();
  expect(screen.getByRole('button', { name: /^Saved draft$/i })).toBeVisible();
});

it('keeps retained screens active when Activity is disabled', async () => {
  const HomeEffectContext = createContext((_status: string) => {});

  function RetainedScreens() {
    const { state, descriptors, NavigationContent } = Navigator.useContext();
    return (
      <NavigationContent>
        {state.routes.map(({ key }) => descriptors[key]!.render())}
      </NavigationContent>
    );
  }

  await renderRouter({
    _layout: function Layout() {
      const [status, setStatus] = useState('Paused');
      return (
        <HomeEffectContext value={setStatus}>
          <Navigator activityEnabled={false}>
            <Text>Home effect: {status}</Text>
            <RetainedScreens />
          </Navigator>
        </HomeEffectContext>
      );
    },
    index: function Home() {
      const reportEffect = use(HomeEffectContext);
      useEffect(() => {
        reportEffect('Active');
        return () => reportEffect('Paused');
      }, [reportEffect]);
      return <Text>Home</Text>;
    },
    b: () => <Text>B</Text>,
    c: () => <Text>C</Text>,
  });

  expect(screen.getByText('Home effect: Active')).toBeVisible();

  await act(() => router.push('/b'));
  await act(() => router.push('/c'));
  expect(screen.getByText('C')).toBeVisible();
  expect(screen.getByText('Home effect: Active')).toBeVisible();
});

it('uses the navigator screen error boundary and leaves custom Back available', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});

  function NavigatorBoundary({ error }: ErrorBoundaryProps) {
    return <Text>Navigator fallback: {error.message}</Text>;
  }

  function BackButton() {
    const { navigation } = Navigator.useContext();
    return <Button title="Back" onPress={() => navigation.goBack()} />;
  }

  await renderRouter({
    _layout: {
      unstable_settings: {
        screenErrorBoundary: () => <Text>Layout fallback</Text>,
      },
      default: () => (
        <Navigator unstable_screenErrorBoundary={NavigatorBoundary}>
          <BackButton />
          <Navigator.Slot />
        </Navigator>
      ),
    },
    index: () => <Text>Home</Text>,
    broken: () => {
      throw new Error('Could not load the draft');
    },
  });

  await act(() => router.push('/broken'));
  expect(screen.getByText('Navigator fallback: Could not load the draft')).toBeVisible();
  expect(screen.queryByText('Layout fallback')).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: /^Back$/i }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Navigator fallback: Could not load the draft')).toBeNull();
});

it('throws when Navigator.useContext is called outside a Navigator', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(renderHook(Navigator.useContext)).rejects.toThrow(
    new Error('useNavigatorContext must be used within a <Navigator />')
  );
});

it('throws when Navigator.Slot renders outside a Navigator', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(render(<Navigator.Slot />)).rejects.toThrow(
    new Error('useNavigatorContext must be used within a <Navigator />')
  );
});

// TODO: The route that `Navigator.Slot` renders is focused.
it.skip('reports focus in the visible route rendered by Navigator.Slot', async () => {
  await renderRouter({
    _layout: () => (
      <Navigator>
        <Navigator.Slot />
      </Navigator>
    ),
    index: function Home() {
      return <Text>{`Home focused: ${useIsFocused()}`}</Text>;
    },
    two: function Two() {
      return <Text>{`Two focused: ${useIsFocused()}`}</Text>;
    },
  });

  expect(screen.getByText('Home focused: true')).toBeVisible();

  await act(() => router.push('/two'));
  expect(screen.getByText('Two focused: true')).toBeVisible();
});
