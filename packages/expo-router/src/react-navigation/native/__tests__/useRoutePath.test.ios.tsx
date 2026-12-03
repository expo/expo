import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { expectTypeOf } from 'expect-type';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { router, useRoutePath, useRouter } from '../../../exports';
import { getPathFromState } from '../../../fork/getPathFromState';
import { Stack } from '../../../layouts/Stack';
import { renderRouter } from '../../../testing-library';
import { createNavigationContainerRef, useNavigation } from '../../core';
import { NavigationContainer } from '../../core/__tests__/__fixtures__/NavigationContainer';
import {
  createTestState,
  expectNoUnexpectedWarnings,
} from '../../core/__tests__/__fixtures__/renderTestState';
import type { StackNavigationProp } from '../../stack';
import { createStackNavigator } from '../__stubs__/createStackNavigator';

expectNoUnexpectedWarnings();

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('reports when the caller is outside a navigator screen', async () => {
  function OutsideScreen() {
    return <Text>{useRoutePath()}</Text>;
  }

  await expect(
    render(
      <NavigationContainer
        initialState={createTestState(['a'])}
        linking={{ prefixes: [], config: { screens: { a: 'foo' } } }}>
        <OutsideScreen />
      </NavigationContainer>
    )
  ).rejects.toHaveProperty(
    'message',
    "Couldn't find a state for the route object. Is your component inside a screen in a navigator?"
  );
});

it('serializes the root screen with its configured path and query params', async () => {
  type RootStackParamList = {
    a: undefined;
    b: { count: number };
  };

  const RootStack = createStackNavigator<RootStackParamList>();
  const navigation = createNavigationContainerRef<RootStackParamList>();

  function A() {
    return <Text>A path {useRoutePath()}</Text>;
  }

  function B() {
    return <Text>B path {useRoutePath()}</Text>;
  }

  await render(
    <NavigationContainer
      ref={navigation}
      initialState={createTestState(['a', 'b'])}
      linking={{ prefixes: [], config: { screens: { a: 'foo', b: 'qux' } } }}>
      <RootStack.Navigator>
        <RootStack.Screen name="a" component={A} />
        <RootStack.Screen name="b" component={B} />
      </RootStack.Navigator>
    </NavigationContainer>
  );

  expect(screen.getByText('A path /foo')).toBeVisible();

  await act(() => navigation.navigate('b', { count: 42 }));
  expect(screen.getByText('B path /qux?count=42')).toBeVisible();

  await act(() => navigation.goBack());
  expect(screen.getByText('A path /foo')).toBeVisible();
});

it('uses the parent path only for the child without an exact path', async () => {
  type ParentStackParamList = {
    a: undefined;
  };

  type ChildStackParamList = {
    b: { id: string };
    c: undefined;
  };

  const ParentStack = createStackNavigator<ParentStackParamList>();
  const ChildStack = createStackNavigator<ChildStackParamList>();

  function B() {
    const navigation = useNavigation<StackNavigationProp<ChildStackParamList>>();
    return (
      <>
        <Text>B path {useRoutePath()}</Text>
        <Button title="Open C" onPress={() => navigation.navigate('c')} />
      </>
    );
  }

  function C() {
    const navigation = useNavigation<StackNavigationProp<ChildStackParamList>>();
    return (
      <>
        <Text>C path {useRoutePath()}</Text>
        <Button title="Go back" onPress={() => navigation.goBack()} />
      </>
    );
  }

  await render(
    <NavigationContainer
      linking={{
        prefixes: ['https://example.com'],
        config: {
          screens: {
            a: {
              path: 'foo',
              screens: {
                b: 'bar/:id',
                c: { path: 'baz', exact: true },
              },
            },
          },
        },
        getInitialURL: () => 'https://example.com/foo/bar/apple',
      }}>
      <ParentStack.Navigator>
        <ParentStack.Screen name="a">
          {() => (
            <ChildStack.Navigator>
              <ChildStack.Screen name="b" component={B} />
              <ChildStack.Screen name="c" component={C} />
            </ChildStack.Navigator>
          )}
        </ParentStack.Screen>
      </ParentStack.Navigator>
    </NavigationContainer>
  );

  expect(screen.getByText('B path /foo/bar/apple')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Open C' }));
  expect(screen.getByText('C path /baz')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
  expect(screen.getByText('B path /foo/bar/apple')).toBeVisible();
});

it('uses the screen name when linking options are absent', async () => {
  // Without linking options, the container reads its initial state from the app URL.
  jest.spyOn(Linking, 'getLinkingURL').mockReturnValue('example://report');
  const ReportStack = createStackNavigator<{ report: undefined }>();

  function Report() {
    return <Text>Report path {useRoutePath()}</Text>;
  }

  await render(
    <NavigationContainer>
      <ReportStack.Navigator>
        <ReportStack.Screen name="report" component={Report} />
      </ReportStack.Navigator>
    </NavigationContainer>
  );

  expect(screen.getByText('Report path /report')).toBeVisible();
});

it('passes the current route and linking config to the custom path serializer', async () => {
  type ReportStackParamList = {
    report: { id: string };
  };

  const ReportStack = createStackNavigator<ReportStackParamList>();

  function Report() {
    const navigation = useNavigation<StackNavigationProp<ReportStackParamList>>();
    return (
      <>
        <Text>Report path {useRoutePath()}</Text>
        <Button
          title="Open beta report"
          onPress={() => navigation.push('report', { id: 'beta' })}
        />
        <Button title="Go back" onPress={() => navigation.goBack()} />
      </>
    );
  }

  await render(
    <NavigationContainer
      linking={{
        prefixes: ['https://example.com'],
        config: { screens: { report: 'r/:id' } },
        getInitialURL: () => 'https://example.com/r/alpha',
        getPathFromState: (state, config) => `/share${getPathFromState(state, config)}`,
      }}>
      <ReportStack.Navigator>
        <ReportStack.Screen name="report" component={Report} />
      </ReportStack.Navigator>
    </NavigationContainer>
  );

  expect(screen.getByText('Report path /share/r/alpha')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Open beta report' }));
  expect(screen.getByText('Report path /share/r/beta')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
  expect(screen.getByText('Report path /share/r/alpha')).toBeVisible();
});

it('uses a replacement path serializer on the same mounted screen', async () => {
  const ReportStack = createStackNavigator<{ report: undefined }>();
  const initialState = createTestState(['report']);
  const config = { screens: { report: 'r' } };
  const sharePath: typeof getPathFromState = (state, config) =>
    `/share${getPathFromState(state, config)}`;

  function Report() {
    const [marker, setMarker] = useState('Mark report');
    return (
      <>
        <Text>Report path {useRoutePath()}</Text>
        <Button title={marker} onPress={() => setMarker('Marked report')} />
      </>
    );
  }

  const { rerender } = await render(
    <NavigationContainer
      initialState={initialState}
      linking={{ prefixes: [], config, getPathFromState: sharePath }}>
      <ReportStack.Navigator>
        <ReportStack.Screen name="report" component={Report} />
      </ReportStack.Navigator>
    </NavigationContainer>
  );

  expect(screen.getByText('Report path /share/r')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Mark report' }));

  await rerender(
    <NavigationContainer
      initialState={initialState}
      linking={{
        prefixes: [],
        config,
        getPathFromState: (state, config) => `/embed${getPathFromState(state, config)}`,
      }}>
      <ReportStack.Navigator>
        <ReportStack.Screen name="report" component={Report} />
      </ReportStack.Navigator>
    </NavigationContainer>
  );

  expect(screen.getByText('Report path /embed/r')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked report' })).toBeVisible();

  await rerender(
    <NavigationContainer
      initialState={initialState}
      linking={{ prefixes: [], config, getPathFromState: sharePath }}>
      <ReportStack.Navigator>
        <ReportStack.Screen name="report" component={Report} />
      </ReportStack.Navigator>
    </NavigationContainer>
  );

  expect(screen.getByText('Report path /share/r')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked report' })).toBeVisible();
});

it('uses a replacement linking config on the same mounted screen', async () => {
  const ReportStack = createStackNavigator<{ report: undefined }>();
  const initialState = createTestState(['report']);

  function Report() {
    const [marker, setMarker] = useState('Mark report');
    return (
      <>
        <Text>Report path {useRoutePath()}</Text>
        <Button title={marker} onPress={() => setMarker('Marked report')} />
      </>
    );
  }

  const { rerender } = await render(
    <NavigationContainer
      initialState={initialState}
      linking={{ prefixes: [], config: { screens: { report: 'reports' } }, getPathFromState }}>
      <ReportStack.Navigator>
        <ReportStack.Screen name="report" component={Report} />
      </ReportStack.Navigator>
    </NavigationContainer>
  );

  expect(screen.getByText('Report path /reports')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Mark report' }));

  await rerender(
    <NavigationContainer
      initialState={initialState}
      linking={{ prefixes: [], config: { screens: { report: 'documents' } }, getPathFromState }}>
      <ReportStack.Navigator>
        <ReportStack.Screen name="report" component={Report} />
      </ReportStack.Navigator>
    </NavigationContainer>
  );

  expect(screen.getByText('Report path /documents')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked report' })).toBeVisible();

  await rerender(
    <NavigationContainer
      initialState={initialState}
      linking={{ prefixes: [], config: { screens: { report: 'reports' } }, getPathFromState }}>
      <ReportStack.Navigator>
        <ReportStack.Screen name="report" component={Report} />
      </ReportStack.Navigator>
    </NavigationContainer>
  );

  expect(screen.getByText('Report path /reports')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked report' })).toBeVisible();
});

it('keeps the covered screen path when the visible screen query changes', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    report: function Report() {
      const [marker, setMarker] = useState('Mark report');
      return (
        <>
          <Text>Report path {useRoutePath()}</Text>
          <Button title={marker} onPress={() => setMarker('Marked report')} />
        </>
      );
    },
    summary: function Summary() {
      const router = useRouter();
      return (
        <>
          <Text>Summary path {useRoutePath()}</Text>
          <Button
            title="Show shared summary"
            onPress={() => router.setParams({ view: 'shared' })}
          />
        </>
      );
    },
  });

  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.push('/report?view=mine'));
  expect(screen.getByText('Report path /report?view=mine')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Mark report' }));

  await act(() => router.push('/summary?view=all'));
  expect(screen.getByText('Summary path /summary?view=all')).toBeVisible();
  expect(
    screen.getByText('Report path /report?view=mine', { includeHiddenElements: true })
  ).not.toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Show shared summary' }));
  expect(screen.getByText('Summary path /summary?view=shared')).toBeVisible();
  expect(
    screen.getByText('Report path /report?view=mine', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Report path /report?view=mine')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked report' })).toBeVisible();
});

it('keeps the visible layout path when its child screen changes', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'catalog/_layout': function CatalogLayout() {
        const [marker, setMarker] = useState('Mark catalog layout');
        return (
          <>
            <Text>Layout path {useRoutePath()}</Text>
            <Button title={marker} onPress={() => setMarker('Marked catalog layout')} />
            <Stack />
          </>
        );
      },
      'catalog/index': function Index() {
        return <Text>Index path {useRoutePath()}</Text>;
      },
      'catalog/help': function Help() {
        return <Text>Help path {useRoutePath()}</Text>;
      },
    },
    { initialUrl: '/catalog' }
  );

  expect(screen.getByText('Layout path /catalog')).toBeVisible();
  expect(screen.getByText('Index path /catalog')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Mark catalog layout' }));

  await act(() => router.push('/catalog/help?tab=shipping'));
  expect(screen.getByText('Help path /catalog/help?tab=shipping')).toBeVisible();
  expect(screen.getByText('Layout path /catalog')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked catalog layout' })).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Index path /catalog')).toBeVisible();
  expect(screen.getByText('Layout path /catalog')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked catalog layout' })).toBeVisible();
});

it('resolves a grouped dynamic route with its query and fragment', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    '(shop)/users/[id]': function User() {
      const [marker, setMarker] = useState('Mark user');
      return (
        <>
          <Text>User path {useRoutePath()}</Text>
          <Button title={marker} onPress={() => setMarker('Marked user')} />
        </>
      );
    },
  });

  await act(() => router.push('/users/42?tab=bio#top'));
  expect(screen.getByText('User path /users/42?tab=bio#top')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Mark user' }));

  await act(() => router.push('/users/A%20B'));
  expect(screen.getByText('User path /users/A%20B')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Mark user' })).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('User path /users/42?tab=bio#top')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Marked user' })).toBeVisible();
});

it('returns a string without taking arguments', () => {
  expectTypeOf(useRoutePath).toEqualTypeOf<() => string>();
});
