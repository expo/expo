import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';
import { Link } from '../Link';

afterEach(() => {
  jest.useRealTimers();
});

it('omits custom preview content on Android and opens the destination on press', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    host: () => (
      <>
        <Text>Host</Text>
        <Link href="/detail">
          <Link.Trigger>Open detail</Link.Trigger>
          <Link.Preview>
            <Text>Custom card</Text>
          </Link.Preview>
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  await act(() => router.push('/host'));

  expect(screen.getByText('Host')).toBeVisible();
  expect(screen.queryByText('Custom card', { includeHiddenElements: true })).toBeNull();

  await fireEvent.press(screen.getByText('Open detail'));

  expect(screen.getByText('Detail')).toBeVisible();

  await act(() => router.back());

  expect(screen.getByText('Host')).toBeVisible();
  expect(screen.queryByText('Custom card', { includeHiddenElements: true })).toBeNull();
});
