import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { router, usePathname } from '../exports';
import Stack from '../layouts/Stack';
import { renderRouter } from '../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it('keeps NaN in a dynamic pathname', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      return <Text testID="pathname">{usePathname()}</Text>;
    },
  });
  await act(() => router.push('/users/42'));

  await act(() => router.setParams({ id: NaN }));
  expect(screen.getByTestId('pathname')).toHaveTextContent('/users/NaN');
});
