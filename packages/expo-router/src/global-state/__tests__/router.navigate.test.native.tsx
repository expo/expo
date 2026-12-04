import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { router, useLocalSearchParams } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it('preserves an encoded delimiter in a catch-all base when resolving a relative href', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'docs/[...parts]': function Docs() {
        const { parts, mode, '#': hash } = useLocalSearchParams();
        return (
          <>
            <Text>{JSON.stringify(parts)}</Text>
            <Text>Mode {mode}</Text>
            <Text>Fragment {hash}</Text>
          </>
        );
      },
    },
    { initialUrl: '/docs/a%23b/topic/intro' }
  );

  expect(screen.getByText('["a#b","topic","intro"]')).toBeVisible();
  await act(() => router.navigate('./install?mode=compact#notes'));
  expect(screen.getByText('["a#b","topic","install"]')).toBeVisible();
  expect(screen.getByText('Mode compact')).toBeVisible();
  expect(screen.getByText('Fragment notes')).toBeVisible();
});
