import { fireEvent, screen } from '@testing-library/react-native';
import { Button, Text } from 'react-native';

import { useRouter } from '../hooks';
import { Stack } from '../layouts/Stack';
import { HrefPreview } from '../link/preview/HrefPreview';
import { renderRouter } from '../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('warns without preparing a screen when useRouter prefetch is called in a preview', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const router = useRouter();
      return (
        <>
          <Text>Home</Text>
          <HrefPreview href="/preview" />
          <Button title="Prepare from Home" onPress={() => router.prefetch('/details')} />
        </>
      );
    },
    preview: function Preview() {
      const router = useRouter();
      return <Button title="Prepare from preview" onPress={() => router.prefetch('/details')} />;
    },
    details: () => <Text>Details</Text>,
  });

  await fireEvent.press(screen.getByText('Prepare from preview'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Details', { includeHiddenElements: true })).toBeNull();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    "router.prefetch should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'."
  );

  await fireEvent.press(screen.getByText('Prepare from Home'));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Details', { includeHiddenElements: true })).not.toBeVisible();
});
