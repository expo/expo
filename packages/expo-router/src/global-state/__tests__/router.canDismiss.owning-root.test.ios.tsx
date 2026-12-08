import { act } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { router, useRouter } from '../../exports';
import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
});

it('keeps captured history queries tied to their owner until it unmounts', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const captureRouter = jest.fn<void, [ReturnType<typeof useRouter>]>();
  const oldRoot = await renderRouter({
    _layout: () => <Stack />,
    index: function OldHome() {
      const ownRouter = useRouter();
      useEffect(() => {
        captureRouter(ownRouter);
      }, [ownRouter]);
      return <Text>Old Home</Text>;
    },
    detail: () => <Text>Old Detail</Text>,
  });
  // Keep the handle from before either root has a pushed screen.
  const [oldRouter] = captureRouter.mock.calls[0]!;
  const { canDismiss, canGoBack, push, dismiss } = oldRouter;
  expect(canDismiss()).toBe(false);

  const newRoot = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>New Home</Text>,
    detail: () => <Text>New Detail</Text>,
  });

  await act(() => push('/detail'));
  expect(oldRoot.getByText('Old Detail')).toBeVisible();
  expect(canDismiss()).toBe(true);
  expect(router.canDismiss()).toBe(false);

  await act(() => dismiss());
  expect(oldRoot.getByText('Old Home')).toBeVisible();
  expect(canDismiss()).toBe(false);

  await act(() => router.push('/detail'));
  expect(newRoot.getByText('New Detail')).toBeVisible();
  expect(router.canDismiss()).toBe(true);
  expect(canDismiss()).toBe(false);

  await oldRoot.unmount();
  expect(canDismiss()).toBe(false);
  expect(canGoBack()).toBe(false);
  expect(router.canDismiss()).toBe(true);
});
