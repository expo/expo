import { fireEvent, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';
import { Link } from '../Link';
import { NativeLinkPreview, NativeLinkPreviewAction } from '../preview/native';

jest.mock('../preview/native', () => ({
  ...jest.requireActual<typeof import('../preview/native')>('../preview/native'),
  NativeLinkPreview: jest.fn(() => null),
  NativeLinkPreviewAction: jest.fn(() => null),
}));

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('opens the destination without registering a native menu on Android', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => (
      <>
        <Text>Home</Text>
        <Link href="/detail" asChild>
          <Link.Trigger>
            <Pressable>
              <Text>Open detail</Text>
            </Pressable>
          </Link.Trigger>
          <Link.Menu>
            <Link.MenuAction>Copy</Link.MenuAction>
          </Link.Menu>
        </Link>
      </>
    ),
    detail: () => <Text>Detail</Text>,
  });

  expect(screen.getByText('Home')).toBeVisible();
  expect(NativeLinkPreview).not.toHaveBeenCalled();
  expect(NativeLinkPreviewAction).not.toHaveBeenCalled();

  const trigger = screen.getByRole('link', { name: 'Open detail' });
  expect(trigger).toBeVisible();
  await fireEvent.press(trigger);
  expect(screen.getByText('Detail')).toBeVisible();
  expect(screen.queryByText('Home')).toBeNull();
});
