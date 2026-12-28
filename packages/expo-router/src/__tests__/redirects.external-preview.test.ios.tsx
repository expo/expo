import * as Linking from 'expo-linking';
import { Text } from 'react-native';

import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import { Link } from '../link/Link';
import type { NativeLinkPreviewContentProps, NativeLinkPreviewProps } from '../link/preview/native';
import { act, cleanup, fireEvent, renderRouter, screen } from '../testing-library';

jest.mock('expo-constants', () => ({
  ...jest.requireActual('expo-constants'),
  expoConfig: {
    extra: {
      router: {
        redirects: [
          { source: '/docs/away', destination: 'https://example.com/help?app=docs#intro' },
        ],
      },
    },
  },
}));

jest.mock('../link/preview/native', () => {
  const { View } = require('react-native');
  return {
    ...jest.requireActual('../link/preview/native'),
    NativeLinkPreview: ({
      children,
      onWillPreviewOpen,
      onPreviewTapped,
    }: NativeLinkPreviewProps) => (
      <View testID="native-link-preview" {...{ onWillPreviewOpen, onPreviewTapped }}>
        {children}
      </View>
    ),
    NativeLinkPreviewContent: ({ children }: NativeLinkPreviewContentProps) => (
      <View>{children}</View>
    ),
  };
});

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('opens an external redirect only after the preview is tapped and preserves Back history', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await renderRouter(
    {
      _layout: () => <Stack />,
      'docs/first': () => <Text>First</Text>,
      'docs/intro': () => (
        <Link href="/docs/away?tab=overview#source">
          <Link.Trigger>Open help website</Link.Trigger>
          <Link.Preview />
        </Link>
      ),
    },
    { initialUrl: '/docs/first' }
  );
  await act(() => router.push('/docs/intro'));

  await fireEvent(screen.getByTestId('native-link-preview'), 'onWillPreviewOpen');
  expect(openURL).not.toHaveBeenCalled();
  expect(screen).toHavePathname('/docs/intro');

  await fireEvent(screen.getByTestId('native-link-preview'), 'onPreviewTapped', {
    nativeEvent: {},
  });
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenCalledWith('https://example.com/help?app=docs#intro');
  expect(screen).toHavePathname('/docs/intro');

  await act(() => router.back());
  expect(screen).toHavePathname('/docs/first');
});
