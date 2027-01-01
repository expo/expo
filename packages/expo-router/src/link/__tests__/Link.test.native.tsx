import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import React, { createRef, useEffect, useState } from 'react';
import { Button, Pressable, Text, type TextProps } from 'react-native';

import { RoutingQueueProvider } from '../../global-state/routingQueueContext';
import { Link, Stack, router, useIsFocused, useLocalSearchParams, useRouter } from '../../index';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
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

it('opens a string href with path and query params', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Users</Text>
        <Link href="/users/42?tab=activity">Open activity</Link>
      </>
    ),
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      return (
        <>
          <Text>User {id}</Text>
          <Text>Tab: {tab}</Text>
        </>
      );
    },
  });

  expect(screen.getByText('Users')).toBeVisible();
  await fireEvent.press(screen.getByRole('link', { name: 'Open activity' }));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Tab: activity')).toBeVisible();
  expect(screen.getByText('Users', { includeHiddenElements: true })).not.toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Users')).toBeVisible();
});

it('opens an object href with encoded path and query values', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href={{ pathname: '/users/[id]', params: { id: 'A&B', tab: 'notes & drafts' } }}>
        Open notes
      </Link>
    ),
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      return (
        <>
          <Text>User {id}</Text>
          <Text>{tab}</Text>
        </>
      );
    },
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Open notes' }));
  expect(screen.getByText('User A&B')).toBeVisible();
  expect(screen.getByText('notes & drafts')).toBeVisible();
});

it('opens the user index with an undefined dynamic path param', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link href={{ pathname: '/user/[id]', params: { id: undefined } }}>Open user</Link>
    ),
    'user/index': () => <Text>User index</Text>,
    'user/[id]': () => <Text>User details</Text>,
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Open user' }));
  expect(screen.getByText('User index')).toBeVisible();
});

it('opens the user index with a null dynamic path param', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Link href={{ pathname: '/user/[id]', params: { id: null } }}>Open user</Link>,
    'user/index': () => <Text>User index</Text>,
    'user/[id]': () => <Text>User details</Text>,
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Open user' }));
  expect(screen.getByText('User index')).toBeVisible();
});

it('opens the current href after the link rerenders', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Users() {
      const [href, setHref] = useState('/users/42?tab=overview');
      return (
        <>
          <Button
            title="Change user"
            accessibilityLabel="Change user"
            onPress={() => setHref('/users/7?tab=activity')}
          />
          <Link href={href}>Open user</Link>
        </>
      );
    },
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      return (
        <Text>
          User {id}, {tab}
        </Text>
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Change user' }));
  await fireEvent.press(screen.getByRole('link', { name: 'Open user' }));
  expect(screen.getByText('User 7, activity')).toBeVisible();
});

it('opens the app not-found screen for an unmatched href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Link href="/missing">Open missing page</Link>,
    '+not-found': () => <Text>Page not found</Text>,
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Open missing page' }));
  expect(screen.getByText('Page not found')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByRole('link', { name: 'Open missing page' })).toBeVisible();
});

it('resolves a relative href from a hoisted index as a document by default', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'parent/index': () => <Link href="./child">Open child from Parent</Link>,
      'parent/child': () => <Text>Nested child</Text>,
      child: () => <Text>Root child</Text>,
    },
    { initialUrl: '/parent' }
  );

  await fireEvent.press(screen.getByRole('link', { name: 'Open child from Parent' }));
  expect(screen.getByText('Root child')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByRole('link', { name: 'Open child from Parent' })).toBeVisible();
});

it('resolves a relative href from a hoisted index as a directory with relativeToDirectory', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'parent/index': () => (
        <Link href="./child" relativeToDirectory>
          Open child from Parent
        </Link>
      ),
      'parent/child': () => <Text>Nested child</Text>,
      child: () => <Text>Root child</Text>,
    },
    { initialUrl: '/parent' }
  );

  await fireEvent.press(screen.getByRole('link', { name: 'Open child from Parent' }));
  expect(screen.getByText('Nested child')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByRole('link', { name: 'Open child from Parent' })).toBeVisible();
});

it('resolves a relative object href from a dynamic route and keeps its query', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'users/[id]/activity': function Activity() {
        const { id } = useLocalSearchParams();
        return (
          <>
            <Text>Activity for user {id}</Text>
            <Link href={{ pathname: './settings', params: { section: 'privacy' } }}>
              Open privacy settings
            </Link>
          </>
        );
      },
      'users/[id]/settings': function Settings() {
        const { id, section } = useLocalSearchParams();
        return (
          <Text>
            Settings for user {id}: {section}
          </Text>
        );
      },
    },
    { initialUrl: '/users/42/activity' }
  );

  await fireEvent.press(screen.getByRole('link', { name: 'Open privacy settings' }));
  expect(screen.getByText('Settings for user 42: privacy')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Activity for user 42')).toBeVisible();
});

it('resolves a relative href in a layout from the focused route', async () => {
  await renderRouter(
    {
      _layout: () => (
        <>
          <Link href="./settings">Open user settings</Link>
          <Stack />
        </>
      ),
      'users/[id]/activity': function Activity() {
        const { id } = useLocalSearchParams();
        return <Text>Activity for user {id}</Text>;
      },
      'users/[id]/settings': function Settings() {
        const { id } = useLocalSearchParams();
        return <Text>Settings for user {id}</Text>;
      },
    },
    { initialUrl: '/users/42/activity' }
  );

  await fireEvent.press(screen.getByRole('link', { name: 'Open user settings' }));
  expect(screen.getByText('Settings for user 42')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Open user settings' })).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Activity for user 42')).toBeVisible();
});

it('goes back to the previous visit when pressing a parent href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    sibling: () => <Text>Sibling</Text>,
    'folder/index': () => <Text>Folder index</Text>,
    'folder/current': () => <Link href="..">Return to previous screen</Link>,
  });

  await act(() => router.push('/sibling'));
  await act(() => router.push('/folder/current'));
  await fireEvent.press(screen.getByRole('link', { name: 'Return to previous screen' }));
  expect(screen.getByText('Sibling')).toBeVisible();
  expect(screen.queryByText('Folder index', { includeHiddenElements: true })).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('asChild passes the href and link role to a child with its own press handler', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [presses, setPresses] = useState(0);
      return (
        <>
          <Text>Presses: {presses}</Text>
          <Link asChild href="/detail">
            <OpenDetail onPress={() => setPresses((count) => count + 1)} />
          </Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  function OpenDetail({
    href,
    ...props
  }: React.ComponentProps<typeof Pressable> & { href?: string }) {
    return (
      <Pressable {...props} testID="open-detail" accessibilityLabel="Open detail">
        <Text>Destination {href}</Text>
      </Pressable>
    );
  }

  const link = screen.getByRole('link', { name: 'Open detail' });
  expect(link).toHaveProp('testID', 'open-detail');
  expect(screen.getByText('Destination /detail')).toBeVisible();
  await fireEvent.press(link);
  expect(screen.getByText('Detail')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Presses: 1')).toBeVisible();
});

it('rejects multiple children when using asChild', async () => {
  await expect(
    render(
      <Link asChild href="/foo">
        <Text>Foo</Text>
        <Text>Bar</Text>
      </Link>,
      { wrapper: RoutingQueueProvider }
    )
  ).rejects.toThrow(
    new Error(
      'Link: When using `asChild`, you must pass a single child element that will emit the `onPress` event.'
    )
  );
});

it('flattens the Link style array and gives the child style precedence', async () => {
  await render(
    <Link asChild href="/foo" style={[{ color: 'red', opacity: 0.5 }, { backgroundColor: 'blue' }]}>
      <Text style={{ color: 'green', padding: 10 }}>Foo</Text>
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  expect(screen.getByRole('link', { name: 'Foo' })).toHaveStyle({
    color: 'green',
    opacity: 0.5,
    backgroundColor: 'blue',
    padding: 10,
  });
});

it('reports an array style on a slotted child', async () => {
  await expect(
    render(
      <Link asChild href="/foo">
        <Pressable style={[{ padding: 10 }, { margin: 5 }]}>
          <Text>Foo</Text>
        </Pressable>
      </Link>,
      { wrapper: RoutingQueueProvider }
    )
  ).rejects.toThrow(
    new Error(
      '[expo-router]: You are passing an array of styles to a child of <Slot>. Consider flattening the styles with StyleSheet.flatten before passing them to the child component.'
    )
  );
});

it('applies a style function on a slotted child when the Link has no style', async () => {
  await render(
    <Link asChild href="/foo">
      <Pressable style={({ pressed }) => ({ backgroundColor: pressed ? 'red' : 'blue' })}>
        <Text>Foo</Text>
      </Pressable>
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  expect(screen.getByRole('link', { name: 'Foo' })).toHaveStyle({ backgroundColor: 'blue' });
});

it('reports a style function on a slotted child when the Link has a style', async () => {
  await expect(
    render(
      <Link asChild href="/foo" style={{ color: 'red' }}>
        <Pressable style={({ pressed }) => ({ backgroundColor: pressed ? 'red' : 'blue' })}>
          <Text>Foo</Text>
        </Pressable>
      </Link>,
      { wrapper: RoutingQueueProvider }
    )
  ).rejects.toThrow(
    new Error(
      '[expo-router]: You are passing a style function to a child of <Slot> while <Slot> also has a style. Consider combining both in the child function.'
    )
  );
});

it('runs the Link onPress handler and then navigates', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [presses, setPresses] = useState(0);
      return (
        <>
          <Text>Presses: {presses}</Text>
          <Link href="/detail" onPress={() => setPresses((count) => count + 1)}>
            Open detail
          </Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Open detail' }));
  expect(screen.getByText('Detail')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Presses: 1')).toBeVisible();
});

it('stays on the current screen when the Link onPress cancels activation', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [status, setStatus] = useState('Home');
      return (
        <>
          <Text>{status}</Text>
          <Link
            href="/detail"
            onPress={(event) => {
              event.preventDefault();
              setStatus('Canceled');
            }}>
            Cancel detail
          </Link>
          <Link href="/detail">Open detail</Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Cancel detail' }), {
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
  });
  expect(screen.getByText('Canceled')).toBeVisible();
  expect(screen.queryByText('Detail', { includeHiddenElements: true })).toBeNull();
  await fireEvent.press(screen.getByRole('link', { name: 'Open detail' }));
  expect(screen.getByText('Detail')).toBeVisible();
});

it('push opens a fresh instance of the current URL and Back restores the draft', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const { back } = useRouter();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>User {id}</Text>
          <Text>{draft}</Text>
          <Button
            title="Save draft"
            accessibilityLabel="Save draft"
            onPress={() => setDraft('Draft saved')}
          />
          <Link push href="/users/42">
            Open another copy
          </Link>
          <Button title="Go back" accessibilityLabel="Go back" onPress={() => back()} />
        </>
      );
    },
  });

  await act(() => router.push('/users/42'));
  await fireEvent.press(screen.getByRole('button', { name: 'Save draft' }));
  expect(screen.getByText('Draft saved')).toBeVisible();

  await fireEvent.press(screen.getByRole('link', { name: 'Open another copy' }));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Empty draft')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
  expect(screen.getByText('Draft saved')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
  expect(screen.getByText('Home')).toBeVisible();
});

it('replace removes the current visit from Back history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return (
        <>
          <Text>User {id}</Text>
          <Link replace href="/users/7">
            Switch to user 7
          </Link>
        </>
      );
    },
  });

  await act(() => router.push('/users/42'));
  expect(screen.getByText('User 42')).toBeVisible();
  await fireEvent.press(screen.getByRole('link', { name: 'Switch to user 7' }));
  expect(screen.getByText('User 7')).toBeVisible();
  expect(screen.queryByText('User 42', { includeHiddenElements: true })).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('dismissTo replaces the current visit when the destination is absent from history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    settings: () => (
      <Link dismissTo href="/users/42">
        Close settings to user 42
      </Link>
    ),
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text>User {id}</Text>;
    },
  });

  await act(() => router.push('/settings'));
  await fireEvent.press(screen.getByRole('link', { name: 'Close settings to user 42' }));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(
    screen.queryByRole('link', {
      name: 'Close settings to user 42',
      includeHiddenElements: true,
    })
  ).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('withAnchor puts the configured anchor behind the linked screen', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link withAnchor href="/fruit/banana">
        Open banana
      </Link>
    ),
    'fruit/_layout': {
      unstable_settings: { anchor: 'apple' },
      default: () => <Stack />,
    },
    'fruit/apple': () => <Text>Apple</Text>,
    'fruit/banana': () => <Text>Banana</Text>,
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Open banana' }));
  expect(screen.getByText('Banana')).toBeVisible();
  expect(screen.queryByText('Apple')).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Apple')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByRole('link', { name: 'Open banana' })).toBeVisible();
});

it('opens directly into a new stack when withAnchor is omitted', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Link href="/fruit/banana">Open banana</Link>,
    'fruit/_layout': {
      unstable_settings: { anchor: 'apple' },
      default: () => <Stack />,
    },
    'fruit/apple': () => <Text>Apple</Text>,
    'fruit/banana': () => <Text>Banana</Text>,
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Open banana' }));
  expect(screen.getByText('Banana')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByRole('link', { name: 'Open banana' })).toBeVisible();
});

it('withAnchor uses the anchor configured for the selected shared group', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link withAnchor href="/(foo)/fruit/banana">
        Open banana
      </Link>
    ),
    '(foo,bar)/fruit/_layout': {
      unstable_settings: { anchor: 'apple', foo: { anchor: 'orange' } },
      default: () => <Stack />,
    },
    '(foo,bar)/fruit/apple': () => <Text>Apple</Text>,
    '(foo,bar)/fruit/orange': () => <Text>Orange</Text>,
    '(foo,bar)/fruit/banana': () => <Text>Banana</Text>,
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Open banana' }));
  expect(screen.getByText('Banana')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Orange')).toBeVisible();
  expect(screen.queryByText('Apple', { includeHiddenElements: true })).toBeNull();
  await act(() => router.back());
  expect(screen.getByRole('link', { name: 'Open banana' })).toBeVisible();
});

it('withAnchor puts each new stack anchor in Back history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link withAnchor href="/funnel/step/target">
        Open target
      </Link>
    ),
    'funnel/_layout': {
      unstable_settings: { anchor: 'start' },
      default: () => <Stack />,
    },
    'funnel/start': () => <Text>Funnel start</Text>,
    'funnel/step/_layout': {
      unstable_settings: { anchor: 'index' },
      default: () => <Stack />,
    },
    'funnel/step/index': () => <Text>Step start</Text>,
    'funnel/step/target': () => <Text>Target</Text>,
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Open target' }));
  expect(screen.getByText('Target')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Step start')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Funnel start')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByRole('link', { name: 'Open target' })).toBeVisible();
});

it('withAnchor opens the anchor itself as a single visit', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link withAnchor href="/fruit/apple">
        Open apple
      </Link>
    ),
    'fruit/_layout': {
      unstable_settings: { anchor: 'apple' },
      default: () => <Stack />,
    },
    'fruit/apple': () => <Text>Apple</Text>,
    'fruit/banana': () => <Text>Banana</Text>,
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Open apple' }));
  expect(screen.getByText('Apple')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByRole('link', { name: 'Open apple' })).toBeVisible();
});

it('dangerouslySingular removes older visits with the same dynamic path', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    '[slug]': function Fruit() {
      const { slug } = useLocalSearchParams();
      const [marker, setMarker] = useState('Unsaved');
      return (
        <>
          <Text>Fruit: {slug}</Text>
          <Text>{marker}</Text>
          <Button
            title="Save fruit"
            accessibilityLabel="Save fruit"
            onPress={() => setMarker('Saved Apple')}
          />
          <Link dangerouslySingular href="/apple">
            Open unique apple
          </Link>
        </>
      );
    },
  });

  await act(() => router.push('/apple'));
  await act(() => router.push('/apple'));
  await fireEvent.press(screen.getByRole('button', { name: 'Save fruit' }));
  await act(() => router.push('/banana'));
  expect(screen.getByText('Fruit: banana')).toBeVisible();

  await fireEvent.press(screen.getByRole('link', { name: 'Open unique apple' }));
  expect(screen.getByText('Fruit: apple')).toBeVisible();
  expect(screen.getByText('Saved Apple')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Fruit: banana')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('dangerouslySingular can identify visits using a query param', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    '[slug]': function Fruit() {
      const { slug, id } = useLocalSearchParams();
      const [marker, setMarker] = useState('Unsaved');
      return (
        <>
          <Text>Fruit: {slug}</Text>
          <Text>ID: {id ?? 'None'}</Text>
          <Text>{marker}</Text>
          <Button
            title="Save fruit"
            accessibilityLabel="Save fruit"
            onPress={() => setMarker('Saved Apple')}
          />
        </>
      );
    },
    divider: () => (
      <Link href="/apple?id=1" dangerouslySingular={(_, params) => params.id?.toString()}>
        Open unique apple 1
      </Link>
    ),
  });

  await act(() => router.push('/apple'));
  await fireEvent.press(screen.getByRole('button', { name: 'Save fruit' }));
  await act(() => router.push('/apple?id=1'));
  await act(() => router.push('/apple?id=1'));
  await act(() => router.push('/apple?id=2'));
  await act(() => router.push('/divider'));

  await fireEvent.press(screen.getByRole('link', { name: 'Open unique apple 1' }));
  expect(screen.getByText('Fruit: apple')).toBeVisible();
  expect(screen.getByText('ID: 1')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByRole('link', { name: 'Open unique apple 1' })).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('ID: 2')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Fruit: apple')).toBeVisible();
  expect(screen.getByText('ID: None')).toBeVisible();
  expect(screen.getByText('Saved Apple')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('push with dangerouslySingular removes older copies while keeping the current visit', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    '[slug]': function Fruit() {
      const { slug } = useLocalSearchParams();
      const [marker, setMarker] = useState('Unsaved');
      return (
        <>
          <Text>Fruit: {slug}</Text>
          <Text>{marker}</Text>
          <Button
            title="Save fruit"
            accessibilityLabel="Save fruit"
            onPress={() => setMarker('Saved Apple')}
          />
          <Link push dangerouslySingular href="/apple">
            Push unique apple
          </Link>
        </>
      );
    },
  });

  await act(() => router.push('/apple'));
  await act(() => router.push('/apple'));
  await fireEvent.press(screen.getByRole('button', { name: 'Save fruit' }));

  await fireEvent.press(screen.getByRole('link', { name: 'Push unique apple' }));
  expect(screen.getByText('Fruit: apple')).toBeVisible();
  expect(screen.getByText('Saved Apple')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('a singular callback without an ID leaves the previous visit in history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    '[slug]': function Fruit() {
      const { slug } = useLocalSearchParams();
      const [marker, setMarker] = useState('Unsaved');
      return (
        <>
          <Text>Fruit: {slug}</Text>
          <Text>{marker}</Text>
          <Button
            title="Save fruit"
            accessibilityLabel="Save fruit"
            onPress={() => setMarker('Saved Apple')}
          />
        </>
      );
    },
    divider: () => (
      <Link href="/apple" dangerouslySingular={() => undefined}>
        Open apple
      </Link>
    ),
  });

  await act(() => router.push('/apple'));
  await fireEvent.press(screen.getByRole('button', { name: 'Save fruit' }));
  await act(() => router.push('/divider'));

  await fireEvent.press(screen.getByRole('link', { name: 'Open apple' }));
  expect(screen.getByText('Fruit: apple')).toBeVisible();
  expect(screen.getByText('Unsaved')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByRole('link', { name: 'Open apple' })).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Saved Apple')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('a plain Link updates the current record and keeps its draft', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>
            User {id}, {tab}
          </Text>
          <Text>{draft}</Text>
          <Button
            title="Save draft"
            accessibilityLabel="Save draft"
            onPress={() => setDraft('Draft saved')}
          />
          <Link href="/users/42?tab=activity">Open activity for user 42</Link>
        </>
      );
    },
  });

  await act(() => router.push('/users/42?tab=overview'));
  expect(screen.getByText('User 42, overview')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Save draft' }));

  await fireEvent.press(screen.getByRole('link', { name: 'Open activity for user 42' }));
  expect(screen.getByText('User 42, activity')).toBeVisible();
  expect(screen.getByText('Draft saved')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps the explicit native text style and forwards the class for CSS interop', async () => {
  await render(
    <Link href="/foo" style={{ color: 'red' }} className="xxx">
      Foo
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  const link = screen.getByRole('link', { name: 'Foo' });
  expect(link).toHaveStyle({ color: 'red' });
  expect(link).toHaveProp('className', 'xxx');
});

it('forwards the CSS interop class to a custom native child', async () => {
  await render(
    <Link asChild href="/foo" style={{ color: 'red' }} className="xxx">
      <StyledText />
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  function StyledText({ className, ...props }: TextProps & { className?: string }) {
    return <Text {...props}>Class: {className}</Text>;
  }

  expect(screen.getByRole('link', { name: 'Class: xxx' })).toHaveStyle({ color: 'red' });
});

it('omits web-only attributes on an accessible native link', async () => {
  await render(
    <Link href="/foo" download="file.png" rel="noopener" target="_blank">
      Foo
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  const link = screen.getByRole('link', { name: 'Foo' });
  expect(link).toBeVisible();
  expect(link).toHaveProp('href', '/foo');
  expect(link).not.toHaveProp('download');
  expect(link).not.toHaveProp('rel');
  expect(link).not.toHaveProp('target');
});

it('passes a native Link ref to the text host', async () => {
  const ref = createRef<Text>();
  await render(
    <Link ref={ref} href="/foo">
      Foo
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  expect(ref.current).not.toBeNull();
  expect(screen.getByRole('link', { name: 'Foo' })).toBeVisible();
});

it('passes a native asChild Link ref to its child host', async () => {
  const ref = createRef<Text>();
  await render(
    <Link ref={ref} asChild href="/foo">
      <Text>Foo</Text>
    </Link>,
    { wrapper: RoutingQueueProvider }
  );

  expect(ref.current).not.toBeNull();
  expect(screen.getByRole('link', { name: 'Foo' })).toBeVisible();
});

// TODO: On iOS, check `href` before `ZoomTransitionSourceContextProvider` reads `href.pathname`.
(process.env.EXPO_OS === 'ios' ? it.skip : it)('requires an href', async () => {
  await expect(
    render(
      // @ts-expect-error This verifies the runtime diagnostic for an untyped caller.
      <Link>Missing destination</Link>,
      { wrapper: RoutingQueueProvider }
    )
  ).rejects.toThrow(new Error('Link: href is required'));
});

it('opens a network-path href with HTTPS on native', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Link href="//expo.dev/docs">Read Expo docs</Link>
        <Link href="/detail">Open detail</Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Read Expo docs' }));
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('https://expo.dev/docs');
  expect(screen.getByRole('link', { name: 'Read Expo docs' })).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await fireEvent.press(screen.getByRole('link', { name: 'Open detail' }));
  expect(screen.getByText('Detail')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByRole('link', { name: 'Read Expo docs' })).toBeVisible();
});

it('prefetch mounts the destination offscreen and opens the same instance', async () => {
  let mounts = 0;
  await renderRouter({
    _layout: () => <Stack activityEnabled={false} />,
    index: function Home() {
      const focused = useIsFocused();
      return (
        <>
          {focused && <Text>Home focused</Text>}
          <Link prefetch href="/users/42?tab=activity">
            Open activity
          </Link>
        </>
      );
    },
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      const [mount] = useState(() => ++mounts);
      return (
        <>
          <Text>
            User {id}, {tab}
          </Text>
          <Text>Mount {mount}</Text>
        </>
      );
    },
  });

  expect(screen.getByText('Home focused')).toBeVisible();
  expect(screen.getByText('User 42, activity', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByText('Mount 1', { includeHiddenElements: true })).not.toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await fireEvent.press(screen.getByRole('link', { name: 'Open activity' }));
  expect(screen.getByText('User 42, activity')).toBeVisible();
  expect(screen.getByText('Mount 1')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home focused')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('a plain Link leaves the destination unmounted until pressed', async () => {
  await renderRouter({
    _layout: () => <Stack activityEnabled={false} />,
    index: () => <Link href="/users/42">Open user</Link>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text>User {id}</Text>;
    },
  });

  expect(screen.queryByText('User 42', { includeHiddenElements: true })).toBeNull();
  await fireEvent.press(screen.getByRole('link', { name: 'Open user' }));
  expect(screen.getByText('User 42')).toBeVisible();
});

it('an unfocused prefetch Link leaves its own destination unmounted', async () => {
  await renderRouter({
    _layout: () => <Stack activityEnabled={false} />,
    index: () => (
      <Link prefetch href="/offers">
        Open offers
      </Link>
    ),
    offers: function Offers() {
      const [status, setStatus] = useState('Offers loading');
      useEffect(() => setStatus('Offers ready'), []);
      return (
        <>
          <Text>{status}</Text>
          <Link prefetch href="/detail">
            Open detail
          </Link>
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByText('Offers ready', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('Detail', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByRole('link', { name: 'Open offers' }));
  expect(screen.getByText('Offers ready')).toBeVisible();
  await fireEvent.press(screen.getByRole('link', { name: 'Open detail' }));
  expect(screen.getByText('Detail')).toBeVisible();
});

// TODO: Resolve the href once with `relativeToDirectory` for the press, the prefetch, and the web anchor.
it.skip('prefetch uses the same directory-relative destination as the press', async () => {
  await renderRouter(
    {
      _layout: () => <Stack activityEnabled={false} />,
      'parent/index': () => (
        <>
          <Text>Parent</Text>
          <Link href="./child" prefetch relativeToDirectory>
            Open child
          </Link>
        </>
      ),
      'parent/child': () => <Text>Nested child</Text>,
      child: () => <Text>Root child</Text>,
    },
    { initialUrl: '/parent' }
  );

  expect(screen.getByText('Parent')).toBeVisible();
  expect(screen.queryByText('Root child', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('Nested child', { includeHiddenElements: true })).not.toBeVisible();

  await fireEvent.press(screen.getByRole('link', { name: 'Open child' }));
  expect(screen.getByText('Nested child')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Parent')).toBeVisible();
});

it('prefetch prepares the new destination after the href changes', async () => {
  await renderRouter({
    _layout: () => <Stack activityEnabled={false} />,
    index: function Home() {
      const [href, setHref] = useState('/users/42');
      return (
        <>
          <Text>Home</Text>
          <Button
            title="Choose user 7"
            accessibilityLabel="Choose user 7"
            onPress={() => setHref('/users/7')}
          />
          <Link prefetch href={href}>
            Open user
          </Link>
        </>
      );
    },
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text>User {id}</Text>;
    },
  });

  expect(screen.getByText('User 42', { includeHiddenElements: true })).not.toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Choose user 7' }));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('User 7', { includeHiddenElements: true })).not.toBeVisible();

  await fireEvent.press(screen.getByRole('link', { name: 'Open user' }));
  expect(screen.getByText('User 7')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

// TODO: A prefetch to an already prepared destination reuses it. Compare the resolved href, not the object.
it.skip('prefetch keeps its prepared instance when the object href describes the same destination', async () => {
  let mounts = 0;
  await renderRouter({
    _layout: () => <Stack activityEnabled={false} />,
    index: function Home() {
      const [status, setStatus] = useState('Home');
      return (
        <>
          <Text>{status}</Text>
          <Button
            title="Update home"
            accessibilityLabel="Update home"
            onPress={() => setStatus('Updated home')}
          />
          <Link prefetch href={{ pathname: '/users/[id]', params: { id: '42' } }}>
            Open user
          </Link>
        </>
      );
    },
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [mount] = useState(() => ++mounts);
      return (
        <Text>
          User {id}, mount {mount}
        </Text>
      );
    },
  });

  expect(screen.getByText('User 42, mount 1', { includeHiddenElements: true })).not.toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Update home' }));
  expect(screen.getByText('Updated home')).toBeVisible();
  expect(screen.getByText('User 42, mount 1', { includeHiddenElements: true })).not.toBeVisible();

  await fireEvent.press(screen.getByRole('link', { name: 'Open user' }));
  expect(screen.getByText('User 42, mount 1')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Updated home')).toBeVisible();
});

it('prefetch waits for a press before going back for a parent href', async () => {
  let homeMounts = 0;
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [status, setStatus] = useState('Home');
      useEffect(() => {
        homeMounts++;
      }, []);
      return (
        <>
          <Text>{status}</Text>
          <Button
            title="Mark home"
            accessibilityLabel="Mark home"
            onPress={() => setStatus('Marked home')}
          />
        </>
      );
    },
    offer: () => (
      <>
        <Text>Offer</Text>
        <Link prefetch href="..">
          Return
        </Link>
      </>
    ),
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Mark home' }));
  await act(() => router.push('/offer'));
  expect(screen.getByText('Offer')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Return' })).toBeVisible();
  expect(homeMounts).toBe(1);

  await fireEvent.press(screen.getByRole('link', { name: 'Return' }));
  expect(screen.getByText('Marked home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('opens an external href once when the prefetching link is pressed', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Link prefetch href="https://example.com">
        Open Example Domain
      </Link>
    ),
  });

  expect(openURL).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole('link', { name: 'Open Example Domain' }));

  expect(openURL.mock.calls).toEqual([['https://example.com']]);
  expect(screen).toHavePathname('/');
  expect(screen.getByRole('link', { name: 'Open Example Domain' })).toBeVisible();
});
