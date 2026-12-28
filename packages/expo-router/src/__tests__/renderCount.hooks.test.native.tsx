import { memo } from 'react';
import { Text } from 'react-native';

import {
  router,
  useGlobalSearchParams,
  useIsFocused,
  useNavigation,
  usePathname,
  useSegments,
} from '../exports';
import { useSearchParams } from '../hooks/useSearchParams';
import { Stack } from '../layouts/Stack';
import { Link } from '../link';
import { BaseExpoRouterLink } from '../link/BaseExpoRouterLink';
import type { NavigationProp } from '../react-navigation/native';
import { act, fireEvent, renderRouter, screen } from '../testing-library';

jest.mock('../link/BaseExpoRouterLink', () => {
  const actual = jest.requireActual<typeof import('../link/BaseExpoRouterLink')>(
    '../link/BaseExpoRouterLink'
  );
  return { ...actual, BaseExpoRouterLink: jest.fn(actual.BaseExpoRouterLink) };
});

it('renders a pathname reader only when its pathname changes', async () => {
  const pathnameRender = jest.fn();
  const Pathname = memo(function Pathname() {
    pathnameRender(usePathname());
    return null;
  });

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Pathname />,
    top: () => <Text>Top</Text>,
  });

  expect(pathnameRender).toHaveBeenCalledTimes(1);
  expect(pathnameRender).toHaveBeenLastCalledWith('/');

  pathnameRender.mockClear();
  await act(() => router.push('/top'));

  expect(screen).toHavePathname('/top');
  expect(pathnameRender).toHaveBeenCalledTimes(1);
  expect(pathnameRender).toHaveBeenLastCalledWith('/top');

  pathnameRender.mockClear();
  await act(() => router.setParams({ q: '1' }));

  expect(screen).toHavePathnameWithParams('/top?q=1');
  expect(pathnameRender).not.toHaveBeenCalled();
});

it('renders a global search params reader only when its params change', async () => {
  const paramsRender = jest.fn();

  await renderRouter({
    _layout: () => <Stack />,
    index: function Index() {
      paramsRender(Object.entries(useGlobalSearchParams()));
      return <Text>Index</Text>;
    },
    top: () => <Text>Top</Text>,
  });

  expect(paramsRender).toHaveBeenCalledTimes(1);
  expect(paramsRender).toHaveBeenLastCalledWith([]);

  paramsRender.mockClear();
  await act(() => router.push('/top'));

  expect(screen).toHavePathname('/top');
  expect(paramsRender).not.toHaveBeenCalled();

  await act(() => router.setParams({ a: '1', b: '2' }));

  expect(screen).toHavePathnameWithParams('/top?a=1&b=2');
  expect(paramsRender).toHaveBeenCalledTimes(1);
  expect(paramsRender).toHaveBeenLastCalledWith([
    ['a', '1'],
    ['b', '2'],
  ]);

  paramsRender.mockClear();
  await act(() => router.replace('/top?b=2&a=1'));

  expect(screen).toHavePathnameWithParams('/top?b=2&a=1');
  expect(paramsRender).toHaveBeenCalledTimes(1);
  expect(paramsRender).toHaveBeenLastCalledWith([
    ['b', '2'],
    ['a', '1'],
  ]);

  paramsRender.mockClear();
  await act(() => router.back());

  expect(screen).toHavePathname('/');
  expect(paramsRender).toHaveBeenCalledTimes(1);
  expect(paramsRender).toHaveBeenLastCalledWith([]);
});

it('renders a global search params reader when param order changes without changing the URL', async () => {
  const paramsRender = jest.fn();

  await renderRouter({
    _layout: () => <Stack />,
    index: function Index() {
      paramsRender(useSearchParams({ global: true }).toString());
      return null;
    },
    'item/[id]': function Item() {
      const navigation =
        useNavigation<NavigationProp<{ 'item/[id]': { id: string; q: string } }>>();
      return (
        <Text onPress={() => navigation.replaceParams({ q: '1', id: 'one' })}>Reorder params</Text>
      );
    },
  });

  await act(() => router.push('/item/one'));
  await act(() => router.setParams({ q: '1' }));

  expect(screen).toHavePathnameWithParams('/item/one?q=1');
  expect(paramsRender).toHaveBeenLastCalledWith('id=one&q=1');

  paramsRender.mockClear();
  await fireEvent.press(screen.getByText('Reorder params'));

  expect(screen).toHavePathnameWithParams('/item/one?q=1');
  expect(paramsRender).toHaveBeenCalledTimes(1);
  expect(paramsRender).toHaveBeenLastCalledWith('q=1&id=one');
});

it('renders a segments reader only when its file segments change', async () => {
  const segmentsRender = jest.fn();

  await renderRouter({
    _layout: () => <Stack />,
    index: function Index() {
      segmentsRender(useSegments());
      return <Text>Index</Text>;
    },
    'item/[id]': () => <Text>Item</Text>,
  });

  expect(segmentsRender).toHaveBeenCalledTimes(1);
  expect(segmentsRender).toHaveBeenLastCalledWith([]);

  segmentsRender.mockClear();
  await act(() => router.push('/item/first'));

  expect(screen).toHavePathname('/item/first');
  expect(segmentsRender).toHaveBeenCalledTimes(1);
  expect(segmentsRender).toHaveBeenLastCalledWith(['item', '[id]']);

  segmentsRender.mockClear();
  await act(() => router.push('/item/second'));

  expect(screen).toHavePathname('/item/second');
  expect(segmentsRender).not.toHaveBeenCalled();
});

it('renders a focus reader when it loses or regains focus', async () => {
  const focusRender = jest.fn();

  await renderRouter({
    _layout: () => <Stack />,
    index: function Index() {
      focusRender(useIsFocused());
      return <Text>Index</Text>;
    },
    top: () => <Text>Top</Text>,
  });

  expect(focusRender).toHaveBeenCalledTimes(1);
  expect(focusRender).toHaveBeenLastCalledWith(true);

  focusRender.mockClear();
  await act(() => router.push('/top'));

  expect(screen).toHavePathname('/top');
  expect(focusRender).toHaveBeenCalledTimes(1);
  expect(focusRender).toHaveBeenLastCalledWith(false);

  focusRender.mockClear();
  await act(() => router.setParams({ q: '1' }));

  expect(screen).toHavePathnameWithParams('/top?q=1');
  expect(focusRender).not.toHaveBeenCalled();

  focusRender.mockClear();
  await act(() => router.back());

  expect(screen).toHavePathname('/');
  expect(focusRender).toHaveBeenCalledTimes(1);
  expect(focusRender).toHaveBeenLastCalledWith(true);
});

it('keeps the link and its screen from rendering again when pressed', async () => {
  const linkRender = jest.mocked(BaseExpoRouterLink);
  const indexRender = jest.fn();

  await renderRouter({
    _layout: () => <Stack />,
    index: function Index() {
      indexRender();
      return <Link href="/top">Open top</Link>;
    },
    top: () => <Text>Top</Text>,
  });

  expect(indexRender).toHaveBeenCalledTimes(1);
  expect(linkRender).toHaveBeenCalledTimes(1);

  indexRender.mockClear();
  linkRender.mockClear();
  await fireEvent.press(screen.getByText('Open top'));

  expect(screen).toHavePathname('/top');
  expect(indexRender).not.toHaveBeenCalled();
  expect(linkRender).not.toHaveBeenCalled();
});
