import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from '@testing-library/react-native';
import { expectTypeOf } from 'expect-type';
import { _emitGlobalEvent } from 'expo/dom/global';
import { useEffect, useState } from 'react';
import { Button, Text, View } from 'react-native';

import { ExpoRoot } from '../ExpoRoot';
import {
  router,
  useLocalSearchParams,
  usePathname,
  useRouter,
  useUnstableGlobalHref,
} from '../exports';
import Stack from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { HrefPreview } from '../link/preview/HrefPreview';
import { getMockContext, renderRouter } from '../testing-library';

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('sets params from the initial screen effect', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const { tab } = useLocalSearchParams();
      useEffect(() => {
        router.setParams({ tab: 'activity' });
      }, []);
      return <Text>Tab: {tab}</Text>;
    },
  });

  expect(screen.getByText('Tab: activity')).toBeVisible();
});

it('merges a partial query patch with the current params', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, tab, sort, filter } = useLocalSearchParams();
      return (
        <>
          <Text>User {id}</Text>
          <Text>Tab {tab}</Text>
          <Text>Sort {sort}</Text>
          <Text>Filter {filter}</Text>
          <Text>{usePathname()}</Text>
        </>
      );
    },
  });
  await act(() => router.push('/users/42?tab=overview&sort=name'));
  expect(screen.getByText('Tab overview')).toBeVisible();

  await act(() => router.setParams({ tab: 'activity', filter: 'mine' }));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Tab activity')).toBeVisible();
  expect(screen.getByText('Sort name')).toBeVisible();
  expect(screen.getByText('Filter mine')).toBeVisible();
  expect(screen.getByText('/users/42')).toBeVisible();

  await act(() => router.setParams({ filter: 'all' }));
  expect(screen.getByText('Tab activity')).toBeVisible();
  expect(screen.getByText('Sort name')).toBeVisible();
  expect(screen.getByText('Filter all')).toBeVisible();
});

it('preserves the screen draft and Back history when the hook updates a query', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      const router = useRouter();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>User {id}</Text>
          <Text>Tab {tab}</Text>
          <Text>{draft}</Text>
          <Button
            accessibilityLabel="Write draft"
            title="Write draft"
            onPress={() => setDraft('Draft notes')}
          />
          <Button
            accessibilityLabel="Show activity"
            title="Show activity"
            onPress={() => router.setParams({ tab: 'activity' })}
          />
        </>
      );
    },
  });
  await act(() => router.push('/users/42?tab=overview'));
  expect(screen.getByText('Tab overview')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Write draft'));
  expect(screen.getByText('Draft notes')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Show activity'));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Tab activity')).toBeVisible();
  expect(screen.getByText('Draft notes')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('patches only the focused visit of a nested screen', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'team/_layout': () => <Stack />,
    'team/index': () => <Text>Team</Text>,
    'team/users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      return (
        <Text>
          User {id}, tab {tab}
        </Text>
      );
    },
  });
  await act(() => router.push('/team'));
  await act(() => router.push('/team/users/42?tab=overview'));
  expect(screen.getByText('User 42, tab overview')).toBeVisible();
  await act(() => router.push('/team/users/7?tab=projects'));
  expect(screen.getByText('User 7, tab projects')).toBeVisible();

  await act(() => router.setParams({ tab: 'activity' }));
  expect(screen.getByText('User 7, tab activity')).toBeVisible();
  expect(
    screen.getByText('User 42, tab overview', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('User 42, tab overview')).toBeVisible();
});

it('omits a query key from the active href when its value is cleared with undefined', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    search: function Search() {
      const { tag, sort } = useLocalSearchParams<{ tag?: string | string[]; sort: string }>();
      return (
        <>
          <Text>Tags {tag ?? 'none'}</Text>
          <Text>Sort {sort}</Text>
          <Text testID="href">{useUnstableGlobalHref()}</Text>
        </>
      );
    },
  });
  await act(() => router.push('/search?tag=old&tag=older&sort=name'));
  expect(screen.getByTestId('href')).toHaveTextContent('/search?tag=old&tag=older&sort=name');

  await act(() => router.setParams({ tag: undefined }));
  expect(screen.getByText('Tags none')).toBeVisible();
  expect(screen.getByText('Sort name')).toBeVisible();
  expect(screen.getByTestId('href')).toHaveTextContent('/search?sort=name');

  await act(() => router.setParams({ tag: 'new' }));
  expect(screen.getByText('Tags new')).toBeVisible();
  const { searchParams } = new URL(
    screen.getByTestId('href').props.children,
    'https://example.com'
  );
  expect(searchParams.getAll('tag')).toEqual(['new']);
  expect(searchParams.getAll('sort')).toEqual(['name']);
});

it('replaces a repeated query value with the new values in order', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    search: function Search() {
      const { tag } = useLocalSearchParams<{ tag: string[] }>();
      return (
        <>
          <Text>First tag {tag[0]}</Text>
          <Text>Second tag {tag[1]}</Text>
          <Text>{useUnstableGlobalHref()}</Text>
        </>
      );
    },
  });
  await act(() => router.push('/search?tag=old&tag=older'));
  expect(screen.getByText('First tag old')).toBeVisible();
  expect(screen.getByText('Second tag older')).toBeVisible();

  await act(() => router.setParams({ tag: ['blue', 2] }));
  expect(screen.getByText('First tag blue')).toBeVisible();
  expect(screen.getByText('Second tag 2')).toBeVisible();
  expect(screen.getByText('/search?tag=blue&tag=2')).toBeVisible();
});

it('keeps zero as a query value', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    search: function Search() {
      const { limit } = useLocalSearchParams();
      return (
        <>
          <Text>Limit {limit ?? 'none'}</Text>
          <Text>{useUnstableGlobalHref()}</Text>
        </>
      );
    },
  });
  await act(() => router.push('/search?limit=50'));

  await act(() => router.setParams({ limit: 0 }));
  expect(screen.getByText('Limit 0')).toBeVisible();
  expect(screen.getByText('/search?limit=0')).toBeVisible();
});

it('rewrites a dynamic pathname in place and preserves its query', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      return (
        <>
          <Text>
            User {id}, tab {tab}
          </Text>
          <Text>{usePathname()}</Text>
          <Text>{useUnstableGlobalHref()}</Text>
        </>
      );
    },
  });
  await act(() => router.push('/users/42?tab=overview'));
  expect(screen.getByText('User 42, tab overview')).toBeVisible();

  await act(() => router.setParams({ id: '7' }));
  expect(screen.getByText('User 7, tab overview')).toBeVisible();
  expect(screen.getByText('/users/7')).toBeVisible();
  expect(screen.getByText('/users/7?tab=overview')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps the screen draft when a dynamic path param changes', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>User {id}</Text>
          <Text testID="draft">{draft}</Text>
          <Button
            accessibilityLabel="Write draft"
            title="Write draft"
            onPress={() => setDraft('Draft notes')}
          />
        </>
      );
    },
  });
  await act(() => router.push('/users/42'));
  await fireEvent.press(screen.getByLabelText('Write draft'));
  expect(screen.getByText('Draft notes')).toBeVisible();

  await act(() => router.setParams({ id: '7' }));
  expect(screen.getByText('User 7')).toBeVisible();
  expect(screen.getByTestId('draft')).toHaveTextContent('Draft notes');

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps numeric zero in a dynamic pathname', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return (
        <>
          <Text>User {id}</Text>
          <Text testID="pathname">{usePathname()}</Text>
        </>
      );
    },
  });
  await act(() => router.push('/users/42'));

  await act(() => router.setParams({ id: 0 }));
  expect(screen.getByText('User 0')).toBeVisible();
  expect(screen.getByTestId('pathname')).toHaveTextContent('/users/0');
});

it('keeps NaN in a dynamic pathname', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      return <Text testID="pathname">{usePathname()}</Text>;
    },
  });
  await act(() => router.push('/users/42'));

  await act(() => router.setParams({ id: NaN }));
  expect(screen.getByTestId('pathname')).toHaveTextContent('/users/NaN');
});

it('rewrites catch-all path segments from an array', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'docs/[...parts]': function Docs() {
      const { parts, view } = useLocalSearchParams<{ parts: string[]; view: string }>();
      return (
        <>
          <Text>{parts.join(' / ')}</Text>
          <Text>View {view}</Text>
          <Text>{usePathname()}</Text>
          <Text>{useUnstableGlobalHref()}</Text>
        </>
      );
    },
  });
  await act(() => router.push('/docs/old/start?view=compact'));

  await act(() => router.setParams({ parts: ['guide', 'intro'] }));
  expect(screen.getByText('guide / intro')).toBeVisible();
  expect(screen.getByText('View compact')).toBeVisible();
  expect(screen.getByText('/docs/guide/intro')).toBeVisible();
  expect(screen.getByText('/docs/guide/intro?view=compact')).toBeVisible();
});

it('edits the current full-history tab visit without changing earlier visits', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="fullHistory">
        <Tabs.Screen name="index" />
        <Tabs.Screen name="feed" />
        <Tabs.Screen name="settings" />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    feed: function Feed() {
      const { filter } = useLocalSearchParams();
      return <Text>Feed filter {filter}</Text>;
    },
    settings: () => <Text>Settings screen</Text>,
  });
  await act(() => router.navigate('/feed?filter=first'));
  expect(screen.getByText('Feed filter first')).toBeVisible();
  await act(() => router.navigate('/settings'));
  await act(() => router.navigate('/feed?filter=second'));
  expect(screen.getByText('Feed filter second')).toBeVisible();

  await act(() => router.setParams({ filter: 'recent' }));
  expect(screen.getByText('Feed filter recent')).toBeVisible();
  await act(() => router.navigate('/settings'));

  await act(() => router.back());
  expect(screen.getByText('Feed filter recent')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Settings screen')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Feed filter first')).toBeVisible();
});

it('keeps the singleton setter bound to the new root through an overlapping rerender and unmount', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const context = getMockContext({
    _layout: () => <Stack />,
    index: function OldRootIndex() {
      const { q } = useLocalSearchParams();
      return <Text>Old root query {q}</Text>;
    },
  });
  const oldRoot = await render(<ExpoRoot context={context} location="/?q=old" />);
  const newRoot = await renderRouter(
    {
      _layout: () => <Stack />,
      index: function NewRootIndex() {
        const { q } = useLocalSearchParams();
        return <Text>New root query {q}</Text>;
      },
    },
    { initialUrl: '/?q=new' }
  );
  expect(oldRoot.getByText('Old root query old')).toBeVisible();
  expect(newRoot.getByText('New root query new')).toBeVisible();

  await oldRoot.rerender(<ExpoRoot context={context} location="/?q=old" />);
  await act(() => router.setParams({ q: 'active' }));
  expect(newRoot.getByText('New root query active')).toBeVisible();
  expect(oldRoot.getByText('Old root query old')).toBeVisible();

  await oldRoot.unmount();
  await act(() => router.setParams({ q: 'after' }));
  expect(newRoot.getByText('New root query after')).toBeVisible();
});

it('rejects calling the singleton setter before the first root is ready', async () => {
  expect(() => router.setParams({ q: 'early' })).toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: function Home() {
        const { q } = useLocalSearchParams();
        return <Text>Home query {q}</Text>;
      },
    },
    { initialUrl: '/?q=ready' }
  );
  expect(screen.getByText('Home query ready')).toBeVisible();

  await act(() => router.setParams({ q: 'active' }));
  expect(screen.getByText('Home query active')).toBeVisible();
});

it('explains why the hook setter needs a mounted navigation container', async () => {
  const { result } = await renderHook(() => useRouter());

  expect(() => result.current.setParams({ q: 'early' })).toThrow(
    new Error(
      'Attempted to navigate before mounting the Root Layout component. Ensure the Root Layout component is rendering a Slot, or other navigator on the first render.'
    )
  );
});

it('warns and ignores a setter call in a preview, then allows it on the open screen', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: function Home() {
        const { mode } = useLocalSearchParams();
        return (
          <>
            <Text>Home mode {mode}</Text>
            <View testID="preview">
              <HrefPreview href="/detail?mode=preview" />
            </View>
            <Button
              accessibilityLabel="Open detail"
              title="Open detail"
              onPress={() => router.push('/detail?mode=preview')}
            />
          </>
        );
      },
      detail: function Detail() {
        const { mode } = useLocalSearchParams();
        const router = useRouter();
        return (
          <>
            <Text>Detail mode {mode}</Text>
            <Button
              accessibilityLabel="Update mode"
              title="Update mode"
              onPress={() => router.setParams({ mode: 'changed' })}
            />
          </>
        );
      },
    },
    { initialUrl: '/?mode=host' }
  );
  const preview = within(screen.getByTestId('preview'));
  expect(preview.getByText('Detail mode preview')).toBeVisible();

  await fireEvent.press(preview.getByLabelText('Update mode'));
  expect(screen.getByText('Home mode host')).toBeVisible();
  expect(preview.getByText('Detail mode preview')).toBeVisible();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    "router.setParams should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'."
  );

  await fireEvent.press(screen.getByLabelText('Open detail'));
  expect(screen.getByText('Detail mode preview')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Update mode'));
  expect(screen.getByText('Detail mode changed')).toBeVisible();
  expect(warn).toHaveBeenCalledTimes(1);
});

it('applies a setter queued after Back to the newly focused screen', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    list: function List() {
      const { saved, draft } = useLocalSearchParams();
      return (
        <>
          <Text>List saved {saved}</Text>
          <Text>List draft {draft ?? 'none'}</Text>
        </>
      );
    },
    edit: function Edit() {
      const router = useRouter();
      return (
        <Button
          accessibilityLabel="Save and go back"
          title="Save and go back"
          onPress={() => {
            router.back();
            router.setParams({ saved: 'yes' });
          }}
        />
      );
    },
  });
  await act(() => router.push('/list?saved=no'));
  expect(screen.getByText('List saved no')).toBeVisible();
  await act(() => router.push('/edit?draft=1'));

  await fireEvent.press(screen.getByLabelText('Save and go back'));
  expect(screen.getByText('List saved yes')).toBeVisible();
  expect(screen.getByText('List draft none')).toBeVisible();
  expect(screen.queryByLabelText('Save and go back', { includeHiddenElements: true })).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('applies a setter queued before a push to the screen that is leaving focus', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const { text } = useLocalSearchParams();
      return (
        <>
          <Text>Edit text {text}</Text>
          <Button
            accessibilityLabel="Save and open review"
            title="Save and open review"
            onPress={() => {
              router.setParams({ text: 'edited' });
              router.push('/review?text=original');
            }}
          />
        </>
      );
    },
    review: function Review() {
      const { text } = useLocalSearchParams();
      return <Text>Review text {text}</Text>;
    },
  });
  await act(() => router.push('/edit?text=original'));
  expect(screen.getByText('Edit text original')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Save and open review'));
  expect(screen.getByText('Review text original')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Edit text edited')).toBeVisible();
});

it('merges two setter calls from the same press handler', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    search: function Search() {
      const { q, page } = useLocalSearchParams();
      return (
        <>
          <Text>Query {q}</Text>
          <Text>Page {page}</Text>
          <Text>{useUnstableGlobalHref()}</Text>
          <Button
            accessibilityLabel="Update search"
            title="Update search"
            onPress={() => {
              router.setParams({ q: 'ab' });
              router.setParams({ page: 2 });
            }}
          />
        </>
      );
    },
  });
  await act(() => router.push('/search?q=a'));

  await fireEvent.press(screen.getByLabelText('Update search'));
  expect(screen.getByText('Query ab')).toBeVisible();
  expect(screen.getByText('Page 2')).toBeVisible();
  expect(screen.getByText('/search?q=ab&page=2')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('updates the focused leaf when its enclosing layout calls the hook setter', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const { q } = useLocalSearchParams();
      return <Text>Home query {q ?? 'none'}</Text>;
    },
    'team/_layout': function TeamLayout() {
      const router = useRouter();
      return (
        <>
          <Button
            accessibilityLabel="Set team query"
            title="Set team query"
            onPress={() => router.setParams({ q: 'team' })}
          />
          <Stack />
        </>
      );
    },
    'team/members': function Members() {
      const { q } = useLocalSearchParams();
      return <Text>Members query {q}</Text>;
    },
  });
  await act(() => router.push('/team/members?q=old'));
  expect(screen.getByText('Members query old')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Set team query'));
  expect(screen.getByText('Members query team')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home query none')).toBeVisible();
});

it('sets and clears the native href fragment while preserving the query', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    search: function Search() {
      const { '#': fragment } = useLocalSearchParams();
      return (
        <>
          <Text>Fragment {fragment || 'empty'}</Text>
          <Text>{useUnstableGlobalHref()}</Text>
        </>
      );
    },
  });
  await act(() => router.push('/search?q=router#before'));
  expect(screen.getByText('Fragment before')).toBeVisible();

  await act(() => router.setParams({ '#': 'after' }));
  expect(screen.getByText('Fragment after')).toBeVisible();
  expect(screen.getByText('/search?q=router#after')).toBeVisible();

  await act(() => router.setParams({ '#': '' }));
  expect(screen.getByText('Fragment empty')).toBeVisible();
  expect(screen.getByText('/search?q=router')).toBeVisible();
});

it('updates a dynamic segment declared by an ancestor layout', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    '[org]/_layout': function OrganizationLayout() {
      const { org } = useLocalSearchParams();
      return (
        <>
          <Text>Organization {org}</Text>
          <Stack />
        </>
      );
    },
    '[org]/users': function Users() {
      const { org, tab } = useLocalSearchParams();
      return (
        <>
          <Text>
            Users for {org}, tab {tab}
          </Text>
          <Text>{usePathname()}</Text>
        </>
      );
    },
  });
  await act(() => router.push('/acme/users?tab=x'));
  expect(screen.getByText('Organization acme')).toBeVisible();
  expect(screen.getByText('Users for acme, tab x')).toBeVisible();

  await act(() => router.setParams({ org: 'globex' }));
  expect(screen.getByText('Organization globex')).toBeVisible();
  expect(screen.getByText('Users for globex, tab x')).toBeVisible();
  expect(screen.getByText('/globex/users')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('encodes reserved characters in an edited query value', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    search: function Search() {
      const { query } = useLocalSearchParams();
      return (
        <>
          <Text>Query {query}</Text>
          <Text>{useUnstableGlobalHref()}</Text>
        </>
      );
    },
  });
  await act(() => router.push('/search'));

  await act(() => router.setParams({ query: 'tom & jerry #1' }));
  expect(screen.getByText('Query tom & jerry #1')).toBeVisible();
  expect(screen.getByText('/search?query=tom+%26+jerry+%231')).toBeVisible();

  await act(() => router.setParams({ query: 'next' }));
  expect(screen.getByText('/search?query=next')).toBeVisible();
});

it('updates the visible screen while another screen is preloaded', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const { q } = useLocalSearchParams();
      return <Text>Edit query {q}</Text>;
    },
    help: function Help() {
      const { q } = useLocalSearchParams();
      return <Text>Help query {q}</Text>;
    },
  });
  await act(() => router.push('/edit?q=old'));
  await act(() => router.prefetch('/help?q=manual'));
  expect(screen.getByText('Edit query old')).toBeVisible();
  expect(screen.getByText('Help query manual', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.setParams({ q: 'saved' }));
  expect(screen.getByText('Edit query saved')).toBeVisible();
  expect(screen.getByText('Help query manual', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.push('/help?q=manual'));
  expect(screen.getByText('Help query manual')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Edit query saved')).toBeVisible();
});

it('preserves the draft when the patch repeats the current dynamic path param', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>
            User {id}, tab {tab}
          </Text>
          <Text>{draft}</Text>
          <Button
            accessibilityLabel="Write draft"
            title="Write draft"
            onPress={() => setDraft('Draft notes')}
          />
        </>
      );
    },
  });
  await act(() => router.push('/users/42?tab=overview'));
  await fireEvent.press(screen.getByLabelText('Write draft'));
  expect(screen.getByText('Draft notes')).toBeVisible();

  await act(() => router.setParams({ id: '42', tab: 'activity' }));
  expect(screen.getByText('User 42, tab activity')).toBeVisible();
  expect(screen.getByText('Draft notes')).toBeVisible();

  await act(() => router.setParams({ id: '7', tab: 'projects' }));
  expect(screen.getByText('User 7, tab projects')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps an empty string query value in the href', async () => {
  await renderRouter(
    {
      index: function Home() {
        return <Text>{useUnstableGlobalHref()}</Text>;
      },
    },
    { initialUrl: '/?q=old' }
  );
  expect(screen.getByText('/?q=old')).toBeVisible();

  await act(() => router.setParams({ q: '' }));
  expect(screen.getByText('/?q=')).toBeVisible();

  await act(() => router.setParams({ q: 'new' }));
  expect(screen.getByText('/?q=new')).toBeVisible();
});

it('forwards a hook setter call from a DOM component to the active host screen', async () => {
  function DomSearch() {
    const router = useRouter();
    return (
      <Button
        accessibilityLabel="Update host query"
        title="Update host query"
        onPress={() => router.setParams({ q: 'after' })}
      />
    );
  }

  const postMessage = jest.fn<void, [string]>();
  Object.defineProperties(globalThis, {
    $$EXPO_INITIAL_PROPS: { configurable: true, value: {} },
    ReactNativeWebView: { configurable: true, value: { postMessage } },
  });
  try {
    const dom = await render(<DomSearch />);
    await fireEvent.press(dom.getByLabelText('Update host query'));
    await dom.unmount();
  } finally {
    Reflect.deleteProperty(globalThis, '$$EXPO_INITIAL_PROPS');
    Reflect.deleteProperty(globalThis, 'ReactNativeWebView');
  }

  expect(postMessage).toHaveBeenCalledTimes(1);
  const message = JSON.parse(postMessage.mock.lastCall![0]);
  expect(message).toEqual({ type: '$$router_setParams', data: { params: { q: 'after' } } });

  const host = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    search: function Search() {
      const { q } = useLocalSearchParams();
      return <Text>Host query {q}</Text>;
    },
  });
  await act(() => router.push('/search?q=before'));
  expect(host.getByText('Host query before')).toBeVisible();

  await act(() => _emitGlobalEvent(message));
  expect(host.getByText('Host query after')).toBeVisible();

  await act(() => router.back());
  expect(host.getByText('Home')).toBeVisible();
});

it('keeps the singleton and hook patch signatures aligned', () => {
  expectTypeOf<ReturnType<typeof useRouter>['setParams']>().toEqualTypeOf<
    typeof router.setParams
  >();
  expectTypeOf(router.setParams).parameters.toEqualTypeOf<
    [params: Partial<Record<string, string | number | (string | number)[] | null | undefined>>]
  >();
  expectTypeOf(router.setParams).returns.toEqualTypeOf<void>();
});
