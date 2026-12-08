import { act, cleanup, fireEvent, screen } from '@testing-library/react-native';
import { useState, type PropsWithChildren } from 'react';
import { Button, Text } from 'react-native';

import { ExpoRoot, router, useRouter } from '../../exports';
import Stack from '../../layouts/Stack';
import { getMockContext, renderRouter } from '../../testing-library';

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

it("reads the screen's owning root when two roots overlap", async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const newContext = getMockContext({
    _layout: () => <Stack />,
    index: () => <Text>New Home</Text>,
  });

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Old Home</Text>,
      detail: function Detail() {
        const { canGoBack, back } = useRouter();
        const [answer, setAnswer] = useState('Unread');
        return (
          <>
            <Text testID="old-detail-answer">{`Old Detail Back: ${answer}`}</Text>
            <Button
              title="Read Old Back"
              accessibilityLabel="Read Old Back"
              onPress={() => setAnswer(String(canGoBack()))}
            />
            <Button title="Old Back" accessibilityLabel="Old Back" onPress={() => back()} />
          </>
        );
      },
    },
    {
      // Testing Library can fire events only in the most recently rendered container.
      wrapper: function OverlappingRoots({ children }: PropsWithChildren) {
        const [showNewRoot, setShowNewRoot] = useState(false);
        return (
          <>
            {children}
            <Button
              title="Mount new root"
              accessibilityLabel="Mount new root"
              onPress={() => setShowNewRoot(true)}
            />
            {showNewRoot && <ExpoRoot context={newContext} location="/" />}
          </>
        );
      },
    }
  );
  await act(() => router.push('/detail'));
  expect(screen.getByText('Old Detail Back: Unread')).toBeVisible();
  expect(router.canGoBack()).toBe(true);

  await fireEvent.press(screen.getByLabelText('Mount new root'));
  expect(screen.getByText('New Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await fireEvent.press(screen.getByLabelText('Read Old Back'));
  expect(screen.getByTestId('old-detail-answer')).toBeVisible();
  expect(screen.getByTestId('old-detail-answer')).toHaveTextContent('Old Detail Back: true');
  expect(router.canGoBack()).toBe(false);

  await fireEvent.press(screen.getByLabelText('Old Back'));
  expect(screen.getByText('Old Home')).toBeVisible();
  expect(screen.getByText('New Home')).toBeVisible();
});
