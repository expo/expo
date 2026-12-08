import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { navigationRef } from '../../global-state/navigationRef';
import { useLocalSearchParams } from '../../hooks';
import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';
import { ListDetail } from '../index';

let warn: jest.SpyInstance;

beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  warn.mockRestore();
});

function Detail() {
  return <Text testID="detail">{useLocalSearchParams().id}</Text>;
}

// `useWarnOnce` warns once per test file, so this test must render `ListDetail` first.
it('shows only the focused route and warns once on iOS', async () => {
  await renderRouter(
    {
      _layout: () => <ListDetail />,
      index: () => <Text testID="list">List</Text>,
      '[id]': Detail,
    },
    { initialUrl: '/42' }
  );

  expect(screen.getByTestId('detail')).toHaveTextContent('42');
  expect(screen.queryByTestId('list')).toBeNull();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    'ListDetail shows two panes only on Android. On this platform it shows one route at a time. Add a way back to the list in the detail route, for example a nested Stack or a link.'
  );
});

it('adds the list below a deep-linked detail, and Back returns to the list', async () => {
  await renderRouter(
    {
      _layout: () => <ListDetail />,
      index: () => <Text testID="list">List</Text>,
      '[id]': Detail,
    },
    { initialUrl: '/42' }
  );

  expect(navigationRef.getRootState()).toMatchObject({
    routes: [{ state: { index: 1, routes: [{ name: 'index' }, { name: '[id]' }] } }],
  });

  await act(() => router.back());

  expect(screen).toHavePathname('/');
  expect(navigationRef.getRootState()).toMatchObject({
    routes: [{ state: { index: 0, routes: [{ name: 'index' }] } }],
  });
});

it('replaces the current detail when another detail is selected', async () => {
  await renderRouter({
    _layout: () => <ListDetail />,
    index: () => null,
    '[id]': Detail,
  });

  await act(() => router.push('/1'));
  await act(() => router.push('/2'));

  expect(navigationRef.getRootState()).toMatchObject({
    routes: [
      {
        state: {
          index: 1,
          routes: [{ name: 'index' }, { name: '[id]', params: { id: '2' } }],
        },
      },
    ],
  });

  await act(() => router.back());

  expect(screen).toHavePathname('/');
});

it('keeps the first list route when the list is pushed from a detail', async () => {
  await renderRouter({
    _layout: () => <ListDetail />,
    index: () => null,
    '[id]': Detail,
  });

  await act(() => router.push('/1'));
  await act(() => router.push('/'));

  // The same key keeps the list screen mounted.
  expect(navigationRef.getRootState()!.routes[0]!.state!.routes).toEqual([
    expect.objectContaining({ key: 'index:0-0', name: 'index' }),
  ]);
});

it('adds the list below a detail that replaces the list', async () => {
  await renderRouter({
    _layout: () => <ListDetail />,
    index: () => null,
    '[id]': Detail,
  });

  await act(() => router.replace('/1'));

  expect(navigationRef.getRootState()).toMatchObject({
    routes: [{ state: { index: 1, routes: [{ name: 'index' }, { name: '[id]' }] } }],
  });
});

it('lets a Stack in the detail route handle Back first', async () => {
  await renderRouter({
    _layout: () => <ListDetail />,
    index: () => null,
    '[id]/_layout': () => <Stack />,
    '[id]/index': () => null,
    '[id]/more': () => null,
  });

  await act(() => router.push('/1'));
  await act(() => router.push('/1/more'));
  await act(() => router.back());

  expect(screen).toHavePathname('/1');

  await act(() => router.back());

  expect(screen).toHavePathname('/');
});

it('uses the anchor as the list', async () => {
  await renderRouter(
    {
      _layout: { unstable_settings: { anchor: 'inbox' }, default: () => <ListDetail /> },
      inbox: () => null,
      '[id]': Detail,
    },
    { initialUrl: '/7' }
  );

  expect(navigationRef.getRootState()).toMatchObject({
    routes: [{ state: { index: 1, routes: [{ name: 'inbox' }, { name: '[id]' }] } }],
  });
});

it('throws when the layout has no anchor and no index route', async () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(
    renderRouter(
      {
        _layout: () => <ListDetail />,
        '[id]': Detail,
      },
      { initialUrl: '/7' }
    )
  ).rejects.toThrow(
    'ListDetail could not find its list route, because the layout has no `index` route and no `unstable_settings.anchor`. Add an `index` route for the list pane, or set `unstable_settings.anchor` to the list route.'
  );
  error.mockRestore();
});
