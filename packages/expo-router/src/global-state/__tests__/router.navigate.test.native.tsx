import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import { _emitGlobalEvent } from 'expo/dom/global';
import { Suspense, use, useEffect, useState } from 'react';
import { Alert, Button, Text } from 'react-native';

import {
  router,
  useLocalSearchParams,
  usePathname,
  usePreventRemove,
  useRouter,
  useSegments,
  useUnstableGlobalHref,
} from '../../exports';
import { Stack } from '../../layouts/Stack';
import { Tabs } from '../../layouts/Tabs';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('opens a new screen from a hook action and goes back to the calling screen', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const router = useRouter();
      return (
        <Button
          title="Open About"
          accessibilityLabel="Open About"
          onPress={() => router.navigate('/about')}
        />
      );
    },
    about: () => <Text>About</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Open About'));
  expect(screen.getByText('About')).toBeVisible();
  expect(screen.getByLabelText('Open About', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByLabelText('Open About')).toBeVisible();
});

it('navigates to the user index with an undefined dynamic path param', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const router = useRouter();
      return (
        <Button
          title="Open user"
          accessibilityLabel="Open user"
          onPress={() => router.navigate({ pathname: '/user/[id]', params: { id: undefined } })}
        />
      );
    },
    'user/index': () => <Text>User index</Text>,
    'user/[id]': () => <Text>User details</Text>,
  });

  await act(() => router.push('/edit'));
  await fireEvent.press(screen.getByLabelText('Open user'));
  expect(screen.getByText('User index')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByLabelText('Open user')).toBeVisible();
});

it('navigates to the user index with a null dynamic path param', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const router = useRouter();
      return (
        <Button
          title="Open user"
          accessibilityLabel="Open user"
          onPress={() => router.navigate({ pathname: '/user/[id]', params: { id: null } })}
        />
      );
    },
    'user/index': () => <Text>User index</Text>,
    'user/[id]': () => <Text>User details</Text>,
  });

  await act(() => router.push('/edit'));
  await fireEvent.press(screen.getByLabelText('Open user'));
  expect(screen.getByText('User index')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByLabelText('Open user')).toBeVisible();
});

it('keeps the focused screen draft and Back destination when its hook navigates to the same href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    settings: function Settings() {
      const router = useRouter();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button
            title="Save settings draft"
            accessibilityLabel="Save settings draft"
            onPress={() => setDraft('Saved draft')}
          />
          <Button
            title="Open Settings again"
            accessibilityLabel="Open Settings again"
            onPress={() => router.navigate('/settings')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/settings'));
  await fireEvent.press(screen.getByLabelText('Save settings draft'));
  expect(screen.getByText('Saved draft')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Open Settings again'));
  expect(screen.getByText('Saved draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('replaces and clears query values in a focused screen without losing its draft', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    settings: function Settings() {
      const { tab = 'none', legacy = 'none' } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>Tab: {tab}</Text>
          <Text>Legacy: {legacy}</Text>
          <Text>{useUnstableGlobalHref()}</Text>
          <Text>{draft}</Text>
          <Button
            title="Save draft"
            accessibilityLabel="Save draft"
            onPress={() => setDraft('Saved draft')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/settings?tab=overview&legacy=yes'));
  expect(screen.getByText('Tab: overview')).toBeVisible();
  expect(screen.getByText('Legacy: yes')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Save draft'));

  await act(() => router.navigate('/settings?tab=activity'));
  expect(screen.getByText('Tab: activity')).toBeVisible();
  expect(screen.getByText('Legacy: none')).toBeVisible();
  expect(screen.getByText('/settings?tab=activity')).toBeVisible();
  expect(screen.getByText('Saved draft')).toBeVisible();

  await act(() => router.navigate('/settings'));
  expect(screen.getByText('Tab: none')).toBeVisible();
  expect(screen.getByText('Legacy: none')).toBeVisible();
  expect(screen.getByText('/settings')).toBeVisible();
  expect(screen.getByText('Saved draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('adds a fragment to the focused index without losing its draft or adding history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const { '#': fragment = 'none' } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>Section: {fragment}</Text>
          <Text>{draft}</Text>
          <Button
            accessibilityLabel="Save draft"
            title="Save draft"
            onPress={() => setDraft('Saved draft')}
          />
        </>
      );
    },
  });

  await fireEvent.press(screen.getByLabelText('Save draft'));

  await act(() => router.navigate('/?#hash1'));
  expect(screen.getByText('Section: hash1')).toBeVisible();
  expect(screen.getByText('Saved draft')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('updates query and fragment values together and clears the fragment in the same visit', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    settings: function Settings() {
      const { tab, '#': fragment = 'none' } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>Tab: {tab}</Text>
          <Text>Section: {fragment}</Text>
          <Text>{useUnstableGlobalHref()}</Text>
          <Text>{draft}</Text>
          <Button
            title="Save draft"
            accessibilityLabel="Save draft"
            onPress={() => setDraft('Saved draft')}
          />
        </>
      );
    },
  });

  await act(() => router.navigate('/settings?tab=activity#intro'));
  expect(screen.getByText('Tab: activity')).toBeVisible();
  expect(screen.getByText('Section: intro')).toBeVisible();
  expect(screen.getByText('/settings?tab=activity#intro')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Save draft'));

  await act(() => router.navigate('/settings?tab=history#examples'));
  expect(screen.getByText('Tab: history')).toBeVisible();
  expect(screen.getByText('Section: examples')).toBeVisible();
  expect(screen.getByText('/settings?tab=history#examples')).toBeVisible();
  expect(screen.getByText('Saved draft')).toBeVisible();

  await act(() => router.navigate('/settings?tab=history'));
  expect(screen.getByText('Tab: history')).toBeVisible();
  expect(screen.getByText('Section: none')).toBeVisible();
  expect(screen.getByText('/settings?tab=history')).toBeVisible();
  expect(screen.getByText('Saved draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('opens a fresh visit when navigating to an unfocused earlier static screen', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    profile: function Profile() {
      const [draft, setDraft] = useState('Empty profile draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button
            title="Save profile draft"
            accessibilityLabel="Save profile draft"
            onPress={() => setDraft('Saved profile draft')}
          />
        </>
      );
    },
    settings: () => <Text>Settings</Text>,
    help: () => <Text>Help</Text>,
  });

  await act(() => router.push('/profile'));
  await fireEvent.press(screen.getByLabelText('Save profile draft'));
  expect(screen.getByText('Saved profile draft')).toBeVisible();
  await act(() => router.push('/settings'));
  await act(() => router.push('/help'));
  expect(screen.getByText('Help')).toBeVisible();

  await act(() => router.navigate('/profile'));
  expect(screen.getByText('Empty profile draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Help')).toBeVisible();
});

it('opens a fresh screen for a new dynamic identity and restores the previous draft on Back', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>
            User {id}: {draft}
          </Text>
          <Button
            title="Save user draft"
            accessibilityLabel="Save user draft"
            onPress={() => setDraft('Saved draft')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/users/42'));
  await fireEvent.press(screen.getByLabelText('Save user draft'));

  await act(() => router.navigate('/users/7'));
  expect(screen.getByText('User 7: Empty draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('User 42: Saved draft')).toBeVisible();
});

it('opens a fresh visit with the new query when navigating to an unfocused earlier dynamic screen', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty user draft');
      return (
        <>
          <Text>User {id}</Text>
          <Text>Tab: {tab}</Text>
          <Text>{draft}</Text>
          <Button
            title="Save user draft"
            accessibilityLabel="Save user draft"
            onPress={() => setDraft('Saved user draft')}
          />
        </>
      );
    },
    settings: () => <Text>Settings</Text>,
  });

  await act(() => router.push('/users/42?tab=overview'));
  await fireEvent.press(screen.getByLabelText('Save user draft'));
  expect(screen.getByText('Saved user draft')).toBeVisible();
  await act(() => router.push('/users/7'));
  await act(() => router.push('/settings'));

  await act(() => router.navigate('/users/42?tab=activity'));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Tab: activity')).toBeVisible();
  expect(screen.getByText('Empty user draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Settings')).toBeVisible();
});

it('decodes an object href path parameter and a query value containing an ampersand', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      return (
        <>
          <Text>User {id}</Text>
          <Text>Tab: {tab}</Text>
          <Text>{usePathname()}</Text>
        </>
      );
    },
  });

  await act(() =>
    router.navigate({ pathname: '/users/[id]', params: { id: 'Jane Doe', tab: 'A & B' } })
  );
  expect(screen.getByText('User Jane Doe')).toBeVisible();
  expect(screen.getByText('Tab: A & B')).toBeVisible();
  expect(screen.getByText('/users/Jane Doe')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('opens a new layout when its second path parameter changes', async () => {
  const result = await renderRouter(
    {
      _layout: () => <Stack />,
      '[org]/[project]/_layout': function ProjectLayout() {
        const { org, project } = useLocalSearchParams();
        const [draft, setDraft] = useState('Empty layout draft');
        return (
          <>
            <Text>
              {org}/{project}: {draft}
            </Text>
            <Button
              title="Save layout draft"
              accessibilityLabel="Save layout draft"
              onPress={() => setDraft('Saved layout draft')}
            />
            <Stack />
          </>
        );
      },
      '[org]/[project]/index': () => <Text>Project index</Text>,
    },
    { initialUrl: '/acme/web' }
  );

  expect(screen.getByText('acme/web: Empty layout draft')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Save layout draft'));

  await act(() => router.navigate('/acme/api'));
  expect(result).toHavePathname('/acme/api');
  expect(screen.getByText('acme/api: Empty layout draft')).toBeVisible();

  await act(() => router.back());
  expect(result).toHavePathname('/acme/web');
  expect(screen.getByText('acme/web: Saved layout draft')).toBeVisible();
  expect(screen.getByText('Project index')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('opens a new layout when only its first path parameter changes', async () => {
  const result = await renderRouter(
    {
      _layout: () => <Stack />,
      '[org]/[project]/_layout': function ProjectLayout() {
        const { org, project } = useLocalSearchParams();
        const [draft, setDraft] = useState('Empty layout draft');
        return (
          <>
            <Text>
              {org}/{project}: {draft}
            </Text>
            <Button
              title="Save layout draft"
              accessibilityLabel="Save layout draft"
              onPress={() => setDraft('Saved layout draft')}
            />
            <Stack />
          </>
        );
      },
      '[org]/[project]/index': () => <Text>Project index</Text>,
    },
    { initialUrl: '/acme/web' }
  );

  expect(screen.getByText('acme/web: Empty layout draft')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Save layout draft'));

  await act(() => router.navigate('/other/web'));
  expect(result).toHavePathname('/other/web');
  expect(screen.getByText('other/web: Empty layout draft')).toBeVisible();

  await act(() => router.back());
  expect(result).toHavePathname('/acme/web');
  expect(screen.getByText('acme/web: Saved layout draft')).toBeVisible();
  expect(screen.getByText('Project index')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the existing layout draft when opening another child with the same path parameters', async () => {
  const result = await renderRouter(
    {
      _layout: () => <Stack />,
      '[org]/[project]/_layout': function ProjectLayout() {
        const { org, project } = useLocalSearchParams();
        const [draft, setDraft] = useState('Empty layout draft');
        return (
          <>
            <Text>
              {org}/{project}: {draft}
            </Text>
            <Button
              title="Save layout draft"
              accessibilityLabel="Save layout draft"
              onPress={() => setDraft('Saved layout draft')}
            />
            <Stack />
          </>
        );
      },
      '[org]/[project]/index': () => <Text>Project index</Text>,
      '[org]/[project]/settings': () => <Text>Project settings</Text>,
    },
    { initialUrl: '/acme/web' }
  );

  expect(screen.getByText('acme/web: Empty layout draft')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Save layout draft'));

  await act(() => router.navigate('/acme/web/settings'));
  expect(result).toHavePathname('/acme/web/settings');
  expect(screen.getByText('acme/web: Saved layout draft')).toBeVisible();
  expect(screen.getByText('Project settings')).toBeVisible();

  await act(() => router.back());
  expect(result).toHavePathname('/acme/web');
  expect(screen.getByText('acme/web: Saved layout draft')).toBeVisible();
  expect(screen.getByText('Project index')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('resolves a relative href from the current document by default', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'guide/topic': () => <Text>Topic</Text>,
    'guide/next': function Next() {
      const { mode } = useLocalSearchParams();
      return <Text>Sibling next: {mode}</Text>;
    },
    'guide/topic/next': () => <Text>Nested next</Text>,
  });

  await act(() => router.push('/guide/topic'));
  await act(() => router.navigate('./next?mode=edit'));

  expect(screen.getByText('Sibling next: edit')).toBeVisible();
  expect(screen.queryByText('Nested next', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Topic')).toBeVisible();
});

it('resolves a relative href from the current directory when requested', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'guide/topic': () => <Text>Topic</Text>,
    'guide/next': () => <Text>Sibling next</Text>,
    'guide/topic/next': () => <Text>Nested next</Text>,
  });

  await act(() => router.push('/guide/topic'));
  await act(() => router.navigate('./next', { relativeToDirectory: true }));

  expect(screen.getByText('Nested next')).toBeVisible();
  expect(screen.queryByText('Sibling next', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Topic')).toBeVisible();
});

it('resolves a parent-relative href using the current dynamic path parameter', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'projects/[org]/nested/current': () => <Text>Current</Text>,
    'projects/[org]/article': function Article() {
      const { org } = useLocalSearchParams();
      return <Text>{org} article</Text>;
    },
  });

  await act(() => router.push('/projects/acme/nested/current'));
  await act(() => router.navigate('../article'));

  expect(screen.getByText('acme article')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Current')).toBeVisible();
});

it('uses Back history for bare dot-dot', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
    'guide/index': () => <Text>Guide index</Text>,
    'guide/topic': () => <Text>Topic</Text>,
  });

  await act(() => router.push('/settings'));
  await act(() => router.push('/guide/topic'));
  await act(() => router.navigate('..'));

  expect(screen.getByText('Settings')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('uses Back history for bare dot-dot with a trailing slash', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
    'guide/index': () => <Text>Guide index</Text>,
    'guide/topic': () => <Text>Topic</Text>,
  });

  await act(() => router.push('/settings'));
  await act(() => router.push('/guide/topic'));
  await act(() => router.navigate('../'));

  expect(screen.getByText('Settings')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('uses Back history for bare dot-dot with relativeToDirectory enabled', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
    'guide/index': () => <Text>Guide index</Text>,
    'guide/topic': () => <Text>Topic</Text>,
  });

  await act(() => router.push('/settings'));
  await act(() => router.push('/guide/topic'));
  await act(() => router.navigate('..', { relativeToDirectory: true }));

  expect(screen.getByText('Settings')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps an encoded fragment delimiter in the current dynamic segment when resolving a relative href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'projects/[org]/current': function Current() {
      const { org } = useLocalSearchParams();
      return <Text>Editing {org}</Text>;
    },
    'projects/[org]/next': function Next() {
      const { org } = useLocalSearchParams();
      return <Text>Next for {org}</Text>;
    },
    'projects/next': () => <Text>Global next</Text>,
  });

  await act(() => router.push('/projects/a%23b/current'));
  expect(screen.getByText('Editing a#b')).toBeVisible();

  await act(() => router.navigate('./next'));
  expect(screen.getByText('Next for a#b')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Editing a#b')).toBeVisible();
});

it('inserts the configured non-index anchor before a new child stack destination', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'list' } },
    'catalog/index': () => <Text>Catalog index</Text>,
    'catalog/list': () => <Text>Catalog list</Text>,
    'catalog/item': () => <Text>Item</Text>,
  });

  await act(() => router.navigate('/catalog/item', { withAnchor: true }));
  expect(screen.getByText('Item')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Catalog list')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('opens a new child stack without inserting its anchor by default', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'index' } },
    'catalog/index': () => <Text>Catalog index</Text>,
    'catalog/item': () => <Text>Item</Text>,
  });

  await act(() => router.navigate('/catalog/item'));
  expect(screen.getByText('Item')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('does not duplicate the anchor when it is also the destination', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'index' } },
    'catalog/index': () => <Text>Catalog index</Text>,
    'catalog/item': () => <Text>Item</Text>,
  });

  await act(() => router.navigate('/catalog', { withAnchor: true }));
  expect(screen.getByText('Catalog index')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('includes the anchors of both newly opened nested stacks', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'shop/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'index' } },
    'shop/index': () => <Text>Shop index</Text>,
    'shop/catalog/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'index' } },
    'shop/catalog/index': () => <Text>Catalog index</Text>,
    'shop/catalog/item': () => <Text>Item</Text>,
  });

  await act(() => router.navigate('/shop/catalog/item', { withAnchor: true }));
  expect(screen.getByText('Item')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Catalog index')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Shop index')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it.skip('passes the dynamic layout parameter to an inserted anchor', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    '[user]/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'index' } },
    '[user]/index': function Profile() {
      const { user = 'missing' } = useLocalSearchParams();
      return <Text>Profile {user}</Text>;
    },
    '[user]/[post]': function Post() {
      const { user, post } = useLocalSearchParams();
      return (
        <Text>
          Post {user} {post}
        </Text>
      );
    },
  });

  await act(() => router.navigate('/alice/42', { withAnchor: true }));
  expect(screen.getByText('Post alice 42')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Profile alice')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('opens a new screen in a visited inactive tab and preserves that tab’s history', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="feed" />
          <Tabs.Screen name="search" />
        </Tabs>
      ),
      'feed/_layout': () => <Stack />,
      'feed/index': () => <Text>Feed index</Text>,
      'feed/detail': function Detail() {
        const [draft, setDraft] = useState('Empty feed detail draft');
        return (
          <>
            <Text>{draft}</Text>
            <Button
              title="Save detail draft"
              accessibilityLabel="Save detail draft"
              onPress={() => setDraft('Saved feed detail draft')}
            />
          </>
        );
      },
      'feed/extra': () => <Text>Extra</Text>,
      search: () => <Text>Search results</Text>,
    },
    { initialUrl: '/feed' }
  );

  expect(screen.getByText('Feed index')).toBeVisible();
  await act(() => router.push('/feed/detail'));
  await fireEvent.press(screen.getByLabelText('Save detail draft'));
  await act(() => router.push('/search'));
  expect(screen.getByText('Search results')).toBeVisible();

  await act(() => router.navigate('/feed/extra'));
  expect(screen.getByText('Extra')).toBeVisible();
  expect(screen.getByText('Search results', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Saved feed detail draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Feed index')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Search results')).toBeVisible();
});

it('opens a fresh tab index visit above the detail screen when navigating to the tab root', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="feed" />
          <Tabs.Screen name="search" />
        </Tabs>
      ),
      'feed/_layout': () => <Stack />,
      'feed/index': function Feed() {
        const [draft, setDraft] = useState('Empty feed index draft');
        return (
          <>
            <Text>{draft}</Text>
            <Button
              title="Save feed draft"
              accessibilityLabel="Save feed draft"
              onPress={() => setDraft('Saved feed index draft')}
            />
          </>
        );
      },
      'feed/detail': () => <Text>Feed detail</Text>,
      search: () => <Text>Search results</Text>,
    },
    { initialUrl: '/feed' }
  );

  await fireEvent.press(screen.getByLabelText('Save feed draft'));
  expect(screen.getByText('Saved feed index draft')).toBeVisible();
  await act(() => router.push('/feed/detail'));
  await act(() => router.push('/search'));
  expect(screen.getByText('Search results')).toBeVisible();

  await act(() => router.navigate('/feed'));
  expect(screen.getByText('Empty feed index draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Feed detail')).toBeVisible();
});

it('keeps the most recent matching draft and removes every older visit of the singular identity', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>
            User {id}: {draft}
          </Text>
          <Text>Tab: {tab}</Text>
          <Button
            title="Save first draft"
            accessibilityLabel="Save first draft"
            onPress={() => setDraft('First draft')}
          />
          <Button
            title="Save latest draft"
            accessibilityLabel="Save latest draft"
            onPress={() => setDraft('Latest draft')}
          />
        </>
      );
    },
    settings: () => <Text>Settings</Text>,
  });

  await act(() => router.push('/users/42'));
  await fireEvent.press(screen.getByLabelText('Save first draft'));
  await act(() => router.push('/users/42'));
  await act(() => router.push('/users/42'));
  await fireEvent.press(screen.getByLabelText('Save latest draft'));
  await act(() => router.push('/users/7'));
  await act(() => router.push('/settings'));

  await act(() => router.navigate('/users/42?tab=activity', { dangerouslySingular: true }));
  expect(screen.getByText('User 42: Latest draft')).toBeVisible();
  expect(screen.getByText('Tab: activity')).toBeVisible();
  expect(screen.queryByText('User 42: First draft', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Settings')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('User 7: Empty draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('reuses and filters visits by a custom singular identity instead of the default path', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, bucket, tab = 'no tab' } = useLocalSearchParams();
      const [original] = useState(`${id}/${bucket}`);
      return (
        <Text>
          User {id}: {bucket} {tab} (opened as {original})
        </Text>
      );
    },
    settings: () => <Text>Settings</Text>,
  });

  await act(() => router.push('/users/42?bucket=shared'));
  await act(() => router.push('/users/9?bucket=other'));
  await act(() => router.push('/users/42?bucket=other'));
  await act(() => router.push('/users/7?bucket=shared'));
  await act(() => router.push('/settings'));

  await act(() =>
    router.navigate('/users/42?bucket=shared&tab=activity', {
      dangerouslySingular: (_, { bucket }) => bucket?.toString(),
    })
  );
  expect(screen.getByText('User 42: shared activity (opened as 7/shared)')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Settings')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('User 42: other no tab (opened as 42/other)')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('User 9: other no tab (opened as 9/other)')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('uses the action’s singular identity before the screen rule and leaves other screen names in history', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="users/[id]" dangerouslySingular />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text>User {id}</Text>;
    },
    team: () => <Text>Team</Text>,
  });

  await act(() => router.push('/users/1?bucket=shared'));
  await act(() => router.push('/team?bucket=shared'));
  await act(() => router.push('/users/2?bucket=other'));
  const getIdentity = jest.fn((name: string, { bucket }: { bucket?: string | string[] }) =>
    new Map([['users/[id]', bucket?.toString()]]).get(name)
  );

  await act(() => router.navigate('/users/3?bucket=shared', { dangerouslySingular: getIdentity }));
  expect(screen.getByText('User 3')).toBeVisible();
  expect(getIdentity).toHaveBeenCalledWith('users/[id]', { id: '3', bucket: 'shared' });

  await act(() => router.back());
  expect(screen.getByText('User 2')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Team')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it.skip('applies singular navigation inside a visited inactive tab stack', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="feed" />
          <Tabs.Screen name="search" />
        </Tabs>
      ),
      'feed/_layout': () => <Stack />,
      'feed/index': () => <Text>Feed index</Text>,
      'feed/users/[id]': function User() {
        const { id } = useLocalSearchParams();
        return <Text>User {id}</Text>;
      },
      'feed/settings': () => <Text>Feed settings</Text>,
      search: () => <Text>Search results</Text>,
    },
    { initialUrl: '/feed' }
  );

  await act(() => router.push('/feed/users/42'));
  await act(() => router.push('/feed/users/42'));
  await act(() => router.push('/feed/users/7'));
  await act(() => router.push('/feed/settings'));
  await act(() => router.push('/search'));
  expect(screen.getByText('Search results')).toBeVisible();

  await act(() => router.navigate('/feed/users/42', { dangerouslySingular: true }));
  expect(screen.getByText('User 42')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Feed settings')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('User 7')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Feed index')).toBeVisible();
});

it('keeps Review open until the user confirms singular removal of a protected draft', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack activityEnabled={false} />,
    index: () => <Text>Home</Text>,
    form: function Form() {
      const [dirty, setDirty] = useState(false);
      usePreventRemove(dirty, ({ repeat }) => {
        Alert.alert('Discard draft?', 'Your draft has unsaved changes.', [
          {
            text: 'Discard',
            onPress: () => {
              setDirty(false);
              repeat();
            },
          },
        ]);
      });
      return (
        <>
          <Text>Form</Text>
          {dirty && <Text>Unsaved draft</Text>}
          <Button title="Edit form" accessibilityLabel="Edit form" onPress={() => setDirty(true)} />
        </>
      );
    },
    review: () => <Text>Review</Text>,
  });

  await act(() => router.push('/form'));
  await fireEvent.press(screen.getByLabelText('Edit form'));
  await act(() => router.push('/form'));
  await act(() => router.push('/review'));

  await act(() => router.navigate('/form', { dangerouslySingular: true }));
  expect(screen.getByText('Review')).toBeVisible();
  expect(screen.getByText('Unsaved draft', { includeHiddenElements: true })).not.toBeVisible();
  expect(alert).toHaveBeenCalledTimes(1);
  expect(alert).toHaveBeenCalledWith('Discard draft?', 'Your draft has unsaved changes.', [
    { text: 'Discard', onPress: expect.any(Function) },
  ]);

  const [discard] = alert.mock.lastCall![2]!;
  await act(() => discard!.onPress!());
  expect(screen.getByText('Form')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Review')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('hands an absolute external href to Linking without adding a visit', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  await act(() => router.navigate('https://example.com/help'));
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('https://example.com/help');
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.navigate('/settings'));
  expect(screen.getByText('Settings')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('adds the HTTPS scheme to a native protocol-relative href', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  await act(() => router.navigate('//example.com/help'));
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('https://example.com/help');
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.navigate('/settings'));
  expect(screen.getByText('Settings')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('hands a mailto href to Linking without adding a visit', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    settings: () => <Text>Settings</Text>,
  });

  await act(() => router.navigate('mailto:help@example.com'));
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('mailto:help@example.com');
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.navigate('/settings'));
  expect(screen.getByText('Settings')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('opens the custom fallback at the unmatched client pathname', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    '+not-found': function NotFound() {
      return <Text>Page not found: {usePathname()}</Text>;
    },
  });

  await act(() => router.navigate('/missing'));
  expect(screen.getByText('Page not found: /missing')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('throws before the singleton is bound and does not replay the attempted navigation', async () => {
  expect(() => router.navigate('/about')).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    about: () => <Text>About</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('About', { includeHiddenElements: true })).toBeNull();

  await act(() => router.navigate('/about'));
  expect(screen.getByText('About')).toBeVisible();
});

it('opens the destination in the hook’s root while the singleton belongs to the newer root', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  let firstRouter!: ReturnType<typeof useRouter>;
  const first = await renderRouter({
    _layout: () => <Stack />,
    index: function FirstHome() {
      firstRouter = useRouter();
      return <Text>First home</Text>;
    },
    details: () => <Text>First details</Text>,
  });
  const second = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Second home</Text>,
    details: () => <Text>Second details</Text>,
  });

  expect(warn).toHaveBeenCalledWith(
    'Your app mounted a second time while the first instance was still running. This can happen during an Android Activity relaunch when a configuration change is not listed in `android:configChanges`. Expo Router keeps working, but the app state may reset.'
  );
  expect(first.getByText('First home')).toBeVisible();
  expect(second.getByText('Second home')).toBeVisible();

  await act(() => firstRouter.navigate('/details'));
  expect(first.getByText('First details')).toBeVisible();
  expect(second.getByText('Second home')).toBeVisible();
  expect(second.queryByText('Second details', { includeHiddenElements: true })).toBeNull();

  await act(() => router.navigate('/details'));
  expect(first.getByText('First details')).toBeVisible();
  expect(second.getByText('Second details')).toBeVisible();
});

it('throws the missing-root error for a hook navigation outside ExpoRoot', async () => {
  const { result } = await renderHook(useRouter);

  expect(() => result.current.navigate('/about')).toThrow(
    new Error(
      'Attempted to navigate from a component rendered outside the Expo Router root. Render the component inside `ExpoRoot`. If this happened inside `ExpoRoot`, please report a bug at https://github.com/expo/expo/issues.'
    )
  );
});

it('resolves a queued relative href against the previous navigation in the same batch', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'guide/start': () => <Text>Guide start</Text>,
    'guide/next': () => <Text>Guide next</Text>,
    next: () => <Text>Root next</Text>,
  });

  await act(() => {
    router.navigate('/guide/start');
    router.navigate('./next');
  });
  expect(screen.getByText('Guide next')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Guide start')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it.skip('keeps the first queued visit when both navigations open screens in a new child stack', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    next: () => <Text>Root next</Text>,
    'catalog/_layout': () => <Stack />,
    'catalog/item': () => <Text>Item</Text>,
    'catalog/next': () => <Text>Catalog next</Text>,
  });

  await act(() => {
    router.navigate('/catalog/item');
    router.navigate('./next');
  });
  expect(screen.getByText('Catalog next')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Item')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps the current screen visible while a navigation opted into a transition suspends', async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  await renderRouter({
    _layout: function Layout() {
      const isOpeningSlow = usePathname() === '/slow';
      return (
        <Suspense fallback={<Text>Loading</Text>}>
          {isOpeningSlow && <WaitForSlow />}
          <Stack />
        </Suspense>
      );
    },
    index: () => <Text>Home</Text>,
    slow: () => <Text>Slow</Text>,
  });

  function WaitForSlow() {
    use(promise);
    return null;
  }

  await act(() => router.navigate('/slow', { inTransition: true }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Loading', { includeHiddenElements: true })).toBeNull();

  await act(() => resolve());
  expect(screen.getByText('Slow')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('shows the fallback when a navigation opts out of always using a transition', async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  await renderRouter({
    _layout: function Layout() {
      const isOpeningSlow = usePathname() === '/slow';
      return (
        <Suspense fallback={<Text>Loading</Text>}>
          {isOpeningSlow && <WaitForSlow />}
          <Stack />
        </Suspense>
      );
    },
    index: () => <Text>Home</Text>,
    slow: () => <Text>Slow</Text>,
  });

  function WaitForSlow() {
    use(promise);
    return null;
  }

  await act(() => router.setTransitionMode('always'));
  try {
    await act(() => router.navigate('/slow', { inTransition: false }));
    expect(screen.getByText('Loading')).toBeVisible();
    expect(screen.getByText('Home', { includeHiddenElements: true })).not.toBeVisible();

    await act(() => resolve());
    expect(screen.getByText('Slow')).toBeVisible();
    await act(() => router.back());
    expect(screen.getByText('Home')).toBeVisible();
  } finally {
    await act(() => router.setTransitionMode('preload-only'));
  }
});

it('keeps the current screen visible when dot-dot opts a queued Back into the transition', async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  await renderRouter({
    _layout: function Layout() {
      const isOpeningSlow = usePathname() === '/slow';
      return (
        <Suspense fallback={<Text>Loading</Text>}>
          {isOpeningSlow && <WaitForSlow />}
          <Stack />
        </Suspense>
      );
    },
    index: () => <Text>Home</Text>,
    edit: () => <Text>Edit</Text>,
    slow: () => <Text>Slow</Text>,
  });

  function WaitForSlow() {
    use(promise);
    return null;
  }

  await act(() => router.push('/edit'));
  expect(screen.getByText('Edit')).toBeVisible();
  await act(() => {
    router.navigate('..', { inTransition: true });
    router.navigate('/slow', { inTransition: true });
  });
  expect(screen.getByText('Edit')).toBeVisible();
  expect(screen.queryByText('Loading', { includeHiddenElements: true })).toBeNull();

  await act(() => resolve());
  expect(screen.getByText('Slow')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('delivers screen, initial, and params as query values in a complete nested href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'feed/_layout': () => <Stack />,
    'feed/list': function List() {
      const { screen, initial, params } = useLocalSearchParams();
      return (
        <>
          <Text>Feed list</Text>
          <Text>screen: {screen}</Text>
          <Text>initial: {initial}</Text>
          <Text>params: {params}</Text>
        </>
      );
    },
    'feed/item': () => <Text>Feed item</Text>,
  });

  await act(() =>
    router.navigate({
      pathname: '/feed/list',
      params: { screen: 'item', initial: 'false', params: 'marker' },
    })
  );
  expect(screen.getByText('Feed list')).toBeVisible();
  expect(screen.getByText('screen: item')).toBeVisible();
  expect(screen.getByText('initial: false')).toBeVisible();
  expect(screen.getByText('params: marker')).toBeVisible();
  expect(screen.queryByText('Feed item', { includeHiddenElements: true })).toBeNull();
});

it('keeps the host draft and Back destination when the DOM hook navigates to the same href', async () => {
  // Testing Library sends press events only to the most recently rendered root.
  const { result, unmount } = await renderHook(useRouter);
  const host = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'index' } },
    'catalog/index': () => <Text>Catalog index</Text>,
    'catalog/item': function Item() {
      const [draft, setDraft] = useState('Empty item draft');
      return (
        <>
          <Text>{draft}</Text>
          <Button
            accessibilityLabel="Save item draft"
            title="Save item draft"
            onPress={() => setDraft('Saved item draft')}
          />
        </>
      );
    },
  });
  const postMessage = jest.fn<void, [string]>();
  const initialProps = Object.getOwnPropertyDescriptor(globalThis, '$$EXPO_INITIAL_PROPS');
  const webView = Object.getOwnPropertyDescriptor(globalThis, 'ReactNativeWebView');

  const domGlobals = {
    $$EXPO_INITIAL_PROPS: { configurable: true, value: {} },
    ReactNativeWebView: { configurable: true, value: { postMessage } },
  };
  try {
    Object.defineProperties(globalThis, domGlobals);
    await act(() => result.current.navigate('/catalog/item', { withAnchor: true }));

    // The host and the DOM hook share globals in Jest. Disable the bridge during host delivery.
    Reflect.deleteProperty(globalThis, 'ReactNativeWebView');
    expect(postMessage).toHaveBeenCalledTimes(1);
    const message = JSON.parse(postMessage.mock.lastCall![0]);
    expect(message).toEqual({
      type: '$$router_link',
      data: { href: '/catalog/item', options: { withAnchor: true, event: 'NAVIGATE' } },
    });
    expect(host.getByText('Home')).toBeVisible();

    await act(() => _emitGlobalEvent(message));
    expect(host.getByText('Empty item draft')).toBeVisible();
    await fireEvent.press(host.getByLabelText('Save item draft'));
    expect(host.getByText('Saved item draft')).toBeVisible();

    Object.defineProperties(globalThis, domGlobals);
    await act(() => result.current.navigate('/catalog/item'));
    Reflect.deleteProperty(globalThis, 'ReactNativeWebView');
    expect(postMessage).toHaveBeenCalledTimes(2);

    await act(() => _emitGlobalEvent(JSON.parse(postMessage.mock.lastCall![0])));
    expect(host.getByText('Saved item draft')).toBeVisible();
  } finally {
    Reflect.deleteProperty(globalThis, '$$EXPO_INITIAL_PROPS');
    Reflect.deleteProperty(globalThis, 'ReactNativeWebView');
    Object.defineProperties(globalThis, {
      ...(initialProps && { $$EXPO_INITIAL_PROPS: initialProps }),
      ...(webView && { ReactNativeWebView: webView }),
    });
    await unmount();
  }

  await act(() => router.back());
  expect(host.getByText('Catalog index')).toBeVisible();
  await act(() => router.back());
  expect(host.getByText('Home')).toBeVisible();
});

it.skip('opens a fresh dynamic visit instead of promoting a prepared screen for another identity', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [originalId] = useState(id);
      return (
        <Text>
          User {id} mounted as {originalId}
        </Text>
      );
    },
  });

  await act(() => router.prefetch('/users/42'));
  expect(
    screen.getByText('User 42 mounted as 42', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.navigate('/users/7'));
  expect(screen.getByText('User 7 mounted as 7')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('expands each part of a catch-all array in an object href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'docs/[...parts]': function Docs() {
      const { parts } = useLocalSearchParams();
      return (
        <>
          <Text>{JSON.stringify(parts)}</Text>
          <Text>{usePathname()}</Text>
        </>
      );
    },
  });

  await act(() =>
    router.navigate({ pathname: '/docs/[...parts]', params: { parts: ['guide', 'first steps'] } })
  );
  expect(screen.getByText('["guide","first steps"]')).toBeVisible();
  expect(screen.getByText('/docs/guide/first steps')).toBeVisible();
});

it('honors navigation from a screen’s first effect', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const router = useRouter();
      useEffect(() => {
        router.navigate('/about');
      }, [router]);
      return <Text>Home</Text>;
    },
    about: () => <Text>About</Text>,
  });

  expect(screen.getByText('About')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the draft for the same catch-all path and opens a fresh visit for a different path', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'docs/[...parts]': function Docs() {
      const { parts, tab } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty doc draft');
      return (
        <>
          <Text>{JSON.stringify(parts)}</Text>
          <Text>Tab: {tab}</Text>
          <Text>{draft}</Text>
          <Button
            title="Save doc draft"
            accessibilityLabel="Save doc draft"
            onPress={() => setDraft('Saved doc draft')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/docs/guide/intro'));
  await fireEvent.press(screen.getByLabelText('Save doc draft'));

  await act(() => router.navigate('/docs/guide/intro?tab=examples'));
  expect(screen.getByText('["guide","intro"]')).toBeVisible();
  expect(screen.getByText('Tab: examples')).toBeVisible();
  expect(screen.getByText('Saved doc draft')).toBeVisible();

  await act(() => router.navigate('/docs/guide/setup'));
  expect(screen.getByText('["guide","setup"]')).toBeVisible();
  expect(screen.getByText('Empty doc draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('["guide","intro"]')).toBeVisible();
  expect(screen.getByText('Saved doc draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('resolves a relative href from a multi-part catch-all route', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'docs/[...parts]': function Docs() {
      const { parts } = useLocalSearchParams();
      return <Text>{JSON.stringify(parts)}</Text>;
    },
  });

  await act(() => router.push('/docs/sdk/start/intro'));
  await act(() => router.navigate('./install'));
  expect(screen.getByText('["sdk","start","install"]')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('["sdk","start","intro"]')).toBeVisible();
});

it('preserves an encoded delimiter in a catch-all base when resolving a relative href', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'docs/[...parts]': function Docs() {
        const { parts, mode, '#': hash } = useLocalSearchParams();
        return (
          <>
            <Text>{JSON.stringify(parts)}</Text>
            <Text>Mode {mode}</Text>
            <Text>Fragment {hash}</Text>
          </>
        );
      },
    },
    { initialUrl: '/docs/a%23b/topic/intro' }
  );

  expect(screen.getByText('["a#b","topic","intro"]')).toBeVisible();
  await act(() => router.navigate('./install?mode=compact#notes'));
  expect(screen.getByText('["a#b","topic","install"]')).toBeVisible();
  expect(screen.getByText('Mode compact')).toBeVisible();
  expect(screen.getByText('Fragment notes')).toBeVisible();
});

it('opens an array-group route in the current group when the href omits the group', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="(one)" />
        <Tabs.Screen name="(two)" />
      </Tabs>
    ),
    '(one,two)/_layout': () => <Stack />,
    '(one)/index': () => <Text>First tab</Text>,
    '(two)/second': () => <Text>Second tab</Text>,
    '(one,two)/shared': function Shared() {
      return <Text>{JSON.stringify(useSegments())}</Text>;
    },
  });

  await act(() => router.push('/second'));
  expect(screen.getByText('Second tab')).toBeVisible();

  await act(() => router.navigate('/shared'));
  expect(screen.getByText('["(two)","shared"]')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Second tab')).toBeVisible();
});
