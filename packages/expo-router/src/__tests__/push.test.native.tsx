import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { expectTypeOf } from 'expect-type';
import * as Linking from 'expo-linking';
import { _emitGlobalEvent } from 'expo/dom/global';
import { useEffect, useState } from 'react';
import { Alert, Button, Text } from 'react-native';

import { router, useLocalSearchParams, usePreventRemove, useRouter } from '../exports';
import type { NavigationOptions } from '../global-state/types';
import Stack from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { renderRouter } from '../testing-library';
import type { Href, UnknownOutputParams } from '../types';
import { TabList, TabSlot, TabTrigger, Tabs as HeadlessTabs } from '../ui';
import { Slot } from '../views/Navigator';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('throws when the singleton pushes before the root commits', async () => {
  await expect(
    renderRouter({
      _layout: () => <Stack />,
      index: function Home() {
        router.push('/profile');
        return <Text>Home</Text>;
      },
      profile: () => <Text>Profile</Text>,
    })
  ).rejects.toThrow(
    new Error('The imperative router is unavailable before the first render has finished.')
  );
});

it('pushes a profile from a screen using the hook', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const router = useRouter();
      const [draft, setDraft] = useState('Home');
      return (
        <>
          <Text>{draft}</Text>
          <Button
            accessibilityLabel="Mark Home"
            title="Mark Home"
            onPress={() => setDraft('Home draft')}
          />
          <Button
            accessibilityLabel="Open profile"
            title="Open profile"
            onPress={() => router.push('/profile/alex')}
          />
        </>
      );
    },
    'profile/[name]': function Profile() {
      const { name } = useLocalSearchParams();
      return <Text>Profile {name}</Text>;
    },
  });

  await fireEvent.press(screen.getByLabelText('Mark Home'));
  await fireEvent.press(screen.getByLabelText('Open profile'));
  expect(screen.getByText('Profile alex')).toBeVisible();
  expect(screen.queryByText('Home draft')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home draft')).toBeVisible();
});

it('creates a separate screen instance for an identical current href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    card: function Card() {
      const [label, setLabel] = useState('New card');
      return (
        <>
          <Text>{label}</Text>
          <Button
            accessibilityLabel="Mark card"
            title="Mark card"
            onPress={() => setLabel('Marked card')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/card'));
  await fireEvent.press(screen.getByLabelText('Mark card'));
  expect(screen.getByText('Marked card')).toBeVisible();

  await act(() => router.push('/card'));
  expect(screen.getByText('New card')).toBeVisible();
  expect(screen.getByText('Marked card', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Marked card')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('pushes a new visit when the destination exists deeper in history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [draft, setDraft] = useState('Clean draft');
      return (
        <>
          <Text>User {id}</Text>
          <Text>{draft}</Text>
          <Button
            accessibilityLabel="Save draft"
            title="Save draft"
            onPress={() => setDraft('Saved draft')}
          />
        </>
      );
    },
    settings: () => <Text>Settings</Text>,
  });

  await act(() => router.push('/users/42'));
  await fireEvent.press(screen.getByLabelText('Save draft'));
  await act(() => router.push('/settings'));
  await act(() => router.push('/users/42'));
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Clean draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Settings')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Saved draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps different dynamic layout IDs as separate visits', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    '(group)/_layout': () => <Stack />,
    '(group)/users/[id]/_layout': function UserLayout() {
      const { id } = useLocalSearchParams();
      const [draft, setDraft] = useState('Clean layout');
      return (
        <>
          <Text>User layout {id}</Text>
          <Text>{draft}</Text>
          <Button
            accessibilityLabel="Mark layout"
            title="Mark layout"
            onPress={() => setDraft('Marked layout')}
          />
          <Stack />
        </>
      );
    },
    '(group)/users/[id]/index': () => <Text>User details</Text>,
  });

  await act(() => router.push('/users/42'));
  expect(screen.getByText('User layout 42')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Mark layout'));

  await act(() => router.push('/users/7'));
  expect(screen.getByText('User layout 7')).toBeVisible();
  expect(screen.getByText('Clean layout')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('User layout 42')).toBeVisible();
  expect(screen.getByText('Marked layout')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps query changes on their own visits', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      page: function Page() {
        const { view = 'Default' } = useLocalSearchParams();
        return <Text>{view}</Text>;
      },
    },
    { initialUrl: '/page?view=Summary' }
  );

  await act(() => router.push('/page?view=Activity'));
  expect(screen.getByText('Activity')).toBeVisible();
  await act(() => router.push('/page'));
  expect(screen.getByText('Default')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Activity')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Summary')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('pushes into the deepest common stack and preserves each stack on Back', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'one/_layout': () => <Stack />,
    'one/index': () => <Text>One</Text>,
    'one/page': () => <Text>One page</Text>,
    'one/two/_layout': () => <Stack />,
    'one/two/index': function Two() {
      const [label, setLabel] = useState('Two');
      return (
        <Button accessibilityLabel={label} title={label} onPress={() => setLabel('Two draft')} />
      );
    },
    'one/two/page': () => <Text>Two page</Text>,
  });

  await act(() => router.push('/one'));
  await act(() => router.push('/one/page'));
  await act(() => router.push('/one/two'));
  await fireEvent.press(screen.getByLabelText('Two'));

  await act(() => router.push('/one/two/page'));
  expect(screen.getByText('Two page')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByLabelText('Two draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('One page')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('One')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('pushes a root sibling while keeping the nested stack below it', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    outside: () => <Text>Outside</Text>,
    'one/_layout': () => <Stack />,
    'one/index': () => <Text>One</Text>,
    'one/two/_layout': () => <Stack />,
    'one/two/index': () => <Text>Two</Text>,
    'one/two/page': function TwoPage() {
      const [label, setLabel] = useState('Two page');
      return (
        <Button
          accessibilityLabel={label}
          title={label}
          onPress={() => setLabel('Two page draft')}
        />
      );
    },
  });

  await act(() => router.push('/one'));
  await act(() => router.push('/one/two'));
  await act(() => router.push('/one/two/page'));
  await fireEvent.press(screen.getByLabelText('Two page'));

  await act(() => router.push('/outside'));
  expect(screen.getByText('Outside')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByLabelText('Two page draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Two')).toBeVisible();
});

it('pushes across nested Slot boundaries', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [label, setLabel] = useState('Home');
      return (
        <Button accessibilityLabel={label} title={label} onPress={() => setLabel('Home draft')} />
      );
    },
    'one/_layout': () => <Slot />,
    'one/two/_layout': () => <Slot />,
    'one/two/index': () => <Text>Two</Text>,
  });

  await fireEvent.press(screen.getByLabelText('Home'));
  await act(() => router.push('/one/two'));
  expect(screen.getByText('Two')).toBeVisible();

  await act(() => router.push('/'));
  expect(screen.getByLabelText('Home')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Two')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByLabelText('Home draft')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('pushes between dynamic tab layouts and restores the earlier selected tab', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    'apple/_layout': () => <Stack />,
    'apple/index': () => <Text>Apple</Text>,
    'apple/[type]/_layout': function AppleTabs() {
      const { type } = useLocalSearchParams();
      return (
        <>
          <Text>Apple type {type}</Text>
          <Tabs>
            <Tabs.Screen name="color" />
            <Tabs.Screen name="taste" />
          </Tabs>
        </>
      );
    },
    'apple/[type]/color': () => <Text>Color</Text>,
    'apple/[type]/taste': () => <Text>Taste</Text>,
  });

  await act(() => router.push('/apple'));
  await act(() => router.push('/apple/1/color'));
  await act(() => router.push('/apple/1/taste'));
  await act(() => router.push('/apple/2/taste'));
  expect(screen.getByText('Apple type 2')).toBeVisible();
  expect(screen.getByText('Taste')).toBeVisible();

  await act(() => router.push('/apple/2/color'));
  expect(screen.getByText('Apple type 2')).toBeVisible();
  expect(screen.getByText('Color')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Apple type 1')).toBeVisible();
  expect(screen.getByText('Taste')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Color')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Apple')).toBeVisible();
});

it('preserves repeated pushes in a tab stack when a root sibling covers it', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    outside: () => <Text>Outside</Text>,
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="feed" />
        <Tabs.Screen name="c" />
      </Tabs>
    ),
    '(tabs)/feed': () => <Text>Feed</Text>,
    '(tabs)/c/_layout': () => <Stack />,
    '(tabs)/c/one': () => <Text>C One</Text>,
    '(tabs)/c/two': function Two() {
      const [label, setLabel] = useState('New Two');
      return (
        <>
          <Text>{label}</Text>
          <Button
            accessibilityLabel="Mark First Two"
            title="Mark First Two"
            onPress={() => setLabel('First Two')}
          />
          <Button
            accessibilityLabel="Mark Second Two"
            title="Mark Second Two"
            onPress={() => setLabel('Second Two')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/feed'));
  await act(() => router.push('/c/one'));
  await act(() => router.push('/c/two'));
  await fireEvent.press(screen.getByLabelText('Mark First Two'));

  await act(() => router.push('/c/two'));
  expect(screen.getByText('New Two')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Mark Second Two'));
  await act(() => router.push('/outside'));
  expect(screen.getByText('Outside')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Second Two')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('First Two')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('C One')).toBeVisible();
});

it('activates an existing tab without adding a duplicate Back stop', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="history">
        <Tabs.Screen name="index" />
        <Tabs.Screen name="second" />
        <Tabs.Screen name="third" />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    second: () => <Text>Second</Text>,
    third: function Third() {
      const [label, setLabel] = useState('Third');
      return (
        <Button accessibilityLabel={label} title={label} onPress={() => setLabel('Third draft')} />
      );
    },
  });

  await act(() => router.push('/second'));
  await act(() => router.push('/third'));
  await fireEvent.press(screen.getByLabelText('Third'));
  await act(() => router.push('/third'));
  expect(screen.getByLabelText('Third draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Second')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('pushes onto a previously visited inactive tab stack', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="alpha" />
          <Tabs.Screen name="beta" />
        </Tabs>
      ),
      'alpha/_layout': () => <Stack />,
      'alpha/index': () => <Text>List</Text>,
      'alpha/entry': function Entry() {
        const [label, setLabel] = useState('Entry');
        return (
          <Button
            accessibilityLabel={label}
            title={label}
            onPress={() => setLabel('Entry draft')}
          />
        );
      },
      'alpha/details': () => <Text>Details</Text>,
      beta: () => <Text>Beta</Text>,
    },
    { initialUrl: '/alpha' }
  );

  await act(() => router.push('/alpha/entry'));
  await fireEvent.press(screen.getByLabelText('Entry'));
  await act(() => router.push('/beta'));
  expect(screen.getByText('Beta')).toBeVisible();

  await act(() => router.push('/alpha/details'));
  expect(screen.getByText('Details')).toBeVisible();
  expect(screen.queryByText('Beta')).toBeNull();

  await act(() => router.back());
  expect(screen.getByLabelText('Entry draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('List')).toBeVisible();
});

// TODO(SDK 59): `router.push` to the current href of an inactive tab stack creates a new visit.
it.skip('creates a new visit for the current href in an inactive tab stack', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="alpha" />
          <Tabs.Screen name="beta" />
        </Tabs>
      ),
      'alpha/_layout': () => <Stack />,
      'alpha/index': () => <Text>List</Text>,
      'alpha/details': function Details() {
        const [label, setLabel] = useState('New details');
        return (
          <Button
            accessibilityLabel={label}
            title={label}
            onPress={() => setLabel('Details draft')}
          />
        );
      },
      beta: () => <Text>Beta</Text>,
    },
    { initialUrl: '/alpha' }
  );

  await act(() => router.push('/alpha/details'));
  await fireEvent.press(screen.getByLabelText('New details'));
  await act(() => router.push('/beta'));
  expect(screen.getByText('Beta')).toBeVisible();

  await act(() => router.push('/alpha/details'));
  expect(screen.getByLabelText('New details')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByLabelText('Details draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('List')).toBeVisible();
});

it('inserts a configured anchor below the target', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    '(group)/_layout': {
      unstable_settings: { anchor: 'apple' },
      default: () => <Stack />,
    },
    '(group)/apple': () => <Text>Apple</Text>,
    '(group)/orange': () => <Text>Orange</Text>,
  });

  await act(() => router.push('/orange', { withAnchor: true }));
  expect(screen.getByText('Orange')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Apple')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('inserts an anchor configured with the legacy initialRouteName setting', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    index: () => <Text>Home</Text>,
    '(group)/_layout': {
      unstable_settings: { initialRouteName: 'apple' },
      default: () => <Stack />,
    },
    '(group)/apple': () => <Text>Apple</Text>,
    '(group)/banana': () => <Text>Banana</Text>,
  });

  await act(() => router.push('/banana', { withAnchor: true }));
  expect(screen.getByText('Banana')).toBeVisible();
  expect(warn).toHaveBeenCalledWith(
    '`unstable_settings.initialRouteName` is deprecated. Use `unstable_settings.anchor` instead.'
  );

  await act(() => router.back());
  expect(screen.getByText('Apple')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('opens an unvisited stack directly by default', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    '(group)/_layout': {
      unstable_settings: { anchor: 'apple' },
      default: () => <Stack />,
    },
    '(group)/apple': () => <Text>Apple</Text>,
    '(group)/orange': () => <Text>Orange</Text>,
  });

  await act(() => router.push('/orange'));
  expect(screen.getByText('Orange')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('opens a stack directly when no anchor is configured', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    '(group)/_layout': () => (
      <Stack>
        <Stack.Screen name="apple" />
        <Stack.Screen name="orange" />
      </Stack>
    ),
    '(group)/apple': () => <Text>Apple</Text>,
    '(group)/orange': () => <Text>Orange</Text>,
  });

  await act(() => router.push('/orange', { withAnchor: true }));
  expect(screen.getByText('Orange')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('opens the target directly when withAnchor is false', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    '(group)/_layout': {
      unstable_settings: { anchor: 'apple' },
      default: () => <Stack />,
    },
    '(group)/apple': () => <Text>Apple</Text>,
    '(group)/orange': () => <Text>Orange</Text>,
  });

  await act(() => router.push('/orange', { withAnchor: false }));
  expect(screen.getByText('Orange')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('adds one visit when the target is itself the anchor', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    '(group)/_layout': {
      unstable_settings: { anchor: 'apple' },
      default: () => <Stack />,
    },
    '(group)/apple': () => <Text>Apple</Text>,
    '(group)/orange': () => <Text>Orange</Text>,
  });

  await act(() => router.push('/apple', { withAnchor: true }));
  expect(screen.getByText('Apple')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('preserves an open stack when a push requests its anchor', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    '(group)/_layout': {
      unstable_settings: { anchor: 'apple' },
      default: () => <Stack />,
    },
    '(group)/apple': () => <Text>Apple</Text>,
    '(group)/orange': function Orange() {
      const [label, setLabel] = useState('Orange');
      return (
        <Button accessibilityLabel={label} title={label} onPress={() => setLabel('Orange draft')} />
      );
    },
    '(group)/banana': () => <Text>Banana</Text>,
  });

  await act(() => router.push('/orange'));
  await fireEvent.press(screen.getByLabelText('Orange'));
  await act(() => router.push('/banana', { withAnchor: true }));
  expect(screen.getByText('Banana')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByLabelText('Orange draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('anchors a child stack reached through headless tabs', async () => {
  await renderRouter({
    _layout: () => (
      <HeadlessTabs>
        <TabList>
          <TabTrigger name="index" href="/" />
          <TabTrigger name="fruit" href="/fruit" />
        </TabList>
        <TabSlot />
      </HeadlessTabs>
    ),
    index: () => <Text>Home</Text>,
    'fruit/_layout': {
      default: () => <Stack />,
      unstable_settings: { anchor: 'index' },
    },
    'fruit/index': () => <Text>Fruit</Text>,
    'fruit/details': () => <Text>Fruit details</Text>,
  });

  await act(() => router.push('/fruit/details', { withAnchor: true }));
  expect(screen.getByText('Fruit details')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Fruit')).toBeVisible();
});

it('cascades anchors through unopened nested stacks', async () => {
  await renderRouter({
    index: () => <Text>Home</Text>,
    'funnel/_layout': {
      unstable_settings: { anchor: 'ba' },
      default: () => <Stack />,
    },
    'funnel/ba': () => <Text>BA</Text>,
    'funnel/bb/_layout': {
      unstable_settings: { anchor: 'index' },
      default: () => <Stack />,
    },
    'funnel/bb/index': () => <Text>BB</Text>,
    'funnel/bb/bc': () => <Text>BC</Text>,
  });

  await act(() => router.push('/funnel/bb/bc', { withAnchor: true }));
  expect(screen.getByText('BC')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('BB')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('BA')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('pushes a sibling over a modal and restores the modal on Back', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="index" />
        <Stack.Screen name="slot" options={{ presentation: 'modal' }} />
        <Stack.Screen name="(group)" options={{ presentation: 'modal' }} />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    'slot/_layout': () => <Slot />,
    'slot/index': () => <Text>Sibling</Text>,
    '(group)/_layout': () => <Slot />,
    '(group)/modal': function Modal() {
      const [label, setLabel] = useState('Modal');
      return (
        <Button accessibilityLabel={label} title={label} onPress={() => setLabel('Modal draft')} />
      );
    },
  });

  await act(() => router.push('/slot'));
  await act(() => router.push('/(group)/modal'));
  await fireEvent.press(screen.getByLabelText('Modal'));
  await act(() => router.push('/slot'));
  expect(screen.getByText('Sibling')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByLabelText('Modal draft')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Sibling')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('reuses the latest matching dynamic visit and removes all older matches', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, tab, note } = useLocalSearchParams();
      const [draft, setDraft] = useState('Clean draft');
      return (
        <>
          <Text>
            User {id} / {tab}
          </Text>
          <Text>{draft}</Text>
          <Text>Note: {note ?? 'none'}</Text>
          <Button
            accessibilityLabel="Save draft"
            title="Save draft"
            onPress={() => setDraft('Saved draft')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/users/42?tab=overview'));
  await act(() => router.push('/users/42?tab=activity'));
  await act(() => router.push('/users/42?tab=draft&note=private'));
  expect(screen.getByText('Note: private')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Save draft'));
  await act(() => router.push('/users/7?tab=overview'));

  await act(() => router.push('/users/42?tab=history', { dangerouslySingular: true }));
  expect(screen.getByText('User 42 / history')).toBeVisible();
  expect(screen.getByText('Saved draft')).toBeVisible();
  expect(screen.getByText('Note: none')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('User 7 / overview')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('removes a matching singular visit at the root of the stack', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'users/[id]': function User() {
        const { id, tab } = useLocalSearchParams();
        return (
          <Text>
            User {id} / {tab}
          </Text>
        );
      },
    },
    { initialUrl: '/users/42?tab=overview' }
  );

  await act(() => router.push('/users/42?tab=activity'));
  await act(() => router.push('/users/7?tab=overview'));
  await act(() => router.push('/users/42?tab=history', { dangerouslySingular: true }));
  expect(screen.getByText('User 42 / history')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('User 7 / overview')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('prunes matching history when the singular target is already focused', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    card: function Card() {
      const [label, setLabel] = useState('New card');
      return (
        <Button accessibilityLabel={label} title={label} onPress={() => setLabel('Kept draft')} />
      );
    },
  });

  await act(() => router.push('/card'));
  await act(() => router.push('/card'));
  await fireEvent.press(screen.getByLabelText('New card'));
  await act(() => router.push('/card', { dangerouslySingular: true }));
  expect(screen.getByLabelText('Kept draft')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('uses the per-push singular callback and its screen name to match visits', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="users/[id]" dangerouslySingular />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, bucket } = useLocalSearchParams();
      return (
        <Text>
          User {id} / {bucket}
        </Text>
      );
    },
  });

  await act(() => router.push('/users/1?bucket=team'));
  await act(() => router.push('/users/2?bucket=solo'));
  await act(() => router.push('/users/3?bucket=team'));

  const singularId = jest.fn((_name: string, { bucket }: UnknownOutputParams) => String(bucket));
  await act(() => router.push('/users/4?bucket=team', { dangerouslySingular: singularId }));
  expect(singularId).toHaveBeenCalledWith('users/[id]', { id: '4', bucket: 'team' });
  expect(screen.getByText('User 4 / team')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('User 2 / solo')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('creates a new visit when the singular callback returns no ID', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    card: function Card() {
      const [label, setLabel] = useState('New card');
      return (
        <Button accessibilityLabel={label} title={label} onPress={() => setLabel('Card draft')} />
      );
    },
  });

  await act(() => router.push('/card'));
  await fireEvent.press(screen.getByLabelText('New card'));

  await act(() => router.push('/card', { dangerouslySingular: () => undefined }));
  expect(screen.getByLabelText('New card')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByLabelText('Card draft')).toBeVisible();
});

it('respects removal prevention when a singular push would prune an unsaved visit', async () => {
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
          <Button
            accessibilityLabel="Edit draft"
            title="Edit draft"
            onPress={() => setDirty(true)}
          />
        </>
      );
    },
    review: () => <Text>Review</Text>,
  });

  await act(() => router.push('/form'));
  await fireEvent.press(screen.getByLabelText('Edit draft'));
  await act(() => router.push('/form'));
  await act(() => router.push('/review'));

  await act(() => router.push('/form', { dangerouslySingular: true }));
  expect(screen.getByText('Review')).toBeVisible();
  expect(alert).toHaveBeenCalledTimes(1);

  const [discard] = alert.mock.lastCall![2]!;
  await act(() => discard!.onPress!());
  expect(screen.getByText('Form')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Review')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('interpolates an object href and decodes its query values', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, label, source, tags, quantity, filter, omitted } = useLocalSearchParams();
      return (
        <>
          <Text>User {id}</Text>
          <Text>{label}</Text>
          <Text>{source}</Text>
          <Text>{JSON.stringify({ tags, quantity, filter, omitted })}</Text>
        </>
      );
    },
  });

  await act(() =>
    router.push({
      pathname: '/users/[id]',
      params: {
        id: '42 West',
        label: 'hello?',
        source: 'https://example.com/?a=1&b=2',
        tags: ['red', 'blue'],
        quantity: 0,
        filter: '',
        omitted: null,
      },
    })
  );
  expect(screen.getByText('User 42 West')).toBeVisible();
  expect(screen.getByText('hello?')).toBeVisible();
  expect(screen.getByText('https://example.com/?a=1&b=2')).toBeVisible();
  expect(screen.getByText('{"tags":"red,blue","quantity":"0","filter":""}')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('pushes the user index with an undefined dynamic path param', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const router = useRouter();
      return (
        <Button
          title="Open user"
          accessibilityLabel="Open user"
          onPress={() => router.push({ pathname: '/user/[id]', params: { id: undefined } })}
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

it('pushes the user index with a null dynamic path param', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: function Edit() {
      const router = useRouter();
      return (
        <Button
          title="Open user"
          accessibilityLabel="Open user"
          onPress={() => router.push({ pathname: '/user/[id]', params: { id: null } })}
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

it('preserves reserved characters in an object href path parameter', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text>User {id}</Text>;
    },
  });

  await act(() => router.push({ pathname: '/users/[id]', params: { id: 'a/b?c#d' } }));
  expect(screen.getByText('User a/b?c#d')).toBeVisible();
});

it('can push the same saved object href after returning', async () => {
  const book: Href = { pathname: '/books/[id]', params: { id: 42 } };

  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <Button accessibilityLabel="Open book" title="Open book" onPress={() => router.push(book)} />
    ),
    'books/[id]': function Book() {
      const { id } = useLocalSearchParams();
      return <Text>Book {id}</Text>;
    },
  });

  await fireEvent.press(screen.getByLabelText('Open book'));
  expect(screen.getByText('Book 42')).toBeVisible();
  await act(() => router.back());
  await fireEvent.press(screen.getByLabelText('Open book'));
  expect(screen.getByText('Book 42')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByLabelText('Open book')).toBeVisible();
});

it('delivers repeated query keys from a string href', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    filters: function Filters() {
      const { tag } = useLocalSearchParams<{ tag: string[] }>();
      return (
        <>
          <Text>First tag {tag[0]}</Text>
          <Text>Second tag {tag[1]}</Text>
        </>
      );
    },
  });

  await act(() => router.push('/filters?tag=red&tag=blue'));
  expect(screen.getByText('First tag red')).toBeVisible();
  expect(screen.getByText('Second tag blue')).toBeVisible();
});

it('pushes to a root catch-all and returns to its empty root visit', async () => {
  await renderRouter({
    '[...all]': function CatchAll() {
      const { all } = useLocalSearchParams<{ all?: string[] }>();
      return (
        <>
          <Text>First: {all?.[0] ?? 'none'}</Text>
          <Text>Second: {all?.[1] ?? 'none'}</Text>
        </>
      );
    },
  });

  expect(screen.getByText('First: none')).toBeVisible();
  await act(() => router.push('/docs/start'));
  expect(screen.getByText('First: docs')).toBeVisible();
  expect(screen.getByText('Second: start')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('First: none')).toBeVisible();
  expect(screen.getByText('Second: none')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('expands an object href catch-all array in order', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'docs/[...parts]': function Docs() {
      const { parts } = useLocalSearchParams<{ parts: string[] }>();
      return (
        <>
          <Text>First: {parts[0]}</Text>
          <Text>Second: {parts[1]}</Text>
        </>
      );
    },
  });

  await act(() =>
    router.push({
      pathname: '/docs/[...parts]',
      params: { parts: ['API Reference', 'Getting Started'] },
    })
  );
  expect(screen.getByText('First: API Reference')).toBeVisible();
  expect(screen.getByText('Second: Getting Started')).toBeVisible();
});

it('decodes pushed path parameters and restores the previous value on Back', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '[id]': function Item() {
        const { id } = useLocalSearchParams();
        return <Text>{id}</Text>;
      },
    },
    { initialUrl: '/previous' }
  );

  await act(() => router.push('/start%20end'));
  expect(screen.getByText('start end')).toBeVisible();
  await act(() => router.push('/start%21end'));
  expect(screen.getByText('start!end')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('start end')).toBeVisible();
});

it('decodes query values on a pushed index route', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: function Home() {
        const { label, shape } = useLocalSearchParams();
        return (
          <>
            <Text>{label}</Text>
            <Text>{shape}</Text>
          </>
        );
      },
      another: () => <Text>Another</Text>,
    },
    { initialUrl: '/another' }
  );

  await act(() => router.push('/?label=start%20end&shape=(round)'));
  expect(screen.getByText('start end')).toBeVisible();
  expect(screen.getByText('(round)')).toBeVisible();
  expect(screen).toHavePathnameWithParams('/?label=start+end&shape=%28round%29');

  await act(() => router.back());
  expect(screen.getByText('Another')).toBeVisible();
});

it('preserves a malformed percent sequence in query data', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: function Details() {
      const { param } = useLocalSearchParams();
      return <Text>{param}</Text>;
    },
  });

  await act(() => router.push('/details?param=start%end'));
  expect(screen.getByText('start%end')).toBeVisible();
});

it('gives each absolute pushed visit its own fragment', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    article: function Article() {
      const { '#': fragment, view } = useLocalSearchParams();
      return (
        <Text>
          {view} / {fragment}
        </Text>
      );
    },
  });

  await act(() => router.push('/article?view=full#intro'));
  expect(screen.getByText('full / intro')).toBeVisible();
  await act(() => router.push('/article?view=full#summary'));
  expect(screen.getByText('full / summary')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('full / intro')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps a Back stop for consecutive pushes of the same fragment', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    article: function Article() {
      const { '#': fragment } = useLocalSearchParams();
      const [note, setNote] = useState('New article');
      return (
        <>
          <Text>Section {fragment}</Text>
          <Text>{note}</Text>
          <Button
            accessibilityLabel="Mark article"
            title="Mark article"
            onPress={() => setNote('Marked article')}
          />
        </>
      );
    },
  });

  await act(() => router.push('/article#intro'));
  await fireEvent.press(screen.getByLabelText('Mark article'));
  expect(screen.getByText('Marked article')).toBeVisible();

  await act(() => router.push('/article#intro'));
  expect(screen.getByText('Section intro')).toBeVisible();
  expect(screen.getByText('New article')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Section intro')).toBeVisible();
  expect(screen.getByText('Marked article')).toBeVisible();
});

it('resolves a relative push against the document by default', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'catalog/index': () => <Text>Catalog</Text>,
      'catalog/item': () => <Text>Catalog item</Text>,
      item: () => <Text>Root item</Text>,
    },
    { initialUrl: '/catalog' }
  );

  await act(() => router.push('./item'));
  expect(screen.getByText('Root item')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Catalog')).toBeVisible();
});

it('resolves a relative push against the directory when opted in', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'catalog/index': () => <Text>Catalog</Text>,
      'catalog/item': () => <Text>Catalog item</Text>,
      item: () => <Text>Root item</Text>,
    },
    { initialUrl: '/catalog' }
  );

  await act(() => router.push('./item', { relativeToDirectory: true }));
  expect(screen.getByText('Catalog item')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Catalog')).toBeVisible();
});

it('retains a dynamic path parameter during a relative push with query data', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(group)/users/[id]/overview': function Overview() {
        const { id, mode } = useLocalSearchParams();
        return (
          <Text>
            Overview {id} / {mode}
          </Text>
        );
      },
      '(group)/users/[id]/settings': function Settings() {
        const { id, mode } = useLocalSearchParams();
        return (
          <Text>
            Settings {id} / {mode}
          </Text>
        );
      },
    },
    { initialUrl: '/users/42/overview?mode=read' }
  );

  await act(() => router.push('./settings?mode=edit'));
  expect(screen.getByText('Settings 42 / edit')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Overview 42 / read')).toBeVisible();
});

it('resolves a document-relative sibling from a dynamic index', async () => {
  await renderRouter(
    {
      '(group)/_layout': () => <Stack />,
      '(group)/[fruit]/index': function Fruit() {
        const { fruit } = useLocalSearchParams();
        return <Text>{fruit}</Text>;
      },
    },
    { initialUrl: '/apple' }
  );

  await act(() => router.push('./banana'));
  expect(screen.getByText('banana')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('apple')).toBeVisible();
});

it('resolves parent traversal with a new dynamic parameter', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'users/[id]/overview': function Overview() {
        const { id, mode = 'read' } = useLocalSearchParams();
        return (
          <Text>
            Overview {id} / {mode}
          </Text>
        );
      },
    },
    { initialUrl: '/users/42/overview' }
  );

  await act(() => router.push('../7/overview?mode=edit'));
  expect(screen.getByText('Overview 7 / edit')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Overview 42 / read')).toBeVisible();
});

it('preserves catch-all segments in the base of a relative push', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'files/[...folders]/view': function View() {
        const { folders } = useLocalSearchParams<{ folders: string[] }>();
        return (
          <Text>
            View / {folders[0]} / {folders[1]}
          </Text>
        );
      },
      'files/[...folders]/edit': function Edit() {
        const { folders } = useLocalSearchParams<{ folders: string[] }>();
        return (
          <Text>
            Edit / {folders[0]} / {folders[1]}
          </Text>
        );
      },
    },
    { initialUrl: '/files/one/two/view' }
  );

  await act(() => router.push('./edit'));
  expect(screen.getByText('Edit / one / two')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('View / one / two')).toBeVisible();
});

it('keeps a numeric zero parameter in the base of a relative href', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'users/[id]/overview': function Overview() {
        const { id } = useLocalSearchParams();
        return <Text>Overview for {id}</Text>;
      },
      'users/[id]/settings': function Settings() {
        const { id } = useLocalSearchParams();
        return <Text>Settings for {id}</Text>;
      },
      '+not-found': () => <Text>Missing route</Text>,
    },
    { initialUrl: '/users/42/overview' }
  );

  await act(() => router.setParams({ id: 0 }));
  expect(screen.getByText('Overview for 0')).toBeVisible();
  await act(() => router.push('./settings'));
  expect(screen.getByText('Settings for 0')).toBeVisible();
});

it('retains an escaped slash inside a relative base parameter', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'users/[id]/overview': function Overview() {
        const { id } = useLocalSearchParams();
        return <Text>Overview for {id}</Text>;
      },
      'users/[id]/settings': function Settings() {
        const { id } = useLocalSearchParams();
        return <Text>Settings for {id}</Text>;
      },
      '+not-found': () => <Text>Missing route</Text>,
    },
    { initialUrl: '/users/a%2Fb/overview' }
  );

  expect(screen.getByText('Overview for a/b')).toBeVisible();
  await act(() => router.push('./settings'));
  expect(screen.getByText('Settings for a/b')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Overview for a/b')).toBeVisible();
});

it('keeps the fragment on a relative push with query data', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'account/overview': () => <Text>Overview</Text>,
      'account/settings': function Settings() {
        const { view, '#': fragment = 'no fragment' } = useLocalSearchParams();
        return (
          <Text>
            {view} / {fragment}
          </Text>
        );
      },
    },
    { initialUrl: '/account/overview' }
  );

  await act(() => router.push('./settings?view=compact#privacy'));
  expect(screen.getByText('compact / privacy')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Overview')).toBeVisible();
});

it('resolves an href without a leading slash from the root', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      profile: () => <Text>Root profile</Text>,
      'account/settings': () => <Text>Settings</Text>,
      'account/profile': () => <Text>Account profile</Text>,
    },
    { initialUrl: '/account/settings' }
  );

  await act(() => router.push('profile'));
  expect(screen.getByText('Root profile')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Settings')).toBeVisible();
});

it('treats an exact double-dot href as Back', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Origin</Text>,
    'account/index': () => <Text>Account</Text>,
    'account/settings': () => <Text>Settings</Text>,
  });

  await act(() => router.push('/account/settings'));
  await act(() => router.push('..'));
  expect(screen.getByText('Origin')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('treats an exact double-dot slash href as Back', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Origin</Text>,
    'account/index': () => <Text>Account</Text>,
    'account/settings': () => <Text>Settings</Text>,
  });

  await act(() => router.push('/account/settings'));
  await act(() => router.push('../'));
  expect(screen.getByText('Origin')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('hands an external URL to linking without adding stack history', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    details: () => <Text>Details</Text>,
  });

  await act(() => router.push('https://example.com/docs?q=router#push'));
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('https://example.com/docs?q=router#push');
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await act(() => router.push('/details'));
  expect(screen.getByText('Details')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('adds an HTTPS scheme to an external scheme-relative href on native', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
  });

  await act(() => router.push('//example.com/docs'));
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('https://example.com/docs');
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('resolves a queued push using the group selected by the preceding push', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(tabs)/_layout': () => (
        <Tabs>
          <Tabs.Screen name="(home)" />
          <Tabs.Screen name="(profile)" />
        </Tabs>
      ),
      '(tabs)/(home)/_layout': () => <Stack />,
      '(tabs)/(home)/index': () => <Text>Home index</Text>,
      '(tabs)/(home)/shared': () => <Text>Home shared</Text>,
      '(tabs)/(profile)/_layout': () => <Stack />,
      '(tabs)/(profile)/index': () => <Text>Profile index</Text>,
      '(tabs)/(profile)/shared': () => <Text>Profile shared</Text>,
    },
    { initialUrl: '/(home)' }
  );

  await act(() => {
    router.push('/(profile)');
    router.push('/shared');
  });
  expect(screen.getByText('Profile shared')).toBeVisible();
  expect(screen.queryByText('Home shared')).toBeNull();
});

it('resolves a queued relative push against the preceding destination', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'a/start': () => <Text>A Start</Text>,
      'a/edit': () => <Text>A Edit</Text>,
      'b/view': () => <Text>B View</Text>,
      'b/edit': () => <Text>B Edit</Text>,
    },
    { initialUrl: '/a/start' }
  );

  await act(() => {
    router.push('/b/view');
    router.push('./edit');
  });
  expect(screen.getByText('B Edit')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('B View')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('A Start')).toBeVisible();
});

it('queues hook pushes from the first effect of a screen in order', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const router = useRouter();
      useEffect(() => {
        router.push('/one');
        router.push('/two');
      }, [router]);
      return <Text>Home</Text>;
    },
    one: () => <Text>One</Text>,
    two: () => <Text>Two</Text>,
  });
  expect(screen.getByText('Two')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('One')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('preserves queued visits across a sibling stack boundary', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'a/_layout': () => <Stack />,
      'a/c': function C() {
        const router = useRouter();
        return (
          <Button
            accessibilityLabel="Open D and E"
            title="Open D and E"
            onPress={() => {
              router.push('/b/d');
              router.push('/b/e');
            }}
          />
        );
      },
      'b/_layout': function BLayout() {
        const [note, setNote] = useState('Clean layout');
        return (
          <>
            <Text>{note}</Text>
            <Button
              accessibilityLabel="Mark B layout"
              title="Mark B layout"
              onPress={() => setNote('Marked layout')}
            />
            <Stack />
          </>
        );
      },
      'b/d': () => (
        <Button
          accessibilityLabel="Open Extra from D"
          title="Open Extra from D"
          onPress={() => router.push('/b/extra')}
        />
      ),
      'b/e': () => <Text>E</Text>,
      'b/extra': () => <Text>Extra</Text>,
    },
    { initialUrl: '/a/c' }
  );

  await fireEvent.press(screen.getByLabelText('Open D and E'));
  expect(screen.getByText('E')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Mark B layout'));
  expect(screen.getByText('Marked layout')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByLabelText('Open Extra from D')).toBeVisible();
  expect(screen.getByText('Clean layout')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Open Extra from D'));
  expect(screen.getByText('Extra')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByLabelText('Open Extra from D')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByLabelText('Open D and E')).toBeVisible();
});

it('preserves every destination when nested pushes are batched', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      a: () => <Text>A</Text>,
      'b/_layout': () => <Stack />,
      'b/a': () => <Text>B A</Text>,
      'b/middle': () => <Text>B Middle</Text>,
      'b/c': () => <Text>B C</Text>,
    },
    { initialUrl: '/a' }
  );

  await act(() => {
    router.push('/b/a');
    router.push('/b/middle');
    router.push('/b/c');
  });
  expect(screen.getByText('B C')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('B Middle')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('B A')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('A')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('pushes in the root of the calling hook while a newer root is mounted', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  let openCard!: () => void;
  const firstRoot = await renderRouter({
    _layout: () => <Stack />,
    index: function FirstHome() {
      const router = useRouter();
      useEffect(() => {
        openCard = () => router.push('/card');
      }, [router]);
      return <Text>First home</Text>;
    },
    card: () => <Text>First card</Text>,
  });
  const secondRoot = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Second home</Text>,
    card: () => <Text>Second card</Text>,
  });

  expect(warn).toHaveBeenCalledWith(
    'Your app mounted a second time while the first instance was still running. This can happen during an Android Activity relaunch when a configuration change is not listed in `android:configChanges`. Expo Router keeps working, but the app state may reset.'
  );
  expect(warn).toHaveBeenCalledWith(
    'Your app mounted a second time while the first instance was still handling deep links. This can happen during an Android Activity relaunch when a configuration change is not listed in `android:configChanges`. Expo Router keeps working, but the app state may reset.'
  );

  await act(() => openCard());
  expect(firstRoot.getByText('First card')).toBeVisible();
  expect(secondRoot.getByText('Second home')).toBeVisible();
  expect(secondRoot.queryByText('Second card')).toBeNull();

  await act(() => router.push('/card'));
  expect(firstRoot.getByText('First card')).toBeVisible();
  expect(secondRoot.getByText('Second card')).toBeVisible();
});

it('pushes from a DOM component into an unopened stack with its anchor', async () => {
  const host = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'cards/_layout': {
      unstable_settings: { anchor: 'index' },
      default: () => <Stack />,
    },
    'cards/index': () => <Text>Cards</Text>,
    'cards/details': () => <Text>Card details</Text>,
  });

  function DomComponent() {
    const router = useRouter();
    return (
      <Button
        accessibilityLabel="Push card from DOM"
        title="Push card from DOM"
        onPress={() => router.push('/cards/details', { withAnchor: true })}
      />
    );
  }

  const postMessage = jest.fn<void, [string]>();
  Object.defineProperties(globalThis, {
    $$EXPO_INITIAL_PROPS: { configurable: true, value: {} },
    ReactNativeWebView: { configurable: true, value: { postMessage } },
  });

  try {
    const dom = await render(<DomComponent />);
    await fireEvent.press(dom.getByLabelText('Push card from DOM'));
    expect(host.getByText('Home')).toBeVisible();
  } finally {
    Reflect.deleteProperty(globalThis, '$$EXPO_INITIAL_PROPS');
    Reflect.deleteProperty(globalThis, 'ReactNativeWebView');
  }

  expect(postMessage).toHaveBeenCalledTimes(1);
  const message = JSON.parse(postMessage.mock.lastCall![0]);
  expect(message).toEqual({
    type: '$$router_link',
    data: { href: '/cards/details', options: { withAnchor: true, event: 'PUSH' } },
  });

  await act(() => _emitGlobalEvent(message));
  expect(host.getByText('Card details')).toBeVisible();

  await act(() => router.back());
  expect(host.getByText('Cards')).toBeVisible();
  await act(() => router.back());
  expect(host.getByText('Home')).toBeVisible();
});

it('keeps the singleton and hook push signatures aligned', () => {
  expectTypeOf(router.push).toEqualTypeOf<(href: Href, options?: NavigationOptions) => void>();
  expectTypeOf<ReturnType<typeof useRouter>['push']>().toEqualTypeOf<typeof router.push>();
  expectTypeOf<NavigationOptions['withAnchor']>().toEqualTypeOf<boolean | undefined>();
  expectTypeOf<NavigationOptions['relativeToDirectory']>().toEqualTypeOf<boolean | undefined>();
  expectTypeOf<NavigationOptions['dangerouslySingular']>().toEqualTypeOf<
    boolean | ((name: string, params: UnknownOutputParams) => string | undefined) | undefined
  >();
  expectTypeOf<NavigationOptions['inTransition']>().toEqualTypeOf<boolean | undefined>();
});
