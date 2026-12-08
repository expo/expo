import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useLocalSearchParams, useRouter, useSegments } from '../hooks';
import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import { renderRouter } from '../testing-library';
import type { ErrorBoundaryProps } from '../views/Try';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('seeds the configured anchors of both enclosing stacks on a cold modal link', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      'shop/_layout': {
        unstable_settings: { anchor: 'overview' },
        default: () => <Stack />,
      },
      'shop/index': () => <Text>Shop index</Text>,
      'shop/overview': () => <Text>Shop overview</Text>,
      'shop/catalog/_layout': {
        unstable_settings: { anchor: 'list' },
        default: () => (
          <Stack>
            <Stack.Screen name="item" options={{ presentation: 'transparentModal' }} />
          </Stack>
        ),
      },
      'shop/catalog/index': () => <Text>Catalog index</Text>,
      'shop/catalog/list': () => <Text>Catalog list</Text>,
      'shop/catalog/item': () => <Text>Item</Text>,
    },
    { initialUrl: '/shop/catalog/item' }
  );

  expect(screen.getByText('Item')).toBeVisible();
  expect(screen.getByText('Catalog list', { includeHiddenElements: true })).toBeOnTheScreen();

  await act(() => router.back());

  expect(screen.getByText('Catalog list')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Shop overview')).toBeVisible();
});

it('creates one visit when the cold link targets the anchor itself', async () => {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { anchor: 'apple' },
        default: () => <Stack />,
      },
      index: () => <Text>Index</Text>,
      apple: function Apple() {
        const router = useRouter();
        return (
          <View>
            <Text>Apple</Text>
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/')}>
              <Text>Open index</Text>
            </Pressable>
          </View>
        );
      },
    },
    { initialUrl: '/apple' }
  );

  expect(screen.getByText('Apple')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await fireEvent.press(screen.getByRole('button', { name: 'Open index' }));

  expect(screen.getByText('Index')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Apple')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('gives a cold-linked anchor its layout parameter and keeps the query on the target', async () => {
  await renderRouter(
    {
      '[team]/_layout': {
        unstable_settings: { anchor: 'index' },
        default: () => <Stack />,
      },
      '[team]/index': function Team() {
        const { team, sort } = useLocalSearchParams();
        return <Text>{`Team ${team}, ${sort ?? 'unsorted'}`}</Text>;
      },
      '[team]/[item]': function Item() {
        const { team, item, sort } = useLocalSearchParams();
        return <Text>{`Item ${item} in ${team}, sort ${sort}`}</Text>;
      },
    },
    { initialUrl: '/atlas/42?sort=new' }
  );

  expect(screen.getByText('Item 42 in atlas, sort new')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Team atlas, unsorted')).toBeVisible();
  expect(screen).toHavePathname('/atlas');
});

it('uses the legacy initialRouteName for Back from a cold link and warns about deprecation', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: {
        unstable_settings: { initialRouteName: 'overview' },
        default: () => <Stack />,
      },
      index: () => <Text>Index</Text>,
      overview: () => <Text>Overview</Text>,
      'catalog/_layout': () => <Stack />,
      'catalog/item': () => <Text>Item</Text>,
    },
    { initialUrl: '/catalog/item' }
  );

  expect(screen.getByText('Item')).toBeVisible();
  expect(warn).toHaveBeenCalledWith(
    '`unstable_settings.initialRouteName` is deprecated. Use `unstable_settings.anchor` instead.'
  );

  await act(() => router.back());

  expect(screen.getByText('Overview')).toBeVisible();

  await act(() => router.push('/catalog/item'));

  expect(screen.getByText('Item')).toBeVisible();
});

it('opens the index by default and uses anchor over initialRouteName for Back', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: {
      unstable_settings: { anchor: 'overview', initialRouteName: 'legacy' },
      default: () => <Stack />,
    },
    index: () => <Text>Index</Text>,
    overview: () => <Text>Overview</Text>,
    legacy: () => <Text>Legacy</Text>,
  });

  expect(screen.getByText('Index')).toBeVisible();
  expect(warn).toHaveBeenCalledWith(
    '`unstable_settings.initialRouteName` is deprecated. Use `unstable_settings.anchor` instead.'
  );

  await act(() => router.back());

  expect(screen.getByText('Overview')).toBeVisible();
});

it('resolves a directory anchor from the last group in a nested layout path', async () => {
  await renderRouter(
    {
      '(outer)/(red,blue)/fruit/_layout': {
        unstable_settings: {
          anchor: 'list',
          outer: { anchor: 'outer-page' },
          blue: { anchor: 'guide' },
        },
        default: () => <Stack />,
      },
      '(outer)/(red,blue)/fruit/list': () => <Text>List</Text>,
      '(outer)/(red,blue)/fruit/outer-page': () => <Text>Outer page</Text>,
      '(outer)/(red,blue)/fruit/guide/index': function Guide() {
        const segments = useSegments();
        return <Text>{`Guide in ${segments.join('/')}`}</Text>;
      },
      '(outer)/(red,blue)/fruit/item': () => <Text>Item</Text>,
    },
    { initialUrl: '/(outer)/(blue)/fruit/item' }
  );

  expect(screen.getByText('Item')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Guide in (outer)/(blue)/fruit/guide')).toBeVisible();
});

it('uses the shared anchor for a group without its own setting', async () => {
  await renderRouter(
    {
      '(red,blue)/fruit/_layout': {
        unstable_settings: { anchor: 'list', blue: { anchor: 'saved' } },
        default: () => <Stack />,
      },
      '(red,blue)/fruit/list': function List() {
        const segments = useSegments();
        return <Text>{`List in ${segments.join('/')}`}</Text>;
      },
      '(red,blue)/fruit/saved': () => <Text>Saved</Text>,
      '(red,blue)/fruit/item': () => <Text>Item</Text>,
    },
    { initialUrl: '/(red)/fruit/item' }
  );

  expect(screen.getByText('Item')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('List in (red)/fruit/list')).toBeVisible();
});

it.skip('uses the first group anchor when the selected group and layout omit an anchor', async () => {
  await renderRouter(
    {
      '(alpha,beta,gamma)/fruit/_layout': {
        unstable_settings: { alpha: { anchor: 'list' }, beta: { anchor: 'saved' } },
        default: () => <Stack />,
      },
      '(alpha,beta,gamma)/fruit/saved': () => <Text>Saved</Text>,
      '(alpha,beta,gamma)/fruit/list': function List() {
        const segments = useSegments();
        return <Text>{`List in ${segments.join('/')}`}</Text>;
      },
      '(alpha,beta,gamma)/fruit/item': () => <Text>Item</Text>,
    },
    { initialUrl: '/(gamma)/fruit/item' }
  );

  expect(screen.getByText('Item')).toBeVisible();
  expect(router.canGoBack()).toBe(true);

  await act(() => router.back());

  expect(screen.getByText('List in (gamma)/fruit/list')).toBeVisible();
});

it('reports the layout and available routes when a cold link reads an invalid anchor', async () => {
  await expect(
    renderRouter(
      {
        _layout: () => <Stack />,
        index: () => <Text>Home</Text>,
        'inner/_layout': {
          unstable_settings: { anchor: 'missing' },
          default: () => <Stack />,
        },
        'inner/index': () => <Text>Inner index</Text>,
        'inner/two': () => <Text>Two</Text>,
      },
      { initialUrl: '/inner/two' }
    )
  ).rejects.toHaveProperty(
    'message',
    'The initial route name "missing" was not found in the layout at "./inner/_layout.js". Available routes are: "index", "two". Set `unstable_settings.anchor` to the name of a route in this layout.'
  );
});

it('reports the group that supplied an invalid anchor on a cold link', async () => {
  await expect(
    renderRouter(
      {
        '(red,blue)/fruit/_layout': {
          unstable_settings: { anchor: 'list', blue: { anchor: 'missing' } },
          default: () => <Stack />,
        },
        '(red,blue)/fruit/list': () => <Text>List</Text>,
        '(red,blue)/fruit/item': () => <Text>Item</Text>,
      },
      { initialUrl: '/(blue)/fruit/item' }
    )
  ).rejects.toHaveProperty(
    'message',
    'The initial route name "missing" for group "blue" was not found in the layout at "./(red,blue)/fruit/_layout.js". Available routes are: "list", "item". Set `unstable_settings.anchor` to the name of a route in this layout.'
  );
});

it('warns when a push encounters an invalid anchor and keeps navigation usable', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    other: () => <Text>Other</Text>,
    'main/_layout': {
      unstable_settings: { anchor: 'missing' },
      default: () => <Stack />,
    },
    'main/welcome': () => <Text>Welcome</Text>,
  });

  await act(() => router.push('/main/welcome'));

  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    expect.stringMatching(
      /^An error occurred when trying to handle navigation action \{.*\}: The initial route name "missing" was not found in the layout at "\.\/main\/_layout\.js"\. Available routes are: "welcome"\. Set `unstable_settings\.anchor` to the name of a route in this layout\.$/
    )
  );
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Welcome', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/other'));

  expect(screen.getByText('Other')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps layout state when a child throws and its screen boundary retries', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  let readDetails: () => string = () => {
    throw new Error('Expected route error');
  };

  await renderRouter({
    _layout: {
      unstable_settings: {
        screenErrorBoundary: function LayoutBoundary({ error, retry }: ErrorBoundaryProps) {
          return (
            <View>
              <Text>{error.message}</Text>
              <Pressable accessibilityRole="button" onPress={retry}>
                <Text>Retry</Text>
              </Pressable>
            </View>
          );
        },
      },
      default: function Layout() {
        const [label, setLabel] = useState('Mark layout');
        return (
          <View style={{ flex: 1 }}>
            <Pressable accessibilityRole="button" onPress={() => setLabel('Layout marked')}>
              <Text>{label}</Text>
            </Pressable>
            <Stack />
          </View>
        );
      },
    },
    index: () => <Text>Home</Text>,
    details: () => <Text>{readDetails()}</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Mark layout' }));
  expect(screen.getByRole('button', { name: 'Layout marked' })).toBeVisible();

  await act(() => router.push('/details'));

  expect(screen.getByText('Expected route error')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Layout marked' })).toBeVisible();

  readDetails = () => 'Recovered details';
  await fireEvent.press(screen.getByRole('button', { name: 'Retry' }));

  expect(screen.getByText('Recovered details')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Layout marked' })).toBeVisible();
  expect(screen.queryByText('Expected route error')).toBeNull();
});

it('inherits the parent screen boundary inside a nested layout', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: {
        unstable_settings: {
          screenErrorBoundary: ({ error }: ErrorBoundaryProps) => (
            <Text>Parent fallback: {error.message}</Text>
          ),
        },
        default: () => <Stack />,
      },
      'nested/_layout': () => (
        <View style={{ flex: 1 }}>
          <Text>Nested layout</Text>
          <Stack />
        </View>
      ),
      'nested/broken': () => {
        throw new Error('Broken child');
      },
      'nested/good': () => <Text>Healthy child</Text>,
    },
    { initialUrl: '/nested/broken' }
  );

  expect(screen.getByText('Parent fallback: Broken child')).toBeVisible();
  expect(screen.getByText('Nested layout')).toBeVisible();

  await act(() => router.push('/nested/good'));

  expect(screen.getByText('Healthy child')).toBeVisible();
  expect(screen.getByText('Nested layout')).toBeVisible();
});

it('uses a nested layout boundary only for screens in that layout', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await renderRouter({
    _layout: {
      unstable_settings: {
        screenErrorBoundary: ({ error }: ErrorBoundaryProps) => (
          <Text>Parent fallback: {error.message}</Text>
        ),
      },
      default: () => <Stack />,
    },
    index: () => <Text>Home</Text>,
    broken: () => {
      throw new Error('Broken root screen');
    },
    'child/_layout': {
      unstable_settings: {
        screenErrorBoundary: ({ error }: ErrorBoundaryProps) => (
          <Text>Child fallback: {error.message}</Text>
        ),
      },
      default: () => (
        <View style={{ flex: 1 }}>
          <Text>Child layout</Text>
          <Stack />
        </View>
      ),
    },
    'child/broken': () => {
      throw new Error('Broken child screen');
    },
  });

  await act(() => router.push('/child/broken'));

  expect(screen.getByText('Child fallback: Broken child screen')).toBeVisible();
  expect(screen.getByText('Child layout')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.push('/broken'));

  expect(screen.getByText('Parent fallback: Broken root screen')).toBeVisible();
});

it('replaces the nested layout with its parent fallback when null clears inheritance', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: {
        unstable_settings: {
          screenErrorBoundary: ({ error }: ErrorBoundaryProps) => (
            <Text>Parent fallback: {error.message}</Text>
          ),
        },
        default: () => <Stack />,
      },
      index: () => <Text>Home</Text>,
      'nested/_layout': {
        unstable_settings: { screenErrorBoundary: null },
        default: () => (
          <View style={{ flex: 1 }}>
            <Text>Nested layout</Text>
            <Stack />
          </View>
        ),
      },
      'nested/broken': () => {
        throw new Error('Broken child');
      },
      'nested/good': () => <Text>Healthy child</Text>,
    },
    { initialUrl: '/nested/broken' }
  );

  expect(screen.getByText('Parent fallback: Broken child')).toBeVisible();
  expect(screen.queryByText('Nested layout', { includeHiddenElements: true })).toBeNull();

  await act(() => router.replace('/'));

  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.push('/nested/good'));

  expect(screen.getByText('Healthy child')).toBeVisible();
  expect(screen.getByText('Nested layout')).toBeVisible();
});

it('warns about a screen boundary setting on a leaf and uses the layout boundary', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: {
      unstable_settings: {
        screenErrorBoundary: ({ error }: ErrorBoundaryProps) => (
          <Text>Parent fallback: {error.message}</Text>
        ),
      },
      default: () => <Stack />,
    },
    index: () => <Text>Home</Text>,
    broken: {
      unstable_settings: { screenErrorBoundary: () => <Text>Leaf fallback</Text> },
      default: () => {
        throw new Error('Broken leaf');
      },
    },
  });

  await act(() => router.push('/broken'));

  expect(screen.getByText('Parent fallback: Broken leaf')).toBeVisible();
  expect(warn).toHaveBeenCalledWith(
    'Route "./broken.js" exports unstable_settings.screenErrorBoundary. This setting is only supported in layout routes; use export const ErrorBoundary instead.'
  );

  await act(() => router.back());

  expect(screen.getByText('Home')).toBeVisible();
});

it('anchors a cold-linked sign-in modal to a child group layout', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: () => <Stack />,
      '(app)/_layout': {
        unstable_settings: { anchor: '(root)' },
        default: () => (
          <Stack>
            <Stack.Screen name="(root)" />
            <Stack.Screen name="sign-in" options={{ presentation: 'modal' }} />
          </Stack>
        ),
      },
      '(app)/(root)/_layout': () => <Stack />,
      '(app)/(root)/index': () => <Text>Root index</Text>,
      '(app)/sign-in': () => <Text>Sign in</Text>,
    },
    { initialUrl: '/sign-in' }
  );

  expect(screen.getByText('Sign in')).toBeVisible();
  expect(warn).not.toHaveBeenCalled();

  await act(() => router.back());

  expect(screen.getByText('Root index')).toBeVisible();
});
