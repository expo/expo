import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { usePathname, useRouter } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { useIsPreview } from '../../link';
import { HrefPreview } from '../../link/preview/HrefPreview';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it('reads the preview destination while the host stays selected', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [showPreview, setShowPreview] = useState(false);
      const router = useRouter();
      return (
        <>
          <Text>Host path {usePathname()}</Text>
          <Button title="Show preview" onPress={() => setShowPreview(true)} />
          <Button title="Open Foo" onPress={() => router.push('/foo')} />
          {showPreview && <HrefPreview href="/foo" />}
        </>
      );
    },
    foo: function Foo() {
      const isPreview = useIsPreview();
      return <Text testID={`preview-${isPreview}`}>{usePathname()}</Text>;
    },
  });

  expect(screen.getByText('Host path /')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Show preview' }));
  expect(screen.getByText('Host path /')).toBeVisible();
  expect(screen.getByTestId('preview-true')).toBeVisible();
  expect(screen.getByTestId('preview-true')).toHaveTextContent('/foo');

  await fireEvent.press(screen.getByRole('button', { name: 'Open Foo' }));
  expect(screen.getByTestId('preview-false')).toBeVisible();
  expect(screen.getByTestId('preview-false')).toHaveTextContent('/foo');
});
