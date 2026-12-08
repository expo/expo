import { act, fireEvent, screen } from '@testing-library/react-native';
import { useEffect, useState } from 'react';
import { Button, Text, View } from 'react-native';

import { router, useCanDismiss, useRouter } from '../../exports';
import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';

it("reads pushed history in the pushed screen's mount effect", async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    detail: function Detail() {
      const { canDismiss } = useRouter();
      const [readOnMount] = useState(() => canDismiss);
      const dismissible = useCanDismiss();
      const [effectAnswer, setEffectAnswer] = useState('Unread');
      const [handlerAnswer, setHandlerAnswer] = useState('Unread');

      useEffect(() => {
        setEffectAnswer(String(readOnMount()));
      }, [readOnMount]);

      return (
        <View>
          <Text>Render hook: {String(dismissible)}</Text>
          <Text testID="mount-effect">Mount effect: {effectAnswer}</Text>
          <Button title="Read canDismiss" onPress={() => setHandlerAnswer(String(canDismiss()))} />
          <Text>Event handler: {handlerAnswer}</Text>
        </View>
      );
    },
  });

  await act(() => router.push('/detail'));
  await fireEvent.press(screen.getByRole('button', { name: 'Read canDismiss' }));

  expect(screen.getByText('Render hook: true')).toBeVisible();
  expect(screen.getByText('Event handler: true')).toBeVisible();
  expect(screen.getByTestId('mount-effect')).toHaveTextContent('Mount effect: true');
});
