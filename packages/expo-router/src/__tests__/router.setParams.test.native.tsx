import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { router, useLocalSearchParams, usePathname } from '../exports';
import { findFocusedRoute } from '../fork/findFocusedRoute';
import { navigationRef } from '../global-state/navigationRef';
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

it('keeps the page state when a dynamic path param changes', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [draft, setDraft] = useState('Empty draft');
      return (
        <>
          <Text>User {id}</Text>
          <Text testID="draft">{draft}</Text>
          <Button
            accessibilityLabel="Write draft"
            title="Write draft"
            onPress={() => setDraft('Draft notes')}
          />
        </>
      );
    },
  });
  await act(() => router.push('/users/42'));
  await fireEvent.press(screen.getByLabelText('Write draft'));
  const routeKey = findFocusedRoute(navigationRef.getRootState())?.key;

  await act(() => router.setParams({ id: '7' }));
  expect(screen.getByText('User 7')).toBeVisible();
  expect(screen.getByTestId('draft')).toHaveTextContent('Draft notes');
  expect(findFocusedRoute(navigationRef.getRootState())?.key).toBe(routeKey);
});
