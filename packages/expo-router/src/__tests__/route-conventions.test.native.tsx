import { act } from '@testing-library/react-native';
import { Text } from 'react-native';

import { useLocalSearchParams } from '../hooks';
import { router } from '../imperative-api';
import Stack from '../layouts/Stack';
import { renderRouter, screen } from '../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it('matches a single-segment route before a catch-all', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'docs/[...rest]': function Rest() {
        const { rest } = useLocalSearchParams();
        return <Text>{`Rest ${JSON.stringify(rest)}`}</Text>;
      },
      'docs/[page]': function Page() {
        const { page } = useLocalSearchParams();
        return <Text>{`Page ${page}`}</Text>;
      },
    },
    { initialUrl: '/docs/start' }
  );
  expect(screen.getByText('Page start')).toBeVisible();

  await act(() => router.push('/docs/start/install'));
  expect(screen.getByText('Rest ["start","install"]')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Page start')).toBeVisible();
});

it('opens a nested dynamic index at its directory URL', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '[...rest]': function Rest() {
        const { rest } = useLocalSearchParams();
        return <Text>{`Rest ${JSON.stringify(rest)}`}</Text>;
      },
      'teams/[team]/_layout': () => (
        <>
          <Text>Team layout</Text>
          <Stack />
        </>
      ),
      'teams/[team]/index': function TeamIndex() {
        const { team } = useLocalSearchParams();
        return <Text>{`Team index ${team}`}</Text>;
      },
    },
    { initialUrl: '/teams/red' }
  );
  expect(screen.getByText('Team layout')).toBeVisible();
  expect(screen.getByText('Team index red')).toBeVisible();
  expect(screen).toHavePathname('/teams/red');

  await act(() => router.push('/teams'));
  expect(screen.getByText('Rest ["teams"]')).toBeVisible();
  expect(screen.queryByText('Team layout')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Team index red')).toBeVisible();
});

it('opens the explicitly selected array group at the same pathname', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(a,b)/_layout': function GroupLayout({ segment }: { segment?: string } = {}) {
        return (
          <>
            <Text>{`Group ${segment}`}</Text>
            <Stack />
          </>
        );
      },
      '(a,b)/users/[id]': function User() {
        const { id } = useLocalSearchParams();
        return <Text>{`User ${JSON.stringify(id)}`}</Text>;
      },
    },
    { initialUrl: '/(b)/users/42' }
  );
  expect(screen.getByText('Group (b)')).toBeVisible();
  expect(screen.getByText('User "42"')).toBeVisible();
  expect(screen).toHavePathname('/users/42');

  await act(() => router.push('/(a)/users/42'));
  expect(screen.getByText('Group (a)')).toBeVisible();
  expect(screen.getByText('User "42"')).toBeVisible();
  expect(screen).toHavePathname('/users/42');

  await act(() => router.back());
  expect(screen.getByText('Group (b)')).toBeVisible();
  expect(screen).toHavePathname('/users/42');
});

it('chooses the alphabetical array group on a cold link', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(z,alpha,mid)/_layout': function GroupLayout({ segment }: { segment?: string } = {}) {
        return (
          <>
            <Text>{`Group ${segment}`}</Text>
            <Stack />
          </>
        );
      },
      '(z,alpha,mid)/users/[id]': function User() {
        const { id } = useLocalSearchParams();
        return <Text>{`User ${id}`}</Text>;
      },
    },
    { initialUrl: '/users/42' }
  );
  expect(screen.getByText('User 42')).toBeVisible();
  expect(screen.getByText('Group (alpha)')).toBeVisible();
});

it('keeps the current array group when pushing a shared pathname', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    '(a,b)/_layout': function GroupLayout({ segment }: { segment?: string } = {}) {
      return (
        <>
          <Text>{`Group ${segment}`}</Text>
          <Stack />
        </>
      );
    },
    '(a,b)/users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text>{`User ${id}`}</Text>;
    },
  });

  await act(() => router.push('/(b)/users/42'));
  expect(screen.getByText('Group (b)')).toBeVisible();
  expect(screen.getByText('User 42')).toBeVisible();

  await act(() => router.push('/users/7'));
  expect(screen.getByText('Group (b)')).toBeVisible();
  expect(screen.getByText('User 7')).toBeVisible();
  expect(screen).toHavePathname('/users/7');
});

it('keeps an escaped slash inside one catch-all path segment', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'docs/[...rest]': function Rest() {
        const { rest } = useLocalSearchParams();
        return <Text>{`Rest ${JSON.stringify(rest)}`}</Text>;
      },
    },
    { initialUrl: '/docs/a%2Fb/intro' }
  );
  expect(screen.getByText('Rest ["a/b","intro"]')).toBeVisible();

  await act(() => router.push('/docs/a/b/intro'));
  expect(screen.getByText('Rest ["a","b","intro"]')).toBeVisible();
});
