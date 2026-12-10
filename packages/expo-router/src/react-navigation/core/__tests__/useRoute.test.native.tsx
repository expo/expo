import { act, render, renderHook, screen } from '@testing-library/react-native';
import { expectTypeOf } from 'expect-type';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

import { Stack, router, useRoute } from '../../../index';
import { renderRouter } from '../../../testing-library';
import { CommonActions, type ParamListBase } from '../../routers';
import { Screen } from '../Screen';
import { createNavigationContainerRef } from '../createNavigationContainerRef';
import type { RouteProp } from '../types';
import { useNavigationBuilder } from '../useNavigationBuilder';
import { BaseNavigationContainer } from './__fixtures__/BaseNavigationContainer';
import { MockRouter } from './__fixtures__/MockRouter';

afterEach(() => {
  jest.useRealTimers();
});

it('returns the screen route prop to a descendant after params change', async () => {
  function TestNavigator(props: { children: ReactNode }) {
    const { state, descriptors, NavigationContent } = useNavigationBuilder(MockRouter, props);

    return (
      <NavigationContent>{descriptors[state.routes[state.index]!.key]!.render()}</NavigationContent>
    );
  }

  function RouteReader({ screenRoute }: { screenRoute: RouteProp<ParamListBase> }) {
    const route = useRoute();
    expectTypeOf(route).toEqualTypeOf<RouteProp<ParamListBase>>();

    return (
      <>
        <Text>Same route: {String(route === screenRoute)}</Text>
        <Text>Params: {JSON.stringify(route.params)}</Text>
      </>
    );
  }

  const navigation = createNavigationContainerRef<ParamListBase>();

  await render(
    <BaseNavigationContainer
      ref={navigation}
      initialState={{ key: 'test', routes: [{ key: 'foo:0', name: 'foo', params: { x: 1 } }] }}>
      <TestNavigator>
        <Screen name="foo">{({ route }) => <RouteReader screenRoute={route} />}</Screen>
      </TestNavigator>
    </BaseNavigationContainer>
  );

  expect(screen.getByText('Same route: true')).toBeVisible();
  expect(screen.getByText('Params: {"x":1}')).toBeVisible();

  await act(() => navigation.dispatch(CommonActions.setParams({ x: 2 })));

  expect(screen.getByText('Same route: true')).toBeVisible();
  expect(screen.getByText('Params: {"x":2}')).toBeVisible();
});

it('reads the enclosing route at each level of a nested stack', async () => {
  await renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      'team/_layout': function TeamLayout() {
        const route = useRoute();

        return (
          <>
            <Text>Layout route: {route.name}</Text>
            <Stack screenOptions={{ headerShown: false }} />
          </>
        );
      },
      'team/index': function TeamIndex() {
        return <Text>Screen route: {useRoute().name}</Text>;
      },
      'team/reports': function TeamReports() {
        return <Text>Screen route: {useRoute().name}</Text>;
      },
    },
    { initialUrl: '/team' }
  );

  expect(screen.getByText('Layout route: team')).toBeVisible();
  expect(screen.getByText('Screen route: index')).toBeVisible();

  await act(() => router.push('/team/reports'));

  expect(screen.getByText('Layout route: team')).toBeVisible();
  expect(screen.getByText('Screen route: reports')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Layout route: team')).toBeVisible();
  expect(screen.getByText('Screen route: index')).toBeVisible();
});

it('preserves the key and params of each visit to the same screen', async () => {
  await renderRouter({
    _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    photo: function Photo() {
      const route = useRoute<RouteProp<{ photo: { album: string } }, 'photo'>>();

      return (
        <Text>
          Photo {route.key}, album {route.params.album}
        </Text>
      );
    },
  });

  await act(() => router.push('/photo?album=summer'));

  expect(screen.getByText('Photo photo:0-1, album summer')).toBeVisible();

  await act(() => router.push('/photo?album=winter'));

  expect(screen.getByText('Photo photo:0-2, album winter')).toBeVisible();
  expect(
    screen.getByText('Photo photo:0-1, album summer', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Photo photo:0-1, album summer')).toBeVisible();
});

it('reads the path from the action that created the route', async () => {
  await renderRouter(
    {
      _layout: () => <Stack activityEnabled={false} screenOptions={{ headerShown: false }} />,
      '[slug]': function Article() {
        const route = useRoute();

        return (
          <>
            <Text>Article route: {route.name}</Text>
            <Text>Article path: {route.path}</Text>
          </>
        );
      },
      other: function Other() {
        const route = useRoute();

        return <Text>Other path: {route.path ?? 'absent'}</Text>;
      },
    },
    { initialUrl: '/article' }
  );

  expect(screen.getByText('Article route: [slug]')).toBeVisible();
  expect(screen.getByText('Article path: /article')).toBeVisible();

  await act(() => router.push('/other'));

  expect(screen.getByText('Other path: absent')).toBeVisible();
  expect(
    screen.getByText('Article path: /article', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Article path: /article')).toBeVisible();
});

it('reports when a prepared route becomes active with the same key', async () => {
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => <Text>Home</Text>,
    details: function Details() {
      const route = useRoute();

      return (
        <Text>
          Details {route.key}, prepared: {String(route.isPreloaded)}
        </Text>
      );
    },
  });

  await act(() => router.prefetch('/details'));

  expect(
    screen.getByText('Details details:0-1, prepared: true', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.push('/details'));

  expect(screen.getByText('Details details:0-1, prepared: undefined')).toBeVisible();
});

it('throws without an enclosing screen', async () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});

  try {
    await expect(renderHook(useRoute)).rejects.toThrow(
      new Error("Couldn't find a route object. Is your component inside a screen in a navigator?")
    );
  } finally {
    error.mockRestore();
  }
});

it('preserves the caller-supplied route type', () => {
  type FooRoute = RouteProp<{ foo: { x: number; mode?: 'read' | 'edit' } }, 'foo'>;

  expectTypeOf<ReturnType<typeof useRoute<FooRoute>>>().toEqualTypeOf<FooRoute>();
});
