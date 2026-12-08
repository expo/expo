import { act, screen } from '@testing-library/react-native';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { router, useRouter } from '../../exports';
import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';

it("reads pushed history in the pushed screen's mount effect", async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    detail: function Detail() {
      const { canGoBack } = useRouter();
      const [readOnMount] = useState(() => canGoBack);
      const [answer, setAnswer] = useState('Unread');

      useEffect(() => {
        setAnswer(String(readOnMount()));
      }, [readOnMount]);

      return (
        <>
          <Text>Detail</Text>
          <Text testID="mount-answer">Mount Back: {answer}</Text>
        </>
      );
    },
  });

  await act(() => router.push('/detail'));

  expect(screen.getByText('Detail')).toBeVisible();
  expect(router.canGoBack()).toBe(true);
  expect(screen.getByTestId('mount-answer')).toHaveTextContent('Mount Back: true');
});
