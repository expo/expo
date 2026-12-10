import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { type Href, useCurrentRouteInfo } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { useIsPreview } from '../../link';
import { HrefPreview } from '../../link/preview/HrefPreview';
import { renderRouter } from '../../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it.skip('reports the URL of the preview destination while the host stays selected', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: function Home() {
        const [previewHref, setPreviewHref] = useState<Href>();
        const info = useCurrentRouteInfo();
        return (
          <>
            <Text>Host {info?.pathnameWithParams}</Text>
            <Button title="Show preview" onPress={() => setPreviewHref('/docs/42?mode=read')} />
            <Button title="Change preview" onPress={() => setPreviewHref('/docs/7?mode=edit')} />
            {previewHref && <HrefPreview href={previewHref} />}
          </>
        );
      },
      'docs/[id]': function Docs() {
        const isPreview = useIsPreview();
        const info = useCurrentRouteInfo();
        return <Text testID={`docs-preview-${isPreview}`}>{info?.pathnameWithParams}</Text>;
      },
    },
    { initialUrl: '/?mode=host' }
  );

  expect(screen.getByText('Host /?mode=host')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: 'Show preview' }));

  expect(screen.getByText('Host /?mode=host')).toBeVisible();
  expect(screen.getByTestId('docs-preview-true')).toBeVisible();
  expect(screen.getByTestId('docs-preview-true')).toHaveTextContent(/^\/docs\/42\?mode=read$/);

  await fireEvent.press(screen.getByRole('button', { name: 'Change preview' }));

  expect(screen.getByText('Host /?mode=host')).toBeVisible();
  expect(screen.getByTestId('docs-preview-true')).toBeVisible();
  expect(screen.getByTestId('docs-preview-true')).toHaveTextContent(/^\/docs\/7\?mode=edit$/);
});
