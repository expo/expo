import { memo } from 'react';
import { Text } from 'react-native';

import { router, useGlobalSearchParams, useIsFocused, usePathname, useSegments } from '../exports';
import { Stack } from '../layouts/Stack';
import { Link } from '../link';
import { BaseExpoRouterLink } from '../link/BaseExpoRouterLink';
import { act, fireEvent, renderRouter, screen } from '../testing-library';

jest.mock('../link/BaseExpoRouterLink', () => {
  const actual = jest.requireActual<typeof import('../link/BaseExpoRouterLink')>(
    '../link/BaseExpoRouterLink'
  );
  return { ...actual, BaseExpoRouterLink: jest.fn(actual.BaseExpoRouterLink) };
});

it('counts renders of a pathname reader when the path or search params change', async () => {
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
  // Should be 0 when the pathname is unchanged. ENG-29889.
  expect(pathnameRender).toHaveBeenCalledTimes(1);
  expect(pathnameRender).toHaveBeenLastCalledWith('/top');
});

it('counts renders of a global search params reader while another screen is focused', async () => {
  const paramsRender = jest.fn();

  await renderRouter({
    _layout: () => <Stack />,
    index: function Index() {
      paramsRender(useGlobalSearchParams());
      return <Text>Index</Text>;
    },
    top: () => <Text>Top</Text>,
  });

  expect(paramsRender).toHaveBeenCalledTimes(1);
  expect(paramsRender).toHaveBeenLastCalledWith({});

  paramsRender.mockClear();
  await act(() => router.push('/top'));

  expect(screen).toHavePathname('/top');
  // Should be 0 when the global search params are unchanged. ENG-29889.
  expect(paramsRender).toHaveBeenCalledTimes(1);
  expect(paramsRender).toHaveBeenLastCalledWith({});

  paramsRender.mockClear();
  await act(() => router.setParams({ q: '1' }));

  expect(screen).toHavePathnameWithParams('/top?q=1');
  expect(paramsRender).toHaveBeenCalledTimes(1);
  expect(paramsRender).toHaveBeenLastCalledWith({ q: '1' });

  paramsRender.mockClear();
  await act(() => router.back());

  expect(screen).toHavePathname('/');
  expect(paramsRender).toHaveBeenCalledTimes(1);
  expect(paramsRender).toHaveBeenLastCalledWith({});
});

it('counts renders of a segments reader when the value of a dynamic segment changes', async () => {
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
  // Should be 0 when the route segments are unchanged. ENG-29889.
  expect(segmentsRender).toHaveBeenCalledTimes(1);
  expect(segmentsRender).toHaveBeenLastCalledWith(['item', '[id]']);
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
