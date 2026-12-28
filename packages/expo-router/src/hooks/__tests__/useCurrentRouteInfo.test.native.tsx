import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { router, useCurrentRouteInfo, useNavigation } from '../../exports';
import { Stack } from '../../layouts/Stack';
import type { NavigationProp } from '../../react-navigation/native';
import { renderRouter } from '../../testing-library';
import { renderHook } from './renderHook';

afterEach(() => {
  delete process.env.EXPO_BASE_URL;
  jest.useRealTimers();
});

it('keeps the pathname, query, and segments of a covered screen', async () => {
  await renderRouter(
    {
      _layout: () => <Stack activityEnabled={false} />,
      'inbox/[id]': function Inbox() {
        const info = useCurrentRouteInfo();
        return (
          <>
            <Text>Inbox pathname {info?.pathname}</Text>
            <Text>Inbox URL {info?.pathnameWithParams}</Text>
            <Text>Inbox segments {info?.segments.join('/')}</Text>
            <Text>Inbox view {info?.searchParams.get('view')}</Text>
          </>
        );
      },
      'archive/[id]': function Archive() {
        const info = useCurrentRouteInfo();
        return (
          <>
            <Text>Archive pathname {info?.pathname}</Text>
            <Text testID="archive-url">Archive URL {info?.pathnameWithParams}</Text>
            <Text>Archive segments {info?.segments.join('/')}</Text>
            <Text>Archive view {info?.searchParams.get('view')}</Text>
          </>
        );
      },
    },
    { initialUrl: '/inbox/42?view=read' }
  );

  expect(screen.getByText('Inbox pathname /inbox/42')).toBeVisible();
  expect(screen.getByText('Inbox URL /inbox/42?view=read')).toBeVisible();
  expect(screen.getByText('Inbox segments inbox/[id]')).toBeVisible();

  await act(() => router.push('/archive/42?view=edit'));

  expect(screen.getByText('Archive pathname /archive/42')).toBeVisible();
  expect(screen.getByText('Archive URL /archive/42?view=edit')).toBeVisible();
  expect(screen.getByText('Archive segments archive/[id]')).toBeVisible();
  expect(screen.getByText('Archive view edit')).toBeVisible();
  expect(screen.getByText('Inbox view read', { includeHiddenElements: true })).not.toBeVisible();
  expect(
    screen.getByText('Inbox pathname /inbox/42', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(
    screen.getByText('Inbox URL /inbox/42?view=read', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(
    screen.getByText('Inbox segments inbox/[id]', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Inbox pathname /inbox/42')).toBeVisible();
  expect(screen.getByText('Inbox URL /inbox/42?view=read')).toBeVisible();
  expect(screen.getByText('Inbox segments inbox/[id]')).toBeVisible();
  expect(screen.queryByTestId('archive-url', { includeHiddenElements: true })).toBeNull();
});

it('reports the pathname and segments of each layout while its child route changes', async () => {
  await renderRouter(
    {
      _layout: function RootLayout() {
        return (
          <>
            <Text>Root {useCurrentRouteInfo()?.pathnameWithParams}</Text>
            <Stack />
          </>
        );
      },
      'teams/[team]/_layout': function TeamLayout() {
        const info = useCurrentRouteInfo();
        return (
          <>
            <Text>Team pathname {info?.pathname}</Text>
            <Text>Team segments {info?.segments.join('/')}</Text>
            <Stack />
          </>
        );
      },
      'teams/[team]/members/[id]': function Member() {
        return <Text>Member {useCurrentRouteInfo()?.pathnameWithParams}</Text>;
      },
      'teams/[team]/settings': function Settings() {
        const info = useCurrentRouteInfo();
        return (
          <Text>
            Settings {info?.pathname} panel {info?.params.panel}
          </Text>
        );
      },
    },
    { initialUrl: '/teams/red/members/42?panel=notes' }
  );

  expect(screen.getByText('Member /teams/red/members/42?panel=notes')).toBeVisible();
  expect(screen.getByText('Root /')).toBeVisible();
  expect(screen.getByText('Team pathname /teams/red')).toBeVisible();
  expect(screen.getByText('Team segments teams/[team]')).toBeVisible();

  await act(() => router.push('/teams/red/settings?panel=access'));

  expect(screen.getByText('Settings /teams/red/settings panel access')).toBeVisible();
  expect(screen.getByText('Root /')).toBeVisible();
  expect(screen.getByText('Team pathname /teams/red')).toBeVisible();
  expect(screen.getByText('Team segments teams/[team]')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Member /teams/red/members/42?panel=notes')).toBeVisible();
  expect(screen.getByText('Root /')).toBeVisible();
  expect(screen.getByText('Team pathname /teams/red')).toBeVisible();
  expect(screen.getByText('Team segments teams/[team]')).toBeVisible();
});

// TODO: In a layout, `pathnameWithParams` is the URL of the layout, without the params of its child.
it.skip('reports the URL of a layout without the path params of its child', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'teams/[team]/_layout': function TeamLayout() {
        return (
          <>
            <Text>Team URL {useCurrentRouteInfo()?.pathnameWithParams}</Text>
            <Stack />
          </>
        );
      },
      'teams/[team]/members/[id]': () => <Text>Member</Text>,
    },
    { initialUrl: '/teams/red/members/42?panel=notes' }
  );

  expect(screen.getByText('Member')).toBeVisible();
  expect(screen.getByText('Team URL /teams/red')).toBeVisible();
});

it('refreshes inherited params on the mounted screen and preserves its own params', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'teams/[team]/_layout': function TeamLayout() {
        const navigation =
          useNavigation<NavigationProp<{ 'teams/[team]': { scope?: string; panel?: string } }>>();
        const info = useCurrentRouteInfo();
        return (
          <>
            <Text>
              Team scope {info?.params.scope} panel {info?.params.panel}
            </Text>
            <Button
              title="Read scope"
              onPress={() => navigation.setParams({ scope: 'read', panel: 'overview' })}
            />
            <Button title="Write scope" onPress={() => navigation.setParams({ scope: 'write' })} />
            <Stack />
          </>
        );
      },
      'teams/[team]/members/[id]': function Member() {
        const [marker, setMarker] = useState('Unmarked');
        const info = useCurrentRouteInfo();
        return (
          <>
            <Text>
              Member scope {info?.params.scope ?? 'missing'} panel {info?.params.panel}
            </Text>
            <Text>{marker}</Text>
            <Button title="Mark member" onPress={() => setMarker('Marked member')} />
          </>
        );
      },
    },
    { initialUrl: '/teams/red/members/42?panel=notes' }
  );

  expect(screen.getByText('Member scope missing panel notes')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Mark member$/i }));
  expect(screen.getByText('Marked member')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Read scope$/i }));

  expect(screen.getByText('Team scope read panel overview')).toBeVisible();
  expect(screen.getByText('Member scope read panel notes')).toBeVisible();
  expect(screen.getByText('Marked member')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Write scope$/i }));

  expect(screen.getByText('Team scope write panel overview')).toBeVisible();
  expect(screen.getByText('Member scope write panel notes')).toBeVisible();
  expect(screen.getByText('Marked member')).toBeVisible();
});

it('keeps ordered query values separate from the path param and fragment in searchParams', async () => {
  const { result } = await renderHook(useCurrentRouteInfo, ['docs/[id]'], {
    initialUrl: '/docs/42?tag=b&tag=a#examples',
  });

  expect(result.current?.searchParams.getAll('tag')).toEqual(['b', 'a']);
  expect(result.current?.searchParams.has('id')).toBe(false);
  expect(result.current?.searchParams.has('#')).toBe(false);
  expect(result.current?.params).toEqual({ id: '42', tag: ['b', 'a'], '#': 'examples' });

  await act(() => router.setParams({ tag: '' }));

  expect(result.current?.searchParams.getAll('tag')).toEqual(['']);
  expect(result.current?.searchParams.has('id')).toBe(false);
  expect(result.current?.searchParams.has('#')).toBe(false);
  expect(result.current?.params).toEqual({ id: '42', tag: '', '#': 'examples' });
});

it('includes the hosting prefix only in the global href when query params change', async () => {
  process.env.EXPO_BASE_URL = '/portal';

  const { result } = await renderHook(useCurrentRouteInfo, ['guide'], {
    initialUrl: 'https://example.test/portal/guide?mode=read#install',
  });

  expect(result.current?.pathnameWithParams).toBe('/guide?mode=read#install');
  expect(result.current?.unstable_globalHref).toBe('/portal/guide?mode=read#install');

  await act(() => router.setParams({ mode: 'edit' }));

  expect(result.current?.pathnameWithParams).toBe('/guide?mode=edit#install');
  expect(result.current?.unstable_globalHref).toBe('/portal/guide?mode=edit#install');
});

it('reports the requested URL and file segment in a custom not-found screen', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      '+not-found': function NotFound() {
        const info = useCurrentRouteInfo();
        return (
          <>
            <Text>Not found URL {info?.pathnameWithParams}</Text>
            <Text>Not found segments {info?.segments.join('/')}</Text>
          </>
        );
      },
    },
    { initialUrl: '/missing/page?x=1' }
  );

  expect(screen.getByText('Not found URL /missing/page?x=1')).toBeVisible();
  expect(screen.getByText('Not found segments +not-found')).toBeVisible();
});
