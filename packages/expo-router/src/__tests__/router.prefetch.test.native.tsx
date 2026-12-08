import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import { _emitGlobalEvent } from 'expo/dom/global';
import { useEffect, useState } from 'react';
import { Button, Platform, Text } from 'react-native';

import { ExpoRoot } from '../ExpoRoot';
import { useGlobalSearchParams, useLocalSearchParams, usePathname, useRouter } from '../hooks';
import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { getMockContext, renderRouter } from '../testing-library';
import { useIsFocused } from '../useIsFocused';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('throws before the root mounts and prepares the screen once it mounts', async () => {
  expect(() => router.prefetch('/details')).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  expect(screen.queryByText('Details', { includeHiddenElements: true })).toBeNull();
  await act(() => router.prefetch('/details'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Details', { includeHiddenElements: true })).not.toBeVisible();
});

it('prepares a sibling without changing focus or adding a Back destination', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    list: function List() {
      return <Text>List focused: {String(useIsFocused())}</Text>;
    },
    details: function Details() {
      return <Text>Details focused: {String(useIsFocused())}</Text>;
    },
  });

  await act(() => router.push('/list'));
  expect(screen.getByText('List focused: true')).toBeVisible();
  expect(screen.queryByText('Details focused: false', { includeHiddenElements: true })).toBeNull();

  await act(() => router.prefetch('/details'));

  expect(screen.getByText('List focused: true')).toBeVisible();
  expect(
    screen.getByText('Details focused: false', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the active screen visible in the default Slot', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    list: () => <Text>List</Text>,
    details: () => <Text>Details</Text>,
  });

  await act(() => router.push('/list'));
  await act(() => router.prefetch('/details'));

  expect(screen.getByText('List')).toBeVisible();
  expect(screen.queryByText('Details', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('prepares both destinations in one batch and preserves their drafts through Back', async () => {
  let draftSeed = 'Prepared';
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    first: function First() {
      const [draft] = useState(draftSeed);
      return <Text>First draft: {draft}</Text>;
    },
    later: function Later() {
      const [draft] = useState(draftSeed);
      return <Text>Later draft: {draft}</Text>;
    },
  });

  await act(() => {
    router.prefetch('/first');
    router.prefetch('/later');
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(
    screen.getByText('First draft: Prepared', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(
    screen.getByText('Later draft: Prepared', { includeHiddenElements: true })
  ).not.toBeVisible();

  draftSeed = 'Fresh';
  await act(() => router.navigate('/first'));
  expect(screen.getByText('First draft: Prepared')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  await act(() => router.push('/later'));
  expect(screen.getByText('Later draft: Prepared')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('reuses the prepared draft when replacing the current screen', async () => {
  let draftSeed = 'Prepared details draft';
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    list: () => <Text>List</Text>,
    details: function Details() {
      const [draft] = useState(draftSeed);
      return <Text>{draft}</Text>;
    },
  });

  await act(() => router.push('/list'));
  await act(() => router.prefetch('/details'));

  expect(screen.getByText('List')).toBeVisible();
  expect(
    screen.getByText('Prepared details draft', { includeHiddenElements: true })
  ).not.toBeVisible();

  draftSeed = 'Fresh details draft';
  await act(() => router.replace('/details'));
  expect(screen.getByText('Prepared details draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps an existing prepared draft when a second destination is prefetched', async () => {
  let draftSeed = 'First draft';
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    first: function First() {
      const [draft] = useState(draftSeed);
      return <Text>{draft}</Text>;
    },
    second: () => <Text>Second screen</Text>,
  });

  await act(() => router.prefetch('/first'));
  expect(screen.getByText('First draft', { includeHiddenElements: true })).not.toBeVisible();

  draftSeed = 'Later draft';
  await act(() => router.prefetch('/second'));

  expect(screen.getByText('First draft', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByText('Second screen', { includeHiddenElements: true })).not.toBeVisible();
  await act(() => router.push('/first'));
  expect(screen.getByText('First draft')).toBeVisible();
});

it('keeps one prepared screen and one visit when the same href is prefetched twice', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  await act(() => router.prefetch('/details'));
  await act(() => router.prefetch('/details'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getAllByText('Details', { includeHiddenElements: true })).toHaveLength(1);
  expect(screen.getByText('Details', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('resolves a document-relative href and decodes its query before opening the screen', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/current': () => <Text>Current</Text>,
    'catalog/target': function Sibling() {
      const { tab } = useLocalSearchParams();
      return <Text>Sibling: {tab}</Text>;
    },
    'catalog/current/target': () => <Text>Child target</Text>,
  });

  await act(() => router.push('/catalog/current'));
  await act(() => router.prefetch('./target?tab=Activity%20Log'));

  expect(screen.getByText('Current')).toBeVisible();
  expect(
    screen.getByText('Sibling: Activity Log', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(screen.queryByText('Child target', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/catalog/target?tab=Activity%20Log'));
  expect(screen.getByText('Sibling: Activity Log')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Current')).toBeVisible();
});

it('resolves from the current directory when relativeToDirectory is true', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/current': () => <Text>Current</Text>,
    'catalog/target': () => <Text>Sibling target</Text>,
    'catalog/current/target': () => <Text>Child target</Text>,
  });

  await act(() => router.push('/catalog/current'));
  await act(() => router.prefetch('./target', { relativeToDirectory: true }));

  expect(screen.getByText('Current')).toBeVisible();
  expect(screen.getByText('Child target', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('Sibling target', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/catalog/current/target'));
  expect(screen.getByText('Child target')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Current')).toBeVisible();
});

it('resolves a relative href from the actual catch-all path', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'docs/[...slug]': () => <Text>Document</Text>,
    'docs/one/summary': () => <Text>Section summary</Text>,
    'docs/summary': () => <Text>Top-level summary</Text>,
  });

  await act(() => router.push('/docs/one/two'));
  await act(() => router.prefetch('./summary'));

  expect(screen.getByText('Document')).toBeVisible();
  expect(screen.getByText('Section summary', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('Top-level summary', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/docs/one/summary'));
  expect(screen.getByText('Section summary')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Document')).toBeVisible();
});

it('resolves a parent-relative path with a destination in the background', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/items/current': () => <Text>Current</Text>,
    'catalog/archive': () => <Text>Archive</Text>,
  });

  await act(() => router.push('/catalog/items/current'));
  await act(() => router.prefetch('../archive'));

  expect(screen.getByText('Current')).toBeVisible();
  expect(screen.getByText('Archive', { includeHiddenElements: true })).not.toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('prefers the active group when routes share a URL', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(a)/index': () => <Text>A Home</Text>,
      '(a)/test': () => <Text>A Test</Text>,
      '(b)/index': () => <Text>B Home</Text>,
      '(b)/test': () => <Text>B Test</Text>,
    },
    { initialUrl: '/(b)' }
  );

  await act(() => router.prefetch('/test'));

  expect(screen.getByText('B Home')).toBeVisible();
  expect(screen.getByText('B Test', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('A Test', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/(b)/test'));
  expect(screen.getByText('B Test')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('B Home')).toBeVisible();
});

it('prefers the active group when its matching route is nested more deeply', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(a)/index': () => <Text>A Home</Text>,
      '(a)/test': () => <Text>A Test</Text>,
      '(b)/index': () => <Text>B Home</Text>,
      '(b)/(c)/test': () => <Text>B/C Test</Text>,
    },
    { initialUrl: '/(b)' }
  );

  await act(() => router.prefetch('/test'));

  expect(screen.getByText('B Home')).toBeVisible();
  expect(screen.getByText('B/C Test', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('A Test', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/(b)/(c)/test'));
  expect(screen.getByText('B/C Test')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('B Home')).toBeVisible();
});

it('prepares the requested group even when another group is active', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(a)/index': () => <Text>A Home</Text>,
      '(a)/test': () => <Text>A Test</Text>,
      '(b)/index': () => <Text>B Home</Text>,
      '(b)/test': () => <Text>B Test</Text>,
    },
    { initialUrl: '/(b)' }
  );

  await act(() => router.prefetch('/(a)/test'));

  expect(screen.getByText('B Home')).toBeVisible();
  expect(screen.getByText('A Test', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('B Test', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/(a)/test'));
  expect(screen.getByText('A Test')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('B Home')).toBeVisible();
});

it('preserves the visible draft and history when prefetching the current URL', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'directory/_layout': () => <Stack />,
    'directory/index': function Directory() {
      const [draft, setDraft] = useState('Empty directory draft');
      return (
        <>
          <Text>{draft}</Text>
          <Text>Directory focused: {String(useIsFocused())}</Text>
          <Button title="Save directory draft" onPress={() => setDraft('Saved directory draft')} />
        </>
      );
    },
  });

  await act(() => router.push('/directory'));
  await fireEvent.press(screen.getByRole('button', { name: /^Save directory draft$/i }));
  await act(() => router.prefetch('/directory'));

  expect(screen.getByText('Saved directory draft')).toBeVisible();
  expect(screen.getByText('Directory focused: true')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('prepares the leaf of an unopened nested stack and reuses it on push', async () => {
  let draftSeed = 'Prepared banana draft';
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'directory/_layout': () => <Stack />,
    'directory/index': () => <Text>Directory</Text>,
    'directory/apple/_layout': () => <Stack />,
    'directory/apple/banana/_layout': () => <Stack />,
    'directory/apple/banana/index': function Banana() {
      const [draft] = useState(draftSeed);
      return <Text>{draft}</Text>;
    },
  });

  await act(() => router.push('/directory'));
  await act(() => router.prefetch('/directory/apple/banana'));

  expect(screen.getByText('Directory')).toBeVisible();
  expect(
    screen.getByText('Prepared banana draft', { includeHiddenElements: true })
  ).not.toBeVisible();

  draftSeed = 'Fresh banana draft';
  await act(() => router.push('/directory/apple/banana'));
  expect(screen.getByText('Prepared banana draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Directory')).toBeVisible();
});

it('prepares a sibling in an ancestor stack and keeps the deep screen draft', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'directory/_layout': () => <Stack />,
    'directory/test': () => <Text>Ancestor test screen</Text>,
    'directory/apple/_layout': () => <Stack />,
    'directory/apple/banana/_layout': () => <Stack />,
    'directory/apple/banana/index': function Banana() {
      const [draft, setDraft] = useState('Empty banana draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button title="Save banana draft" onPress={() => setDraft('Saved banana draft')} />
        </>
      );
    },
  });

  await act(() => router.push('/directory/apple/banana'));
  await fireEvent.press(screen.getByRole('button', { name: /^Save banana draft$/i }));
  await act(() => router.prefetch('/directory/test'));

  expect(screen.getByText('Saved banana draft')).toBeVisible();
  expect(
    screen.getByText('Ancestor test screen', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.push('/directory/test'));
  expect(screen.getByText('Ancestor test screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Saved banana draft')).toBeVisible();
});

it("prepares a screen in an inactive tab and preserves that tab's stack", async () => {
  let draftSeed = 'Prepared details draft';
  await renderRouter({
    _layout: () => <Stack />,
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home tab button' }} />
        <Tabs.Screen name="search" options={{ tabBarAccessibilityLabel: 'Search tab button' }} />
      </Tabs>
    ),
    '(tabs)/index': () => <Text>Home tab</Text>,
    '(tabs)/search/_layout': () => <Stack />,
    '(tabs)/search/index': () => <Text>Search tab</Text>,
    '(tabs)/search/results': function Results() {
      const [draft, setDraft] = useState('Empty results draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button title="Save results draft" onPress={() => setDraft('Saved results draft')} />
        </>
      );
    },
    '(tabs)/search/details': function Details() {
      const [draft] = useState(draftSeed);
      return <Text>{draft}</Text>;
    },
  });

  await fireEvent.press(screen.getByLabelText('Search tab button'));
  expect(screen.getByText('Search tab')).toBeVisible();
  await act(() => router.push('/search/results'));
  await fireEvent.press(screen.getByRole('button', { name: /^Save results draft$/i }));
  await fireEvent.press(screen.getByLabelText('Home tab button'));
  expect(screen.getByText('Home tab')).toBeVisible();

  await act(() => router.prefetch('/search/details'));

  expect(screen.getByText('Home tab')).toBeVisible();
  expect(
    screen.getByText('Prepared details draft', { includeHiddenElements: true })
  ).not.toBeVisible();

  draftSeed = 'Fresh details draft';
  await fireEvent.press(screen.getByLabelText('Search tab button'));
  expect(screen.getByText('Saved results draft')).toBeVisible();
  await act(() => router.push('/search/details'));
  expect(screen.getByText('Prepared details draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Saved results draft')).toBeVisible();
});

it('reuses a prepared lazy tab when it is selected for the first time', async () => {
  let draftSeed = 'Prepared settings draft';
  await renderRouter({
    _layout: () => <Stack />,
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home tab button' }} />
        <Tabs.Screen
          name="settings"
          options={{ tabBarAccessibilityLabel: 'Settings tab button' }}
        />
      </Tabs>
    ),
    '(tabs)/index': () => <Text>Home tab</Text>,
    '(tabs)/settings': function Settings() {
      const [draft] = useState(draftSeed);
      return <Text>{draft}</Text>;
    },
  });

  expect(screen.queryByText('Prepared settings draft', { includeHiddenElements: true })).toBeNull();

  await act(() => router.prefetch('/settings'));

  expect(screen.getByText('Home tab')).toBeVisible();
  expect(
    screen.getByText('Prepared settings draft', { includeHiddenElements: true })
  ).not.toBeVisible();

  draftSeed = 'Fresh settings draft';
  await fireEvent.press(screen.getByLabelText('Settings tab button'));
  expect(screen.getByText('Prepared settings draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home tab')).toBeVisible();
});

it('opens prefetched details on the first tab press when the tab stack has no anchor', async () => {
  let draftSeed = 'Prepared search details draft';
  await renderRouter({
    _layout: () => <Stack />,
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="search" options={{ tabBarAccessibilityLabel: 'Search tab button' }} />
      </Tabs>
    ),
    '(tabs)/index': () => <Text>Home tab</Text>,
    '(tabs)/search/_layout': () => <Stack />,
    '(tabs)/search/index': () => <Text>Search index</Text>,
    '(tabs)/search/details': function SearchDetails() {
      const [draft] = useState(draftSeed);
      return <Text>{draft}</Text>;
    },
  });

  expect(
    screen.queryByText('Prepared search details draft', { includeHiddenElements: true })
  ).toBeNull();

  await act(() => router.prefetch('/search/details'));

  expect(screen.getByText('Home tab')).toBeVisible();
  expect(
    screen.getByText('Prepared search details draft', { includeHiddenElements: true })
  ).not.toBeVisible();

  draftSeed = 'Fresh search details draft';
  await fireEvent.press(screen.getByLabelText('Search tab button'));
  expect(screen.getByText('Prepared search details draft')).toBeVisible();
  expect(screen).toHavePathname('/search/details');

  await act(() => router.back());
  expect(screen.getByText('Home tab')).toBeVisible();
});

it('opens prefetched details as the first screen of an anchored tab stack', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="search" options={{ tabBarAccessibilityLabel: 'Search tab button' }} />
      </Tabs>
    ),
    '(tabs)/index': () => <Text>Home tab</Text>,
    '(tabs)/search/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'index' } },
    '(tabs)/search/index': () => <Text>Search index</Text>,
    '(tabs)/search/details': () => <Text>Search details</Text>,
  });

  expect(screen.queryByText('Search details', { includeHiddenElements: true })).toBeNull();

  await act(() => router.prefetch('/search/details'));

  expect(screen.getByText('Home tab')).toBeVisible();
  expect(screen.getByText('Search details', { includeHiddenElements: true })).not.toBeVisible();

  await fireEvent.press(screen.getByLabelText('Search tab button'));
  expect(screen.getByText('Search details')).toBeVisible();
  expect(screen).toHavePathname('/search/details');

  await act(() => router.back());
  expect(screen.getByText('Home tab')).toBeVisible();
});

it('keeps the tab stack anchor below prefetched details when withAnchor is set', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="search" options={{ tabBarAccessibilityLabel: 'Search tab button' }} />
      </Tabs>
    ),
    '(tabs)/index': () => <Text>Home tab</Text>,
    '(tabs)/search/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'index' } },
    '(tabs)/search/index': () => <Text>Search index</Text>,
    '(tabs)/search/details': () => <Text>Search details</Text>,
  });

  expect(screen.queryByText('Search details', { includeHiddenElements: true })).toBeNull();

  await act(() => router.prefetch('/search/details', { withAnchor: true }));

  expect(screen.getByText('Home tab')).toBeVisible();
  expect(screen.getByText('Search details', { includeHiddenElements: true })).not.toBeVisible();

  await fireEvent.press(screen.getByLabelText('Search tab button'));
  expect(screen.getByText('Search details')).toBeVisible();
  expect(screen).toHavePathname('/search/details');

  await act(() => router.back());
  expect(screen.getByText('Search index')).toBeVisible();
});

it('includes the declared anchor when prefetch requests it', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'index' } },
    'catalog/index': () => <Text>Catalog</Text>,
    'catalog/details': () => <Text>Details</Text>,
  });

  await act(() => router.prefetch('/catalog/details', { withAnchor: true }));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Details', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByText('Catalog', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.push('/catalog/details'));
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Catalog')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('leaves the declared anchor out when prefetch is called without withAnchor', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'index' } },
    'catalog/index': () => <Text>Catalog</Text>,
    'catalog/details': () => <Text>Details</Text>,
  });

  await act(() => router.prefetch('/catalog/details'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Details', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('Catalog', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/catalog/details'));
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('does not mount a protected screen until access is enabled', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [allowed, setAllowed] = useState(false);
      return (
        <>
          <Button title="Enable access" onPress={() => setAllowed(true)} />
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Screen name="list" />
            <Stack.Protected guard={allowed}>
              <Stack.Screen name="protected" />
            </Stack.Protected>
          </Stack>
        </>
      );
    },
    index: () => <Text>Home</Text>,
    list: () => <Text>List</Text>,
    protected: () => <Text>Protected content</Text>,
  });

  await act(() => router.push('/list'));
  await act(() => router.prefetch('/protected'));

  expect(screen.getByText('List')).toBeVisible();
  expect(screen.queryByText('Protected content', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: /^Enable access$/i }));
  await act(() => router.push('/protected'));
  expect(screen.getByText('Protected content')).toBeVisible();
});

it('accepts an object href with dynamic and query params through useRouter', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const router = useRouter();
      return (
        <Button
          title="Prepare User 42"
          onPress={() =>
            router.prefetch({ pathname: '/users/[id]', params: { id: '42', tab: 'activity' } })
          }
        />
      );
    },
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      return (
        <Text>
          User {id}: {tab}
        </Text>
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: /^Prepare User 42$/i }));

  expect(screen.getByRole('button', { name: /^Prepare User 42$/i })).toBeVisible();
  expect(screen.getByText('User 42: activity', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.push('/users/42?tab=activity'));
  expect(screen.getByText('User 42: activity')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByRole('button', { name: /^Prepare User 42$/i })).toBeVisible();
});

it('preparing an unmatched href through useRouter leaves the current visit intact', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    list: function List() {
      const router = useRouter();
      return <Button title="Prepare missing page" onPress={() => router.prefetch('/404')} />;
    },
    details: () => <Text>Details</Text>,
  });

  await act(() => router.push('/list'));
  await fireEvent.press(screen.getByRole('button', { name: /^Prepare missing page$/i }));

  expect(screen.getByRole('button', { name: /^Prepare missing page$/i })).toBeVisible();
  expect(screen.queryByText('Unmatched Route')).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
});

it('keeps the active pathname and global query when preparing another route', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/current': function Current() {
      const pathname = usePathname();
      const { tab } = useGlobalSearchParams();
      return (
        <Text>
          Current: {pathname}, tab: {tab ?? 'none'}
        </Text>
      );
    },
    'catalog/target': () => <Text>Catalog target</Text>,
    'other/thing': () => <Text>Other screen</Text>,
    'other/target': () => <Text>Other target</Text>,
  });

  await act(() => router.push('/catalog/current'));
  await act(() => router.prefetch('/other/thing?tab=activity'));

  expect(screen.getByText('Current: /catalog/current, tab: none')).toBeVisible();
  expect(screen.getByText('Other screen', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.push('./target'));
  expect(screen.getByText('Catalog target')).toBeVisible();
  expect(screen.queryByText('Other target', { includeHiddenElements: true })).toBeNull();
});

it('prepares different query data without rewriting the active screen', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: function Details() {
      const { tab } = useLocalSearchParams();
      return <Text>Details: {tab}</Text>;
    },
  });

  await act(() => router.push('/details?tab=overview'));
  await act(() => router.prefetch('/details?tab=activity'));

  expect(screen.getByText('Details: overview')).toBeVisible();
  expect(screen.getByText('Details: activity', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it.skip("keeps the active query when the prepared href shares the visible screen's configured ID", async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="users/[id]" dangerouslySingular />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, mode } = useLocalSearchParams();
      return (
        <Text>
          User {id}: {mode}
        </Text>
      );
    },
  });

  await act(() => router.push('/users/42?mode=read'));
  expect(screen.getByText('User 42: read')).toBeVisible();

  await act(() => router.prefetch('/users/42?mode=edit'));

  expect(screen.getByText('User 42: read')).toBeVisible();
  await act(() => router.navigate('/users/42?mode=edit'));
  expect(screen.getByText('User 42: edit')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('prepares new query data on a second prefetch of the same screen', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    search: function Search() {
      const { q } = useLocalSearchParams();
      return <Text>Results: {q}</Text>;
    },
  });

  await act(() => router.prefetch('/search?q=old'));
  expect(screen.getByText('Results: old', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.prefetch('/search?q=new'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Results: new', { includeHiddenElements: true })).not.toBeVisible();
  await act(() => router.push('/search?q=new'));
  expect(screen.getByText('Results: new')).toBeVisible();
});

it('prepares a fresh draft when prefetch is called again with a different dynamic path', async () => {
  let draftSeed = 'Prepared';
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [draft] = useState(`${draftSeed} for ${id}`);
      return (
        <Text>
          User {id}: {draft}
        </Text>
      );
    },
  });

  await act(() => router.prefetch('/users/42'));
  expect(
    screen.getByText('User 42: Prepared for 42', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.prefetch('/users/7'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(
    screen.getByText('User 7: Prepared for 7', { includeHiddenElements: true })
  ).not.toBeVisible();

  draftSeed = 'Fresh';
  await act(() => router.push('/users/7'));
  expect(screen.getByText('User 7: Prepared for 7')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps separate prepared drafts for two configured screen IDs', async () => {
  let draftSeed = 'Prepared';
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="users/[id]" dangerouslySingular />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [draft] = useState(`${draftSeed} for ${id}`);
      return (
        <Text>
          User {id}: {draft}
        </Text>
      );
    },
  });

  await act(() => router.prefetch('/users/42'));
  await act(() => router.prefetch('/users/7'));

  expect(
    screen.getByText('User 42: Prepared for 42', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(
    screen.getByText('User 7: Prepared for 7', { includeHiddenElements: true })
  ).not.toBeVisible();

  draftSeed = 'Fresh';
  await act(() => router.push('/users/42'));
  expect(screen.getByText('User 42: Prepared for 42')).toBeVisible();
  expect(
    screen.getByText('User 7: Prepared for 7', { includeHiddenElements: true })
  ).not.toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  await act(() => router.push('/users/7'));
  expect(screen.getByText('User 7: Prepared for 7')).toBeVisible();
});

it('keeps earlier visits when prefetch is called with dangerouslySingular', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { visit } = useLocalSearchParams();
      return <Text>User visit: {visit}</Text>;
    },
  });

  await act(() => router.push('/users/42?visit=first'));
  await act(() => router.push('/users/42?visit=second'));
  expect(screen.getByText('User visit: second')).toBeVisible();
  await act(() => router.prefetch('/users/42', { dangerouslySingular: true }));

  expect(screen.getByText('User visit: second')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('User visit: first')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('ignores a bare parent href during prefetch', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/index': () => <Text>Catalog</Text>,
    'catalog/items/current': () => <Text>Current</Text>,
  });

  await act(() => router.push('/catalog/items/current'));
  await act(() => router.prefetch('..'));
  expect(screen.getByText('Current')).toBeVisible();
  expect(screen.queryByText('Catalog', { includeHiddenElements: true })).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('ignores a bare parent href with a trailing slash during prefetch', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/index': () => <Text>Catalog</Text>,
    'catalog/items/current': () => <Text>Current</Text>,
  });

  await act(() => router.push('/catalog/items/current'));
  await act(() => router.prefetch('../'));
  expect(screen.getByText('Current')).toBeVisible();
  expect(screen.queryByText('Catalog', { includeHiddenElements: true })).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('prefetching an external href leaves the app in the foreground', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    list: () => <Text>List</Text>,
  });

  await act(() => router.push('/list'));
  await act(() => router.prefetch('https://example.com/help'));

  expect(screen.getByText('List')).toBeVisible();
  expect(openURL).not.toHaveBeenCalled();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

(Platform.OS === 'android' ? it.skip : it)(
  'defers a hook prefetch from a prepared screen until that screen opens',
  async () => {
    await renderRouter({
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      intermediate: function Intermediate() {
        const router = useRouter();
        useEffect(() => {
          router.prefetch('/third');
        }, [router]);
        return (
          <>
            <Text>Intermediate</Text>
            <Button title="Prepare Third" onPress={() => router.prefetch('/third')} />
          </>
        );
      },
      third: () => <Text>Third</Text>,
    });

    await act(() => router.prefetch('/intermediate'));

    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.getByText('Intermediate', { includeHiddenElements: true })).not.toBeVisible();
    expect(screen.queryByText('Third', { includeHiddenElements: true })).toBeNull();

    await act(() => router.push('/intermediate'));
    expect(screen.getByText('Intermediate')).toBeVisible();
    await fireEvent.press(screen.getByRole('button', { name: 'Prepare Third' }));
    expect(screen.getByText('Third', { includeHiddenElements: true })).not.toBeVisible();
  }
);

it.skip('opening another dynamic path does not reuse the prepared draft of a different path', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [draft] = useState(`Draft for ${id}`);
      return (
        <Text>
          User {id}: {draft}
        </Text>
      );
    },
  });

  await act(() => router.prefetch('/users/42'));
  expect(
    screen.getByText('User 42: Draft for 42', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.push('/users/7'));

  expect(screen.getByText('User 7: Draft for 7')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it("prefetches within the hook's root when the singleton is bound to another root", async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const first = getMockContext({
    _layout: () => <Stack />,
    index: function First() {
      const router = useRouter();
      return <Button title="Prepare first details" onPress={() => router.prefetch('/details')} />;
    },
    details: () => <Text>First details</Text>,
  });
  const second = getMockContext({
    _layout: () => <Stack />,
    index: () => <Text>Second home</Text>,
    details: () => <Text>Second details</Text>,
  });
  await render(
    <>
      <ExpoRoot context={first} location="/" />
      <ExpoRoot context={second} location="/" />
    </>
  );

  expect(warn).toHaveBeenCalledWith(
    'Your app mounted a second time while the first instance was still running. This can happen during an Android Activity relaunch when a configuration change is not listed in `android:configChanges`. Expo Router keeps working, but the app state may reset.'
  );
  await fireEvent.press(screen.getByRole('button', { name: /^Prepare first details$/i }));

  expect(screen.getByRole('button', { name: /^Prepare first details$/i })).toBeVisible();
  expect(screen.getByText('First details', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('Second details', { includeHiddenElements: true })).toBeNull();

  await act(() => router.prefetch('/details'));
  expect(screen.getByText('Second home')).toBeVisible();
  expect(screen.getByText('Second details', { includeHiddenElements: true })).not.toBeVisible();
});

it('preserves the host anchor when useRouter prefetch crosses the DOM component bridge', async () => {
  let draftSeed = 'Prepared details draft';
  const host = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'index' } },
    'catalog/index': () => <Text>Catalog</Text>,
    'catalog/details': function Details() {
      const [draft] = useState(draftSeed);
      return <Text>{draft}</Text>;
    },
  });

  function DomScreen() {
    const router = useRouter();
    return (
      <Button
        title="Prepare host details"
        onPress={() => router.prefetch('/catalog/details', { withAnchor: true })}
      />
    );
  }

  const dom = await render(<DomScreen />);
  const postMessage = jest.fn<void, [string]>();

  // Jest runs the component and the host in one process. Only emulate the WebView transport.
  Object.defineProperties(globalThis, {
    $$EXPO_INITIAL_PROPS: { configurable: true, value: {} },
    ReactNativeWebView: { configurable: true, value: { postMessage } },
  });
  try {
    await fireEvent.press(dom.getByRole('button', { name: /^Prepare host details$/i }));
  } finally {
    Reflect.deleteProperty(globalThis, '$$EXPO_INITIAL_PROPS');
    Reflect.deleteProperty(globalThis, 'ReactNativeWebView');
    await dom.unmount();
  }

  expect(postMessage).toHaveBeenCalledTimes(1);
  await act(() => _emitGlobalEvent(JSON.parse(postMessage.mock.calls[0]![0])));

  expect(host.getByText('Home')).toBeVisible();
  expect(
    host.getByText('Prepared details draft', { includeHiddenElements: true })
  ).not.toBeVisible();
  draftSeed = 'Fresh details draft';
  await act(() => router.push('/catalog/details'));
  expect(host.getByText('Prepared details draft')).toBeVisible();
  await act(() => router.back());
  expect(host.getByText('Catalog')).toBeVisible();
});
