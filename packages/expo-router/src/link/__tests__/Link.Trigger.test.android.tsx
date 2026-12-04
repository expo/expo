import { act, fireEvent, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';
import { Link } from '../Link';

afterEach(() => {
  jest.useRealTimers();
});

it('opens the destination from an asChild trigger on Android when zoom is requested', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail" asChild>
          <Link.Trigger withAppleZoom>
            <Pressable accessibilityLabel="Open detail">
              <Text>Open detail</Text>
            </Pressable>
          </Link.Trigger>
          <Link.Preview />
          <Link.Menu>
            <Link.MenuAction title="Share" onPress={() => {}} />
          </Link.Menu>
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  const trigger = screen.getByRole('link', { name: 'Open detail' });
  expect(trigger).toBeVisible();
  await fireEvent.press(trigger);
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.queryByText('Home')).toBeNull();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Open detail' })).toBeVisible();
});
